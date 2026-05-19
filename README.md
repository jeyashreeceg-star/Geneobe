import os
import json
import time
from hashlib import md5
from typing import List, Set, Optional, Dict, Any

import fitz  # PyMuPDF
import pandas as pd
import requests
from pydantic import ValidationError

from schemas import EvidenceItem


# -----------------------------
# Config
# -----------------------------
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_API_URL = os.getenv("GROQ_API_URL", "https://api.groq.com/openai/v1/chat/completions")
MODEL_NAME = os.getenv("GROQ_MODEL_NAME", "llama-3.1-8b-instant")

# Safety limits (important to avoid "hang" on large PDFs)
MAX_CHUNKS = int(os.getenv("MAX_CHUNKS", "8"))
CHUNK_SIZE = int(os.getenv("CHUNK_SIZE", "4000"))
CHUNK_OVERLAP = int(os.getenv("CHUNK_OVERLAP", "800"))
LLM_TIMEOUT_SECONDS = int(os.getenv("LLM_TIMEOUT_SECONDS", "30"))
LLM_MAX_TOKENS = int(os.getenv("LLM_MAX_TOKENS", "1024"))

if not GROQ_API_KEY:
    raise RuntimeError("GROQ_API_KEY not found. Did you forget to load .env before importing?")


# -----------------------------
# Canonical schema (snake_case)
# -----------------------------
CANON_KEYS: List[str] = [
    "traits",
    "gene",
    "gene_name",
    "gene_description",
    "rsid",
    "nucleotide_change",
    "nutrient_involved",
    "risk_allele",
    "normal_allele",
    "year_of_study",
    "ethnicity",
    "putative_disease_risk",
    "sample_size",
    "study_type",
    "findings",
    "reference",
    "pubmed_id",
    "pdf_filename",
]


# -----------------------------
# Helpers
# -----------------------------
def get_excel_columns(path: str) -> List[str]:
    """
    Optional helper: reads columns from an existing Excel template.
    We keep it for output alignment, but we DO NOT drive extraction schema from it.
    """
    if path and os.path.exists(path):
        df = pd.read_excel(path, nrows=0)
        return list(df.columns)

    # Default "template-like" headers (not used for extraction schema)
    return [
        "S.No", "Traits", "Gene", "Gene Name", "Gene Description", "Rsid",
        "Nucleotide change (on pos.strand)", "Nutrient involved/trait",
        "Risk allele", "Normal allele", "Year of Study", "Ethnicity",
        "Putative disease risk", "Sample size", "Human or animal studies",
        "Findings of the study (nutrient gene interaction)/ disease risk",
        "Reference", "Pubmed ID", "pdf_filename",
    ]


def extract_text_from_pdf(pdf_path: str) -> str:
    with fitz.open(pdf_path) as doc:
        text = "\n".join(page.get_text() for page in doc)

    print(f"\n---EXTRACTED TEXT FROM {pdf_path} (first 2000 chars):---\n{text[:2000]}\n", flush=True)
    print(f"Total extracted characters: {len(text)}", flush=True)
    return text


def chunk_text(text: str, chunk_size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP) -> List[str]:
    """
    Safe overlapping chunker (prevents infinite loops).
    """
    chunks: List[str] = []
    start = 0
    prev_start = -1
    n = len(text)

    if n == 0:
        return []

    while start < n:
        if start <= prev_start:
            break
        prev_start = start

        end = min(start + chunk_size, n)
        chunks.append(text[start:end])

        if end == n:
            break

        start = max(end - overlap, start + 1)

    return chunks


def get_row_hash(row: Dict[str, Any]) -> str:
    key_fields = (
        str(row.get("gene", "")).upper(),
        str(row.get("rsid", "")).lower(),
        str(row.get("findings", ""))[:100],
    )
    return md5(str(key_fields).encode("utf-8")).hexdigest()


def is_row_meaningful(row: Dict[str, Any]) -> bool:
    """
    At least 3 of these must exist.
    """
    required_fields = ["gene", "traits", "nutrient_involved", "findings"]
    meaningful_count = sum(1 for key in required_fields if row.get(key) not in [None, "null", ""])
    return meaningful_count >= 3


