import os
from dotenv import load_dotenv
load_dotenv()

from fastapi import FastAPI, UploadFile, File, HTTPException, Depends, Header
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import IntegrityError
from datetime import datetime, timedelta
import pandas as pd
import json
import jwt
from passlib.context import CryptContext
from typing import Optional, List
import asyncio
from concurrent.futures import ThreadPoolExecutor

from llm_extractor import extract_rows_from_pdf
from models import init_db, SessionLocal, GeneNutrientEvidence, Extraction, User, ExtractionStatus, UserRole
from schemas import (
    ResearcherRegister, DoctorRegister, UserLogin, TokenResponse, UserResponse,
    ResearcherSettingsUpdate, DoctorSettingsUpdate, ChangePassword
)

UPLOAD_DIR = "./uploads"
EXCEL_DIR = "./excel_outputs"

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(EXCEL_DIR, exist_ok=True)

try:
    pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")
except Exception:
    pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")

SECRET_KEY = os.getenv("SECRET_KEY", "your-secret-key-change-in-production")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7  # 7 days

app = FastAPI(title="Gene–Nutrient Evidence API", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

executor = ThreadPoolExecutor(max_workers=3)

COLS = [
    "S.No", "traits", "gene", "gene_name", "gene_description", "rsid",
    "nucleotide_change", "nutrient_involved", "risk_allele",
    "normal_allele", "year_of_study", "ethnicity",
    "putative_disease_risk", "sample_size", "study_type",
    "findings", "reference", "pubmed_id", "pdf_filename"
]

# ============ UTILITY FUNCTIONS ============

def hash_password(password: str) -> str:
    if len(password.encode('utf-8')) > 72:
        password = password[:72]
    return pwd_context.hash(password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    if len(plain_password.encode('utf-8')) > 72:
        plain_password = plain_password[:72]
    return pwd_context.verify(plain_password, hashed_password)

def create_access_token(user_id: int, role: str):
    payload = {
        "sub": str(user_id),
        "role": role,
        "exp": datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    }
    token = jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)
    return token

def verify_token(token: str):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: int = int(payload.get("sub"))
        role: str = payload.get("role")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Invalid token")
        return user_id, role
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

def get_current_user(authorization: Optional[str] = Header(None)):
    if not authorization:
        raise HTTPException(status_code=401, detail="Missing authorization header")
    
    try:
        scheme, token = authorization.split()
        if scheme.lower() != "bearer":
            raise HTTPException(status_code=401, detail="Invalid authentication scheme")
        return verify_token(token)
    except ValueError:
        raise HTTPException(status_code=401, detail="Invalid authorization header")

def write_excel_per_pdf(rows, pdf_filename):
    base = os.path.splitext(pdf_filename)[0]
    excel_path = os.path.join(EXCEL_DIR, f"{base}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx")

    filtered = []
    seen = set()

    for r in rows:
        if not any(r.get(k) for k in ["gene", "traits", "rsid"]):
            continue

        key = (
            (r.get("gene") or "").lower().strip(),
            (r.get("nutrient_involved") or "").lower().strip(),
            (r.get("reference") or "").lower().strip()
        )
        if key in seen:
            continue
        seen.add(key)
        filtered.append(r)

    data_cols = [c for c in COLS if c != "S.No"]
    df = pd.DataFrame(filtered, columns=data_cols)
    df.insert(0, "S.No", range(1, len(df) + 1))
    df = df[COLS]

    df.to_excel(excel_path, index=False)
    return excel_path, len(df)

def analyze_pdf_background(extraction_id: int, pdf_path: str, pdf_filename: str):
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
        
        if not extraction:
            return

        print(f"Starting AI analysis for extraction {extraction_id}...")
        
        rows = extract_rows_from_pdf(pdf_path)
        if not rows:
            print(f"No rows extracted for extraction {extraction_id}")
            extraction.status = ExtractionStatus.PENDING
            session.commit()
            return

        excel_path, excel_rows = write_excel_per_pdf(rows, pdf_filename)
        print(f"Excel created with {excel_rows} rows for extraction {extraction_id}")

        extraction.extracted_data = json.dumps(rows)
        extraction.excel_path = excel_path
        extraction.status = ExtractionStatus.PENDING
        session.commit()
        
        print(f"Analysis complete for extraction {extraction_id}")
    except Exception as e:
        print(f"Error in background analysis: {str(e)}")
    finally:
        session.close()

# ============ AUTH ENDPOINTS ============

@app.post("/api/auth/register/researcher")
async def register_researcher(data: ResearcherRegister):
    if data.password != data.password_confirm:
        raise HTTPException(status_code=400, detail="Passwords do not match")
    
    session = SessionLocal()
    try:
        existing = session.query(User).filter(User.email == data.email).first()
        if existing:
            raise HTTPException(status_code=400, detail="Email already registered")
        
        user = User(
            email=data.email,
            full_name=data.full_name,
            institution=data.institution,
            password_hash=hash_password(data.password),
            role=UserRole.RESEARCHER
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        
        token = create_access_token(user.id, user.role.value)
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": {
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "role": user.role.value
            }
        }
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=400, detail="Email already registered")
    finally:
        session.close()

