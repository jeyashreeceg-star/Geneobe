import fitz
import os
import json
import time
import requests
from typing import List, Set, Tuple
from pydantic import ValidationError
from schemas import EvidenceItem
import pandas as pd
from hashlib import md5

def normalize_keys(row, columns=None):
    map_dict = {
        "Traits": "traits",
        "Gene": "gene",
        "Gene Name": "gene_name",
        "Gene Description": "gene_description",
        "Rsid": "rsid",
        "Nucleotide change (on pos.strand)": "nucleotide_change",
        "Nutrient involved/trait": "nutrient_involved",
        "Risk allele": "risk_allele",
        "Normal allele": "normal_allele",
        "Year of Study": "year_of_study",
        "Ethnicity": "ethnicity",
        "Putative disease risk": "putative_disease_risk",
        "Sample size": "sample_size",
        "Human or animal studies": "study_type",
        "Findings of the study (nutrient gene interaction)/ disease risk": "findings",
        "Reference": "reference",
        "Pubmed ID": "pubmed_id",
        "pdf_filename": "pdf_filename"
    }
    out = {}
    for k, v in row.items():
        nk = map_dict.get(k, k).lower()
        if isinstance(v, str) and v.strip().lower() == "null":
            v = None
        if v == "":
            v = None
        if nk == "sample_size" and isinstance(v, str):
            v = v.replace(",", "")
            try:
                v = int(v)
            except Exception:
                v = None
        out[nk] = v
    if columns:
        for col in columns:
            if col not in out:
                out[col] = None
    return out

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")

if not GROQ_API_KEY:
    raise RuntimeError(
        "GROQ_API_KEY not found. Did you forget to load .env before importing?"
    )

GROQ_API_URL = os.getenv("GROQ_API_URL", "https://api.groq.com/openai/v1/chat/completions")
MODEL_NAME = os.getenv("GROQ_MODEL_NAME", "llama-3.1-8b-instant")

def get_excel_columns(path):
    if os.path.exists(path):
        df = pd.read_excel(path, nrows=0)
        return list(df.columns)
    return [
        "S.No","Traits","Gene","Gene Name","Gene Description","Rsid",
        "Nucleotide change (on pos.strand)","Nutrient involved/trait",
        "Risk allele","Normal allele","Year of Study","Ethnicity",
        "Putative disease risk","Sample size","Human or animal studies",
        "Findings of the study (nutrient gene interaction)/ disease risk",
        "Reference","Pubmed ID","pdf_filename"
    ]

def extract_text_from_pdf(pdf_path: str) -> str:
    doc = fitz.open(pdf_path)
    text = "\n".join(page.get_text() for page in doc)
    print(f"\n---EXTRACTED TEXT FROM {pdf_path} (first 2000 chars):---\n{text[:2000]}\n")
    return text

def chunk_text(text, chunk_size=4000, overlap=800):
    """
    Split text into overlapping chunks to preserve context.
    
    Args:
        text: Full text to chunk
        chunk_size: Size of each chunk (reduced from 5000 to 4000)
        overlap: Characters to overlap between chunks (e.g., 800 chars)
    
    Returns:
        List of overlapping text chunks
    """
    chunks = []
    start = 0
    
    while start < len(text):
        end = min(start + chunk_size, len(text))
        chunk = text[start:end]
        chunks.append(chunk)
        
        # Move start position by chunk_size - overlap
        start = end - overlap
        
        # Prevent infinite loop on very small texts
        if start >= len(text):
            break
    
    return chunks

def get_row_hash(row: dict) -> str:
    """
    Generate a hash for a row based on key fields to detect duplicates.
    """
    key_fields = (
        str(row.get("gene", "")).upper(),
        str(row.get("rsid", "")).lower(),
        str(row.get("findings", ""))[:100],  # First 100 chars of findings
    )
    return md5(str(key_fields).encode()).hexdigest()

def is_row_meaningful(row):
    """
    Check if a row has enough meaningful data to be included.
    At least 3 of the key fields must be present.
    """
    required_fields = ["gene", "traits", "nutrient_involved", "findings"]
    meaningful_count = sum(1 for key in required_fields if row.get(key) not in [None, "null", ""])
    
    # Need at least 3 meaningful fields
    return meaningful_count >= 3

def call_llm_api(prompt: str, api_key:str, model:str, api_url:str, max_tokens=2048, temperature=0, chunk_index=0):
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    json_data = {
        "model": model,
        "messages": [
            {"role":"system","content":"You are a biomedical assistant that extracts gene-nutrient evidence from academic prose, not just tables. Extract EVERY finding mentioned."},
            {"role":"user","content": prompt}
        ],
        "max_tokens": max_tokens,
        "temperature": temperature
    }
    
    retries = 0
    max_retries = 5
    base_wait = 10
    
    while retries < max_retries:
        try:
            resp = requests.post(api_url, headers=headers, json=json_data, timeout=30)
            
            if resp.status_code == 429:
                wait_time = base_wait * (2 ** retries)  # Exponential backoff
                print(f"[Chunk {chunk_index}] Rate limit hit. Waiting {wait_time}s before retry {retries + 1}/{max_retries}...")
                time.sleep(wait_time)
                retries += 1
                continue
            
            resp.raise_for_status()
            output = resp.json()["choices"][0]["message"]["content"]
            print(f"\n---LLM RAW RESPONSE (first 2000 chars):---\n{output[:2000]}\n")
            return output
            
        except requests.exceptions.Timeout:
            print(f"[Chunk {chunk_index}] Timeout. Retrying...")
            retries += 1
            time.sleep(5)
        except requests.exceptions.HTTPError as e:
            status = getattr(e.response, 'status_code', None)
            print(f"[Chunk {chunk_index}] HTTPError: {e}, status: {status}")
            
            if status == 429:
                wait_time = base_wait * (2 ** retries)
                print(f"[Chunk {chunk_index}] Rate limit, waiting {wait_time}s...")
                time.sleep(wait_time)
                retries += 1
            else:
                raise
        except Exception as e:
            print(f"[Chunk {chunk_index}] Error in LLM API call: {str(e)}")
            retries += 1
            time.sleep(3)
    
    print(f"[Chunk {chunk_index}] Failed to get response after {max_retries} retries.")
    return ""