def call_llm_api(
    prompt: str,
    api_key: str,
    model: str,
    api_url: str,
    max_tokens: int = LLM_MAX_TOKENS,
    temperature: float = 0,
    chunk_index: int = 0,
) -> str:
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    json_data = {
        "model": model,
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are a biomedical assistant that extracts gene-nutrient evidence from academic prose. "
                    "Return STRICT JSON only, no commentary."
                ),
            },
            {"role": "user", "content": prompt},
        ],
        "max_tokens": max_tokens,
        "temperature": temperature,
    }

    retries = 0
    max_retries = 5
    base_wait = 10

    while retries < max_retries:
        try:
            resp = requests.post(api_url, headers=headers, json=json_data, timeout=LLM_TIMEOUT_SECONDS)

            if resp.status_code == 429:
                wait_time = base_wait * (2 ** retries)
                print(
                    f"[Chunk {chunk_index}] Rate limit hit. Waiting {wait_time}s (retry {retries + 1}/{max_retries})",
                    flush=True,
                )
                time.sleep(wait_time)
                retries += 1
                continue

            resp.raise_for_status()
            output = resp.json()["choices"][0]["message"]["content"]
            print(f"[Chunk {chunk_index}] LLM response chars={len(output)}", flush=True)
            print(f"\n---LLM RAW RESPONSE (first 1200 chars):---\n{output[:1200]}\n", flush=True)
            return output

        except requests.exceptions.Timeout:
            print(f"[Chunk {chunk_index}] Timeout. Retrying...", flush=True)
            retries += 1
            time.sleep(5)
        except requests.exceptions.HTTPError as e:
            status = getattr(e.response, "status_code", None)
            print(f"[Chunk {chunk_index}] HTTPError: {e}, status={status}", flush=True)
            if status == 429:
                wait_time = base_wait * (2 ** retries)
                time.sleep(wait_time)
                retries += 1
            else:
                raise
        except Exception as e:
            print(f"[Chunk {chunk_index}] Error in LLM API call: {str(e)}", flush=True)
            retries += 1
            time.sleep(3)

    print(f"[Chunk {chunk_index}] Failed to get response after {max_retries} retries.", flush=True)
    return ""


def _json_repair(candidate: str) -> str:
    """
    Minimal JSON repair:
    - remove null bytes
    - escape raw tabs/carriage returns
    - keep newlines (they are legal between tokens)
    """
    candidate = candidate.replace("\x00", "")
    candidate = candidate.replace("\t", "\\t")
    candidate = candidate.replace("\r", "\\r")
    return candidate


def extract_json(text: str):
    """
    Extract a JSON array from LLM output.
    More robust than naive parsing; still not perfect but reduces failures.
    """
    try:
        start = text.index("[")
        end = text.rfind("]")
        if end == -1:
            raise ValueError("No closing bracket found")
        end = end + 1

        candidate = text[start:end].strip()
        candidate = _json_repair(candidate)

        # If braces mismatch, try to close
        if candidate.count("{") > candidate.count("}"):
            candidate = candidate[: candidate.rfind("}") + 1] + "]"

        return json.loads(candidate)

    except Exception as e:
        print("Error extracting JSON:", e, flush=True)
        print("Raw LLM output for debugging (first 1200 chars):", text[:1200], flush=True)
        return []


def build_prompt(chunk: str, pdf_filename: str) -> str:
    """
    Canonical schema prompt: always request snake_case CANON_KEYS.
    """
    return f"""
Extract EVERY gene-nutrient, gene-disease, or genetic variant evidence described in the following academic text.

Return a JSON ARRAY. Each object must use these exact keys:
{json.dumps(CANON_KEYS)}

Rules:
- If a value is missing, use null.
- Extract evidence from prose, tables, captions, figures, references.
- Make gene uppercase if known (e.g., APOA1).
- rsid must look like "rs123" if present; otherwise null.
- year_of_study must be a 4-digit year if present; otherwise null.
- sample_size should be an integer if possible; otherwise null.
- pdf_filename must be: "{pdf_filename}"
- Only output the JSON array. No markdown. No commentary.

TEXT:
{chunk}
""".strip()