@app.post("/api/auth/register/doctor")
async def register_doctor(data: DoctorRegister):
    if data.password != data.password_confirm:
        raise HTTPException(status_code=400, detail="Passwords do not match")
    
    session = SessionLocal()
    try:
        existing = session.query(User).filter(User.email == data.email).first()
        if existing:
            raise HTTPException(status_code=400, detail="Email already registered")
        
        user = User(
            email=data.email,
            full_name=data.full_name,
            license_number=data.license_number,
            password_hash=hash_password(data.password),
            role=UserRole.DOCTOR
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        
        token = create_access_token(user.id, user.role.value)
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": {
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "role": user.role.value
            }
        }
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=400, detail="Email already registered")
    finally:
        session.close()

@app.post("/api/auth/login")
async def login(data: UserLogin):
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.email == data.email).first()
        if not user or not verify_password(data.password, user.password_hash):
            raise HTTPException(status_code=401, detail="Invalid credentials")
        
        if not user.is_active:
            raise HTTPException(status_code=403, detail="User account is inactive")
        
        token = create_access_token(user.id, user.role.value)
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": {
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "role": user.role.value
            }
        }
    finally:
        session.close()

# ============ SETTINGS ENDPOINTS ============

@app.get("/api/researcher/profile")
async def get_researcher_profile(current_user = Depends(get_current_user)):
    user_id, role = current_user
    
    if role != UserRole.RESEARCHER.value:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        return {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "institution": user.institution,
            "created_at": user.created_at.isoformat()
        }
    finally:
        session.close()

@app.put("/api/researcher/profile")
async def update_researcher_profile(
    data: ResearcherSettingsUpdate,
    current_user = Depends(get_current_user)
):
    user_id, role = current_user
    
    if role != UserRole.RESEARCHER.value:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        if data.full_name:
            user.full_name = data.full_name
        if data.institution:
            user.institution = data.institution
        
        session.commit()
        
        return {
            "status": "updated",
            "user": {
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "institution": user.institution
            }
        }
    finally:
        session.close()

@app.get("/api/doctor/profile")
async def get_doctor_profile(current_user = Depends(get_current_user)):
    user_id, role = current_user
    
    if role != UserRole.DOCTOR.value:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        return {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "license_number": user.license_number,
            "created_at": user.created_at.isoformat()
        }
    finally:
        session.close()

@app.put("/api/doctor/profile")
async def update_doctor_profile(
    data: DoctorSettingsUpdate,
    current_user = Depends(get_current_user)
):
    user_id, role = current_user
    
    if role != UserRole.DOCTOR.value:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        if data.full_name:
            user.full_name = data.full_name
        if data.specialization:
            user.institution = data.specialization  # Store specialization in institution field
        
        session.commit()
        
        return {
            "status": "updated",
            "user": {
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "license_number": user.license_number
            }
        }
    finally:
        session.close()

@app.post("/api/change_password")
async def change_password(
    data: ChangePassword,
    current_user = Depends(get_current_user)
):
    user_id, role = current_user
    
    if data.new_password != data.confirm_password:
        raise HTTPException(status_code=400, detail="Passwords don't match")
    
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        if not verify_password(data.old_password, user.password_hash):
            raise HTTPException(status_code=400, detail="Old password incorrect")
        
        user.password_hash = hash_password(data.new_password)
        session.commit()
        
        return {"status": "password_changed", "message": "Password updated successfully"}
    finally:
        session.close()

# ============ RESEARCHER ENDPOINTS ============

@app.post("/api/upload_pdf")
async def upload_pdf(file: UploadFile = File(...), current_user = Depends(get_current_user)):
    user_id, role = current_user
    
    if role != UserRole.RESEARCHER.value:
        raise HTTPException(status_code=403, detail="Only researchers can upload PDFs")
    
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files allowed")

    file_content = await file.read()
    file_size = len(file_content)

    pdf_path = os.path.join(UPLOAD_DIR, file.filename)
    with open(pdf_path, "wb") as f:
        f.write(file_content)

    session = SessionLocal()
    try:
        extraction = Extraction(
            researcher_id=user_id,
            pdf_filename=file.filename,
            status=ExtractionStatus.PENDING
        )
        session.add(extraction)
        session.commit()
        extraction_id = extraction.id
        
        return {
            "status": "ok",
            "extraction_id": extraction_id,
            "pdf": file.filename,
            "file_size": file_size,
            "file_size_mb": f"{file_size / (1024*1024):.2f} MB"
        }
    finally:
        session.close()

