import os
import json
import time
from hashlib import md5
from typing import List, Dict, Any

import fitz  # PyMuPDF
import requests
from pydantic import ValidationError

from schemas import EvidenceItem


# -----------------------------
# Config
# -----------------------------
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
MODEL_NAME = "llama-3.1-8b-instant"

MAX_CHUNKS = 8
CHUNK_SIZE = 4000
CHUNK_OVERLAP = 800

if not GROQ_API_KEY:
    raise RuntimeError("GROQ_API_KEY not found")


# -----------------------------
# Canonical schema
# -----------------------------
CANON_KEYS = [
    "traits","gene","gene_name","gene_description","rsid",
    "nucleotide_change","nutrient_involved","risk_allele",
    "normal_allele","year_of_study","ethnicity",
    "putative_disease_risk","sample_size","study_type",
    "findings","reference","pubmed_id","pdf_filename"
]


# -----------------------------
# PDF Extraction
# -----------------------------
def extract_text_from_pdf(pdf_path: str) -> str:
    with fitz.open(pdf_path) as doc:
        return "\n".join(page.get_text() for page in doc)


# -----------------------------
# Chunking
# -----------------------------
def chunk_text(text: str) -> List[str]:
    chunks, start = [], 0
    while start < len(text):
        end = min(start + CHUNK_SIZE, len(text))
        chunks.append(text[start:end])
        start = max(end - CHUNK_OVERLAP, start + 1)
    return chunks


# -----------------------------
# Prompt (FIXED)
# -----------------------------
def build_prompt(chunk: str, pdf_filename: str) -> str:
    return f"""
You are a biomedical data extraction system.

Extract ONLY meaningful rows.

Each row MUST be one of:
1. SNP-level → must include rsid
2. Trait-level → must include trait + finding
3. Study-level → disease/nutrient interaction

STRICT RULES:
- DO NOT split one concept into multiple rows
- DO NOT extract keywords as rows
- Prefer fewer high-quality rows
- If missing → null
- gene must be uppercase
- rsid only if explicitly present

Return JSON ARRAY with keys:
{json.dumps(CANON_KEYS)}

pdf_filename = "{pdf_filename}"

TEXT:
{chunk}
"""


# -----------------------------
# LLM Call
# -----------------------------
def call_llm(prompt: str) -> str:
    headers = {
        "Authorization": f"Bearer {GROQ_API_KEY}",
        "Content-Type": "application/json",
    }

    payload = {
        "model": MODEL_NAME,
        "messages": [
            {"role": "system", "content": "Return JSON only"},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0,
        "max_tokens": 1024,
    }

    for i in range(5):
        try:
            r = requests.post(GROQ_API_URL, headers=headers, json=payload, timeout=30)
            if r.status_code == 429:
                time.sleep(2 ** i)
                continue
            r.raise_for_status()
            return r.json()["choices"][0]["message"]["content"]
        except Exception:
            time.sleep(2)

    return ""


# -----------------------------
# JSON Extract
# -----------------------------
def extract_json(text: str):
    try:
        start = text.index("[")
        end = text.rfind("]") + 1
        return json.loads(text[start:end])
    except:
        return []


# -----------------------------
# Row Classification
# -----------------------------
def classify_row(row: Dict[str, Any]) -> str:
    if row.get("rsid"):
        return "SNP"
    elif row.get("traits") and row.get("findings"):
        return "TRAIT"
    elif row.get("nutrient_involved") or row.get("study_type"):
        return "STUDY"
    return "INVALID"


def is_fragmented_row(row: Dict[str, Any]) -> bool:
    filled = sum([
        bool(row.get("gene")),
        bool(row.get("rsid")),
        bool(row.get("traits")),
        bool(row.get("findings")),
        bool(row.get("nutrient_involved")),
    ])
    return filled < 2


def is_row_valid(row: Dict[str, Any]) -> bool:
    if classify_row(row) == "INVALID":
        return False
    if is_fragmented_row(row):
        return False
    return True


# -----------------------------
# Deduplication
# -----------------------------
def get_hash(row):
    return md5(str((
        row.get("gene"),
        row.get("rsid"),
        row.get("traits"),
        row.get("nutrient_involved"),
        row.get("findings")
    )).encode()).hexdigest()


# -----------------------------
# Limit Rows (IMPORTANT)
# -----------------------------
def limit_rows(rows: List[dict]) -> List[dict]:
    snp = [r for r in rows if r.get("rsid")]
    trait = [r for r in rows if r.get("traits") and not r.get("rsid")]
    study = [r for r in rows if r.get("study_type")]

    return snp[:2] + trait[:4] + study[:2]


# -----------------------------
# MAIN
# -----------------------------
def extract_rows_from_pdf(pdf_path: str) -> List[dict]:
    text = extract_text_from_pdf(pdf_path)
    chunks = chunk_text(text)[:MAX_CHUNKS]

    results = []
    seen = set()

    for chunk in chunks:
        prompt = build_prompt(chunk, os.path.basename(pdf_path))
        response = call_llm(prompt)

        if not response:
            continue

        rows = extract_json(response)

        for row in rows:
            if not isinstance(row, dict):
                continue

            row["pdf_filename"] = os.path.basename(pdf_path)

            if not is_row_valid(row):
                continue

            try:
                item = EvidenceItem(**row)
                data = item.model_dump()

                h = get_hash(data)
                if h in seen:
                    continue

                seen.add(h)
                data["row_type"] = classify_row(data)

                results.append(data)

            except ValidationError:
                continue

    results = limit_rows(results)
    print("Final rows:", len(results))
    return results