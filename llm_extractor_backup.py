import fitz
import os
import json
import time
import requests
from typing import List
from pydantic import ValidationError
from schemas import EvidenceItem
import pandas as pd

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
        # Convert string "null", None, or empty to None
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

def chunk_text(text, max_length=5000):
    return [text[i:i+max_length] for i in range(0, len(text), max_length)]

def call_llm_api(prompt: str, api_key:str, model:str, api_url:str, max_tokens=2048, temperature=0):
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    json_data = {
        "model": model,
        "messages": [
            {"role":"system","content":"You are a biomedical assistant that extracts gene-nutrient evidence from academic prose, not just tables."},
            {"role":"user","content": prompt}
        ],
        "max_tokens": max_tokens,
        "temperature": temperature
    }
    for _ in range(3):  # Retry up to 3 times on rate limit/connection
        try:
            resp = requests.post(api_url, headers=headers, json=json_data)
            if resp.status_code == 429:
                print("Rate limit or quota exceeded. Sleeping 10s before retrying...")
                time.sleep(10)
                continue
            resp.raise_for_status()
            output = resp.json()["choices"][0]["message"]["content"]
            print(f"\n---LLM RAW RESPONSE (first 2000 chars):---\n{output[:2000]}\n")
            return output
        except requests.exceptions.HTTPError as e:
            print(f"HTTPError: {e}, status: {getattr(e.response,'status_code',None)}")
            if getattr(e.response, 'status_code', None) == 429:
                print("Quota/rate limit hit, sleeping 10s...")
                time.sleep(10)
                continue
            else:
                raise
        except Exception as e:
            print("Error in LLM API call:", str(e))
            time.sleep(3)
    print("Failed to get a response from LLM after retries.")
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
Extract every gene-nutrient, gene-disease, or genetic variant evidence described in the following academic text, even if information is presented in prose, summary sections, figures, or complex tables. Look for findings, associations, and study results.

Return a JSON ARRAY. Each object must use these exact keys:
{json.dumps(field_names)}

Rules:
- If a value is missing, use null or empty string.
- Pull evidence even if source is a paragraph, table, or figure.
- If study-level fields such as year_of_study or ethnicity apply to all entries in this section (even if described elsewhere in the chunk), fill them in each object; otherwise leave as null.
- If a formal citation or reference is not explicitly given, extract any available study author, year, DOI, or publication information.
- pdf_filename must be: "{pdf_filename}"
- Only output the JSON array, NO commentary or explanation.

TEXT:
{chunk}
"""
    return prompt

def is_row_meaningful(row):
    required_fields = ["gene", "traits", "rsid", "nutrient_involved", "findings"]
    return any(row.get(key) not in [None, "null", ""] for key in required_fields)

def extract_rows_from_pdf(pdf_path: str, excel_path:str=None) -> List[dict]:
    text = extract_text_from_pdf(pdf_path)
    columns_excel = get_excel_columns(excel_path if excel_path else "")
    columns = [
        "traits", "gene", "gene_name", "gene_description", "rsid", "nucleotide_change",
        "nutrient_involved", "risk_allele", "normal_allele", "year_of_study", "ethnicity",
        "putative_disease_risk", "sample_size", "study_type", "findings", "reference",
        "pubmed_id", "pdf_filename"
    ]
    field_names = [c for c in columns_excel if c.lower() != "s.no"]
    chunks = chunk_text(text)
    validated = []

    for chunk in chunks:
        prompt = build_prompt(chunk, field_names, os.path.basename(pdf_path))
        print(f"\n[CHUNK of PDF] (first 500 chars):\n{chunk[:500]}\n")
        print(f"\n[BUILT PROMPT sent to LLM]:\n{prompt[:1200]}\n")
        response = call_llm_api(
            prompt, GROQ_API_KEY, MODEL_NAME, GROQ_API_URL, max_tokens=2048, temperature=0
        )
        candidates = extract_json(response)
        for row in candidates:
            row["pdf_filename"] = os.path.basename(pdf_path)
            row = normalize_keys(row, columns)
            try:
                validated.append(EvidenceItem(**row).dict())
            except ValidationError as ve:
                print(f"Validation failed for normalized: {row}\nReason: {ve}")
                continue

    print(f"\nTotal validated extracted items: {len(validated)}\n")
    return validated