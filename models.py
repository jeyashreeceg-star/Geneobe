from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime, Enum, ForeignKey
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, relationship
from datetime import datetime
import enum
import os

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./gene_nutrient.db")

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if "sqlite" in DATABASE_URL else {}
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

class UserRole(str, enum.Enum):
    RESEARCHER = "RESEARCHER"  # Changed from "researcher"
    DOCTOR = "DOCTOR"          # Changed from "doctor"
    ADMIN = "ADMIN"            # Changed from "admin"

class ExtractionStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True)
    full_name = Column(String)
    institution = Column(String, nullable=True)
    license_number = Column(String, nullable=True)
    password_hash = Column(String)
    role = Column(Enum(UserRole), default=UserRole.RESEARCHER)
    is_active = Column(Integer, default=0)  # Changed: 0 means pending approval, 1 means active
    is_verified = Column(Integer, default=0)  # New: email verified
    otp_code = Column(String, nullable=True)  # New: OTP for verification
    otp_expiry = Column(DateTime, nullable=True)  # New: OTP expiry time
    created_at = Column(DateTime, default=datetime.utcnow)

    extractions = relationship("Extraction", back_populates="researcher", foreign_keys="Extraction.researcher_id")

class Extraction(Base):
    __tablename__ = "extractions"

    id = Column(Integer, primary_key=True, index=True)
    researcher_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    pdf_filename = Column(String)
    extracted_data = Column(Text, nullable=True)
    excel_path = Column(String, nullable=True)
    edited_data = Column(Text, nullable=True)
    status = Column(Enum(ExtractionStatus), default=ExtractionStatus.PENDING)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    reviewed_at = Column(DateTime, nullable=True)
    reviewed_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    doctor_feedback = Column(Text, nullable=True)

    researcher = relationship("User", back_populates="extractions", foreign_keys=[researcher_id])


class GeneNutrientEvidence(Base):
    __tablename__ = "gene_nutrient_evidence"

    id = Column(Integer, primary_key=True, index=True)
    s_no = Column(Integer)
    traits = Column(String)
    gene = Column(String)
    gene_name = Column(String)
    gene_description = Column(Text)
    rsid = Column(String)
    nucleotide_change = Column(String)
    nutrient_involved = Column(String)
    risk_allele = Column(String)
    normal_allele = Column(String)
    year_of_study = Column(Integer)
    ethnicity = Column(String)
    putative_disease_risk = Column(String)
    sample_size = Column(String)
    study_type = Column(String)
    findings = Column(Text)
    reference = Column(String)
    pubmed_id = Column(String)


def init_db():
    Base.metadata.create_all(bind=engine)