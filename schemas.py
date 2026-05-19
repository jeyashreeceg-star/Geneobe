from pydantic import BaseModel, Field, validator, EmailStr
from typing import Optional, List, Dict, Any
import re

RSID_REGEX = re.compile(r"^rs\d+$", re.IGNORECASE)


class EvidenceItem(BaseModel):
    traits: Optional[str] = None
    gene: Optional[str] = None
    gene_name: Optional[str] = None
    gene_description: Optional[str] = None
    rsid: Optional[str] = None
    nucleotide_change: Optional[str] = None
    nutrient_involved: Optional[str] = None
    risk_allele: Optional[str] = None
    normal_allele: Optional[str] = None
    year_of_study: Optional[int] = None
    ethnicity: Optional[str] = None
    putative_disease_risk: Optional[str] = None
    sample_size: Optional[int] = None
    study_type: Optional[str] = None
    findings: Optional[str] = None
    reference: Optional[str] = None
    pubmed_id: Optional[str] = None
    pdf_filename: Optional[str] = None

    @validator("rsid", pre=True)
    def check_rsid(cls, v):
        if v is None or v == "null":
            return None
        if not RSID_REGEX.match(str(v)):
            return None
        return str(v).lower()

    @validator("gene", pre=True)
    def gene_upper(cls, v):
        if v and v != "null":
            return str(v).upper()
        return None

    @validator("year_of_study", pre=True)
    def parse_year(cls, v):
        if v is None or v == "null":
            return None
        if isinstance(v, int):
            return v
        if isinstance(v, str):
            match = re.search(r"\d{4}", v)
            if match:
                return int(match.group())
        return None

    @validator("sample_size", pre=True)
    def parse_sample_size(cls, v):
        if v is None or v == "null":
            return None
        if isinstance(v, int):
            return v
        if isinstance(v, str):
            v = v.replace(",", "").strip()
            try:
                return int(v)
            except Exception:
                return None
        return None


# ==========================
# NEW: Sheet Editing schemas
# ==========================

class SheetRow(BaseModel):
    """
    A flexible row for the "cloud excel".
    We'll keep keys as your canonical fields (traits/gene/rsid/...).
    """
    traits: Optional[str] = None
    gene: Optional[str] = None
    gene_name: Optional[str] = None
    gene_description: Optional[str] = None
    rsid: Optional[str] = None
    nucleotide_change: Optional[str] = None
    nutrient_involved: Optional[str] = None
    risk_allele: Optional[str] = None
    normal_allele: Optional[str] = None
    year_of_study: Optional[int] = None
    ethnicity: Optional[str] = None
    putative_disease_risk: Optional[str] = None
    sample_size: Optional[int] = None
    study_type: Optional[str] = None
    findings: Optional[str] = None
    reference: Optional[str] = None
    pubmed_id: Optional[str] = None
    pdf_filename: Optional[str] = None


class SheetDataResponse(BaseModel):
    extraction_id: int
    pdf_filename: str
    rows: List[SheetRow]
    last_saved_at: Optional[str] = None  # optional; backend can fill later


class SheetSaveRequest(BaseModel):
    rows: List[SheetRow]


class ReviewActionRequest(BaseModel):
    comment: Optional[str] = None


# ============ AUTH SCHEMAS ============

class ResearcherRegister(BaseModel):
    full_name: str
    email: EmailStr
    institution: str
    password: str
    password_confirm: str

    @validator("password")
    def validate_password(cls, v):
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters")
        return v


class DoctorRegister(BaseModel):
    full_name: str
    email: EmailStr
    license_number: str
    password: str
    password_confirm: str

    @validator("password")
    def validate_password(cls, v):
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters")
        return v


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    id: int
    email: str
    full_name: str
    role: str

    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse


# ============ SETTINGS SCHEMAS ============

class ResearcherSettingsUpdate(BaseModel):
    full_name: Optional[str] = None
    institution: Optional[str] = None
    specialization: Optional[str] = None
    bio: Optional[str] = None
    phone: Optional[str] = None
    years_experience: Optional[int] = None
    research_interests: Optional[str] = None


class DoctorSettingsUpdate(BaseModel):
    full_name: Optional[str] = None
    specialization: Optional[str] = None
    hospital_name: Optional[str] = None
    phone: Optional[str] = None
    years_experience: Optional[int] = None
    certifications: Optional[str] = None
    bio: Optional[str] = None


class ChangePassword(BaseModel):
    old_password: str
    new_password: str
    confirm_password: str

    @validator("new_password")
    def validate_new_password(cls, v):
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters")
        return v

    @validator("confirm_password")
    def validate_confirm(cls, v, values):
        if "new_password" in values and v != values["new_password"]:
            raise ValueError("Passwords do not match")
        return v