@app.post("/api/upload_multiple_pdfs")
async def upload_multiple_pdfs(files: List[UploadFile] = File(...), current_user = Depends(get_current_user)):
    user_id, role = current_user
    
    if role != UserRole.RESEARCHER.value:
        raise HTTPException(status_code=403, detail="Only researchers can upload PDFs")
    
    results = []
    session = SessionLocal()
    
    try:
        for file in files:
            if not file.filename.lower().endswith(".pdf"):
                results.append({
                    "filename": file.filename,
                    "status": "error",
                    "message": "Only PDF files allowed"
                })
                continue

            file_content = await file.read()
            pdf_path = os.path.join(UPLOAD_DIR, file.filename)
            with open(pdf_path, "wb") as f:
                f.write(file_content)

            extraction = Extraction(
                researcher_id=user_id,
                pdf_filename=file.filename,
                status=ExtractionStatus.PENDING
            )
            session.add(extraction)
            session.flush()
            
            results.append({
                "filename": file.filename,
                "status": "queued",
                "extraction_id": extraction.id,
                "file_size_mb": f"{len(file_content) / (1024*1024):.2f} MB"
            })
        
        session.commit()
        return {"status": "ok", "total_files": len(files), "results": results}
    finally:
        session.close()

@app.post("/api/analyze_pdf/{extraction_id}")
async def analyze_pdf(extraction_id: int, current_user = Depends(get_current_user)):
    user_id, role = current_user
    
    if role != UserRole.RESEARCHER.value:
        raise HTTPException(status_code=403, detail="Only researchers can analyze PDFs")
    
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(
            Extraction.id == extraction_id,
            Extraction.researcher_id == user_id
        ).first()
        
        if not extraction:
            raise HTTPException(status_code=404, detail="Extraction not found")

        pdf_path = os.path.join(UPLOAD_DIR, extraction.pdf_filename)
        if not os.path.exists(pdf_path):
            raise HTTPException(status_code=404, detail="PDF file not found")

        loop = asyncio.get_event_loop()
        loop.run_in_executor(
            executor,
            analyze_pdf_background,
            extraction_id,
            pdf_path,
            extraction.pdf_filename
        )

        return {
            "status": "analyzing",
            "extraction_id": extraction_id,
            "message": "PDF analysis started"
        }
    finally:
        session.close()

@app.get("/api/researcher/my_uploads")
async def get_researcher_uploads(current_user = Depends(get_current_user)):
    user_id, role = current_user
    
    if role != UserRole.RESEARCHER.value:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    session = SessionLocal()
    try:
        extractions = session.query(Extraction).filter(
            Extraction.researcher_id == user_id
        ).order_by(Extraction.created_at.desc()).all()
        
        result = []
        for extraction in extractions:
            pdf_path = os.path.join(UPLOAD_DIR, extraction.pdf_filename)
            file_size = os.path.getsize(pdf_path) if os.path.exists(pdf_path) else 0
            
            result.append({
                "extraction_id": extraction.id,
                "pdf_filename": extraction.pdf_filename,
                "status": extraction.status.value,
                "created_at": extraction.created_at.isoformat(),
                "reviewed_at": extraction.reviewed_at.isoformat() if extraction.reviewed_at else None,
                "feedback": extraction.doctor_feedback,
                "file_size_mb": f"{file_size / (1024*1024):.2f} MB"
            })
        
        return {"uploads": result}
    finally:
        session.close()

@app.get("/api/researcher/approved_downloads")
async def get_approved_downloads(current_user = Depends(get_current_user)):
    user_id, role = current_user
    
    if role != UserRole.RESEARCHER.value:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    session = SessionLocal()
    try:
        extractions = session.query(Extraction).filter(
            Extraction.researcher_id == user_id,
            Extraction.status == ExtractionStatus.APPROVED
        ).order_by(Extraction.reviewed_at.desc()).all()
        
        result = []
        for extraction in extractions:
            result.append({
                "extraction_id": extraction.id,
                "pdf_filename": extraction.pdf_filename,
                "approved_at": extraction.reviewed_at.isoformat(),
                "excel_path": extraction.excel_path
            })
        
        return {"approved_files": result}
    finally:
        session.close()