def extract_json(text: str):
    try:
        start = text.index("[")
        end = text.rfind("]") + 1 if "]" in text else len(text)
        candidate = text[start:end]
        if not candidate.endswith("]"):
            candidate += "]"
        if candidate.count("{") > candidate.count("}"):
            candidate = candidate[:candidate.rfind("}")+1] + "]"
        return json.loads(candidate)
    except Exception as e:
        print("Error extracting JSON:", e)
        print("Raw LLM output for debugging:", text[:1000])
        return []

def build_prompt(chunk, field_names, pdf_filename):
    prompt = f"""
Extract EVERY gene-nutrient, gene-disease, or genetic variant evidence described in the following academic text. Do not skip any findings.

Even if information is presented in prose, summary sections, figures, or complex tables - extract all of it.

Return a JSON ARRAY. Each object must use these exact keys:
{json.dumps(field_names)}

Rules:
- If a value is missing, use null or empty string.
- Pull evidence even if source is a paragraph, table, or figure caption.
- EXTRACT EVERY FINDING - do not limit results.
- If study-level fields such as year_of_study or ethnicity apply to all entries in this section (even if described elsewhere in the chunk), fill them in each object; otherwise leave as null.
- If a formal citation or reference is not explicitly given, extract any available study author, year, DOI, or publication information.
- pdf_filename must be: "{pdf_filename}"
- Only output the JSON array, NO commentary or explanation.

TEXT:
{chunk}
"""
    return prompt

def extract_rows_from_pdf(pdf_path: str, excel_path: str = None) -> List[dict]:
    """
    Extract all gene-nutrient evidence rows from a PDF.
    
    Args:
        pdf_path: Path to PDF file
        excel_path: Path to existing Excel file (to get column structure)
    
    Returns:
        List of validated EvidenceItem dictionaries
    """
    text = extract_text_from_pdf(pdf_path)
    columns_excel = get_excel_columns(excel_path if excel_path else "")
    columns = [
        "traits", "gene", "gene_name", "gene_description", "rsid", "nucleotide_change",
        "nutrient_involved", "risk_allele", "normal_allele", "year_of_study", "ethnicity",
        "putative_disease_risk", "sample_size", "study_type", "findings", "reference",
        "pubmed_id", "pdf_filename"
    ]
    field_names = [c for c in columns_excel if c.lower() != "s.no"]
    
    # Use overlapping chunks for better context
    chunks = chunk_text(text, chunk_size=4000, overlap=800)
    validated = []
    seen_hashes: Set[str] = set()
    
    print(f"\n📄 Processing {pdf_path} with {len(chunks)} overlapping chunks...\n")
    
    for chunk_idx, chunk in enumerate(chunks):
        if not chunk.strip():
            continue
            
        print(f"\n[CHUNK {chunk_idx + 1}/{len(chunks)}] (first 500 chars):\n{chunk[:500]}\n")
        
        prompt = build_prompt(chunk, field_names, os.path.basename(pdf_path))
        response = call_llm_api(
            prompt, GROQ_API_KEY, MODEL_NAME, GROQ_API_URL, 
            max_tokens=2048, temperature=0, chunk_index=chunk_idx
        )
        
        if not response:
            print(f"[CHUNK {chunk_idx}] No response from LLM, skipping...")
            continue
        
        candidates = extract_json(response)
        print(f"[CHUNK {chunk_idx}] Extracted {len(candidates)} raw candidates")
        
        for row in candidates:
            row["pdf_filename"] = os.path.basename(pdf_path)
            row = normalize_keys(row, columns)
            
            # ✅ Filter out meaningless rows
            if not is_row_meaningful(row):
                print(f"[CHUNK {chunk_idx}] Skipping non-meaningful row: {row.get('gene')} / {row.get('rsid')}")
                continue
            
            try:
                validated_item = EvidenceItem(**row).dict()
                
                # ✅ Deduplication: Skip duplicate findings
                row_hash = get_row_hash(validated_item)
                if row_hash in seen_hashes:
                    print(f"[CHUNK {chunk_idx}] Skipping duplicate: {validated_item.get('gene')} / {validated_item.get('rsid')}")
                    continue
                
                seen_hashes.add(row_hash)
                validated.append(validated_item)
                print(f"[CHUNK {chunk_idx}] ✅ Added: {validated_item.get('gene')} / {validated_item.get('rsid')}")
                
            except ValidationError as ve:
                print(f"[CHUNK {chunk_idx}] ❌ Validation failed for: {row.get('gene')}\nReason: {ve}")
                continue
    
    print(f"\n✅ Total validated extracted items: {len(validated)}\n")
    return validated