def _evidenceitem_allowed_fields() -> Set[str]:
    """
    Works for both Pydantic v1 and v2.
    """
    if hasattr(EvidenceItem, "model_fields"):  # pydantic v2
        return set(EvidenceItem.model_fields.keys())
    return set(EvidenceItem.__fields__.keys())  # pydantic v1


def _filter_to_evidenceitem_fields(row: Dict[str, Any]) -> Dict[str, Any]:
    """
    Prevent unknown keys from breaking validation or polluting data.
    """
    allowed = _evidenceitem_allowed_fields()
    return {k: v for k, v in row.items() if k in allowed}


def extract_rows_from_pdf(pdf_path: str, excel_path: Optional[str] = None) -> List[dict]:
    """
    Recommended production approach:
    - Ask LLM for canonical keys (snake_case)
    - Filter to EvidenceItem fields
    - FRIENDLY STEP: fill missing canonical keys with None
    - Keep meaningful filter, Pydantic validation, dedupe
    """
    print("STEP A: extracting text", flush=True)
    text = extract_text_from_pdf(pdf_path)

    print("STEP B: chunking text", len(text), flush=True)
    chunks = chunk_text(text, chunk_size=CHUNK_SIZE, overlap=CHUNK_OVERLAP)
    print("STEP C: chunks =", len(chunks), flush=True)

    if len(chunks) > MAX_CHUNKS:
        print(f"STEP D: capping chunks {len(chunks)} -> {MAX_CHUNKS}", flush=True)
        chunks = chunks[:MAX_CHUNKS]

    validated: List[dict] = []
    seen_hashes: Set[str] = set()

    allowed_fields = _evidenceitem_allowed_fields()
    canon_fill_keys = [k for k in CANON_KEYS if k in allowed_fields]

    print(f"\n📄 Processing {pdf_path} with {len(chunks)} chunks...\n", flush=True)

    for chunk_idx, chunk in enumerate(chunks):
        if not chunk.strip():
            continue

        print(f"[CHUNK {chunk_idx + 1}/{len(chunks)}] chars={len(chunk)}", flush=True)

        prompt = build_prompt(chunk, os.path.basename(pdf_path))
        response = call_llm_api(
            prompt,
            GROQ_API_KEY,
            MODEL_NAME,
            GROQ_API_URL,
            max_tokens=LLM_MAX_TOKENS,
            temperature=0,
            chunk_index=chunk_idx,
        )

        if not response:
            print(f"[CHUNK {chunk_idx}] No response from LLM, skipping...", flush=True)
            continue

        candidates = extract_json(response)
        print(f"[CHUNK {chunk_idx}] Extracted {len(candidates)} raw candidates", flush=True)

        if not isinstance(candidates, list):
            print(f"[CHUNK {chunk_idx}] Candidates not a list, skipping...", flush=True)
            continue

        for row in candidates:
            if not isinstance(row, dict):
                continue

            # Force filename (even if model forgot it)
            row["pdf_filename"] = os.path.basename(pdf_path)

            # Filter unknown keys BEFORE validation
            row = _filter_to_evidenceitem_fields(row)

            # FRIENDLY STEP (the missing piece): fill missing canonical keys with None
            # This prevents dropping rows just because the model forgot a field.
            for k in canon_fill_keys:
                row.setdefault(k, None)

            # Quick meaningfulness check before validation
            if not is_row_meaningful(row):
                continue

            try:
                item = EvidenceItem(**row)

                # normalize output dict for both pydantic v1/v2
                validated_item = item.model_dump() if hasattr(item, "model_dump") else item.dict()

                # Dedup by key signature
                row_hash = get_row_hash(validated_item)
                if row_hash in seen_hashes:
                    continue

                seen_hashes.add(row_hash)
                validated.append(validated_item)

            except ValidationError as ve:
                print(f"[CHUNK {chunk_idx}] Validation failed: {ve}", flush=True)
                continue

    print(f"\n✅ Total validated extracted items: {len(validated)}\n", flush=True)
    return validated