@app.get("/api/download_excel/{extraction_id}")
async def download_excel(extraction_id: int, current_user = Depends(get_current_user)):
    user_id, role = current_user
    
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
        
        if not extraction:
            raise HTTPException(status_code=404, detail="Extraction not found")
        
        if role == UserRole.RESEARCHER.value and extraction.researcher_id != user_id:
            raise HTTPException(status_code=403, detail="Unauthorized")
        
        if extraction.status != ExtractionStatus.APPROVED:
            raise HTTPException(status_code=403, detail="File not approved yet")

        excel_path = extraction.excel_path
        if not os.path.exists(excel_path):
            raise HTTPException(status_code=404, detail="Excel file not found")

        filename = os.path.basename(extraction.pdf_filename).replace('.pdf', '.xlsx')
        return FileResponse(excel_path, filename=filename)
    finally:
        session.close()

# ============ DOCTOR ENDPOINTS ============

@app.get("/api/doctor/pending_reviews")
async def get_pending_reviews(current_user = Depends(get_current_user)):
    user_id, role = current_user
    
    if role != UserRole.DOCTOR.value:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    session = SessionLocal()
    try:
        pending = session.query(Extraction).filter(
            Extraction.status == ExtractionStatus.PENDING
        ).order_by(Extraction.created_at.desc()).all()
        
        result = []
        for extraction in pending:
            data = json.loads(extraction.extracted_data) if extraction.extracted_data else []
            researcher = session.query(User).filter(User.id == extraction.researcher_id).first()
            
            result.append({
                "extraction_id": extraction.id,
                "pdf_filename": extraction.pdf_filename,
                "researcher_name": researcher.full_name if researcher else "Unknown",
                "researcher_email": researcher.email if researcher else "Unknown",
                "created_at": extraction.created_at.isoformat(),
                "row_count": len(data),
                "preview": data[:5]
            })
        
        return {"pending_reviews": result}
    finally:
        session.close()

@app.get("/api/doctor/completed_reviews")
async def get_completed_reviews(current_user = Depends(get_current_user)):
    user_id, role = current_user
    
    if role != UserRole.DOCTOR.value:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    session = SessionLocal()
    try:
        completed = session.query(Extraction).filter(
            Extraction.status.in_([ExtractionStatus.APPROVED, ExtractionStatus.REJECTED])
        ).order_by(Extraction.reviewed_at.desc()).all()
        
        result = []
        for extraction in completed:
            researcher = session.query(User).filter(User.id == extraction.researcher_id).first()
            
            result.append({
                "extraction_id": extraction.id,
                "pdf_filename": extraction.pdf_filename,
                "researcher_name": researcher.full_name if researcher else "Unknown",
                "status": extraction.status.value,
                "reviewed_at": extraction.reviewed_at.isoformat() if extraction.reviewed_at else None,
                "feedback": extraction.doctor_feedback
            })
        
        return {"completed_reviews": result}
    finally:
        session.close()

@app.post("/api/doctor/approve/{extraction_id}")
async def approve_extraction(extraction_id: int, current_user = Depends(get_current_user)):
    user_id, role = current_user
    
    if role != UserRole.DOCTOR.value:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
        
        if not extraction:
            raise HTTPException(status_code=404, detail="Extraction not found")

        extraction.status = ExtractionStatus.APPROVED
        extraction.reviewed_at = datetime.utcnow()
        extraction.reviewed_by = user_id
        session.commit()

        return {
            "status": "approved",
            "extraction_id": extraction_id,
            "message": "Extraction approved successfully"
        }
    finally:
        session.close()

@app.post("/api/doctor/reject/{extraction_id}")
async def reject_extraction(
    extraction_id: int,
    feedback: str = "",
    current_user = Depends(get_current_user)
):
    user_id, role = current_user
    
    if role != UserRole.DOCTOR.value:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
        
        if not extraction:
            raise HTTPException(status_code=404, detail="Extraction not found")

        extraction.status = ExtractionStatus.REJECTED
        extraction.reviewed_at = datetime.utcnow()
        extraction.reviewed_by = user_id
        extraction.doctor_feedback = feedback if feedback else "Rejected by doctor"
        session.commit()

        return {
            "status": "rejected",
            "extraction_id": extraction_id,
            "filename": extraction.pdf_filename,
            "feedback": extraction.doctor_feedback
        }
    finally:
        session.close()

@app.get("/")
def root():
    return {"message": "Gene–Nutrient Evidence API v2 is running"}

@app.on_event("startup")
def startup_event():
    init_db()