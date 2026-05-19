import os
from dotenv import load_dotenv
load_dotenv()
import hashlib
import json
import jwt
import asyncio
import traceback
import logging
import random
import string
import smtplib
import re
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from datetime import datetime, timedelta
import pandas as pd

from fastapi import FastAPI, UploadFile, File, HTTPException, Depends, Header, Request
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import IntegrityError
from passlib.context import CryptContext
from typing import Optional, List
from concurrent.futures import ThreadPoolExecutor
import csv
import io

from llm_extractor import extract_rows_from_pdf
from models import init_db, SessionLocal, GeneNutrientEvidence, Extraction, User, ExtractionStatus, UserRole
from schemas import (
    ResearcherRegister, DoctorRegister, UserLogin, TokenResponse, UserResponse,
    ResearcherSettingsUpdate, DoctorSettingsUpdate, ChangePassword,
    SheetDataResponse, SheetSaveRequest, ReviewActionRequest
)

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Track failed login attempts
failed_attempts = {}
admin_failed_attempts = {}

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

# Admin security configuration
ADMIN_ALLOWED_IPS = os.getenv("ADMIN_ALLOWED_IPS", "").split(",") if os.getenv("ADMIN_ALLOWED_IPS") else []
ADMIN_ALLOWED_HOURS_START = int(os.getenv("ADMIN_ALLOWED_HOURS_START", "0"))
ADMIN_ALLOWED_HOURS_END = int(os.getenv("ADMIN_ALLOWED_HOURS_END", "23"))

app = FastAPI(title="Gene–Nutrient Evidence API", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

executor = ThreadPoolExecutor(max_workers=4)

COLS = [
    "S.No", "traits", "gene", "gene_name", "gene_description", "rsid",
    "nucleotide_change", "nutrient_involved", "risk_allele",
    "normal_allele", "year_of_study", "ethnicity",
    "putative_disease_risk", "sample_size", "study_type",
    "findings", "reference", "pubmed_id", "pdf_filename"
]

# ==========================
# Email Configuration
# ==========================

ALLOWED_RESEARCHER_DOMAINS = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'aiims.edu', 'aiims.ac.in']
ALLOWED_DOCTOR_DOMAINS = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'parvathyhospital.com', 'parvathyhospital.in']

def generate_otp():
    return ''.join(random.choices(string.digits, k=6))

def send_otp_email(to_email: str, otp: str, name: str):
    try:
        smtp_server = os.getenv("EMAIL_HOST", "smtp.gmail.com")
        smtp_port = int(os.getenv("EMAIL_PORT", 587))
        smtp_user = os.getenv("EMAIL_USER")
        smtp_password = os.getenv("EMAIL_PASSWORD")
        
        if not smtp_user or not smtp_password:
            print(f"\n{'='*50}")
            print(f"OTP for {to_email}: {otp}")
            print(f"{'='*50}\n")
            return True
        
        subject = "GeneObe - Email Verification OTP"
        body = f"""
        Dear {name},
        
        Your One-Time Password (OTP) for email verification is: {otp}
        
        This OTP is valid for 10 minutes.
        
        Best regards,
        GeneObe Team
        """
        
        msg = MIMEMultipart()
        msg['From'] = smtp_user
        msg['To'] = to_email
        msg['Subject'] = subject
        msg.attach(MIMEText(body, 'plain'))
        
        server = smtplib.SMTP(smtp_server, smtp_port)
        server.starttls()
        server.login(smtp_user, smtp_password)
        server.send_message(msg)
        server.quit()
        
        print(f"OTP email sent to {to_email}")
        return True
    except Exception as e:
        print(f"Failed to send OTP email: {e}")
        print(f"\n{'='*50}")
        print(f"OTP for {to_email}: {otp}")
        print(f"{'='*50}\n")
        return False

def is_allowed_researcher_email(email: str) -> bool:
    return True

def is_allowed_doctor_email(email: str) -> bool:
    return True

# ==========================
# Admin Security Functions
# ==========================

def is_admin_ip_allowed(client_ip: str) -> bool:
    if not ADMIN_ALLOWED_IPS or ADMIN_ALLOWED_IPS == ['']:
        return True
    return client_ip in ADMIN_ALLOWED_IPS

def is_admin_time_allowed() -> bool:
    current_hour = datetime.now().hour
    return ADMIN_ALLOWED_HOURS_START <= current_hour <= ADMIN_ALLOWED_HOURS_END

def check_admin_rate_limit(email: str, client_ip: str) -> bool:
    key = f"{email}_{client_ip}"
    if key in admin_failed_attempts and admin_failed_attempts[key] >= 3:
        return False
    return True

def log_admin_action(admin_id: int, action: str, details: str, ip: str, user_agent: str):
    logger.info(f"ADMIN ACTION: User {admin_id} | Action: {action} | Details: {details} | IP: {ip}")

# ==========================
# Utility Functions
# ==========================

def hash_password(password: str) -> str:
    if len(password.encode("utf-8")) > 72:
        password = password[:72]
    return pwd_context.hash(password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    if len(plain_password.encode("utf-8")) > 72:
        plain_password = plain_password[:72]
    
    if hashed_password.startswith("sha256$"):
        stored_hash = hashed_password.replace("sha256$", "")
        return hashlib.sha256(plain_password.encode()).hexdigest() == stored_hash
    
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
def is_researcher(role: str) -> bool:
    return role.lower() == "researcher"

def is_doctor(role: str) -> bool:
    return role.lower() == "doctor"

def is_admin(role: str) -> bool:
    return role.lower() == "admin"
# ==========================
# Excel Generation Functions
# ==========================

def _clean_str(v) -> str:
    if v is None:
        return ""
    return str(v).strip()

def normalize_row(r: dict, pdf_filename: str) -> dict:
    r = dict(r or {})
    if "s_no" in r and "S.No" not in r:
        r["S.No"] = r.pop("s_no")
    if "nutrient" in r and "nutrient_involved" not in r:
        r["nutrient_involved"] = r.pop("nutrient")
    if "pubmed" in r and "pubmed_id" not in r:
        r["pubmed_id"] = r.pop("pubmed")
    r["pdf_filename"] = pdf_filename
    for c in COLS:
        r.setdefault(c, None)
    return r

def row_is_valid_for_excel(r: dict, snp_only: bool = True) -> bool:
    if snp_only:
        return bool(_clean_str(r.get("rsid")))
    if _clean_str(r.get("rsid")):
        return True
    if _clean_str(r.get("traits")) and _clean_str(r.get("findings")):
        return True
    return False

def dedup_key(r: dict) -> tuple:
    return (
        _clean_str(r.get("rsid")).lower(),
        _clean_str(r.get("nutrient_involved")).lower(),
        _clean_str(r.get("pubmed_id")).lower(),
        _clean_str(r.get("reference")).lower(),
        _clean_str(r.get("gene")).lower(),
    )

def write_excel_per_pdf(rows, pdf_filename, *, snp_only: bool = True, dedup: bool = True):
    base = os.path.splitext(pdf_filename)[0]
    excel_path = os.path.join(EXCEL_DIR, f"{base}.xlsx")
    normalized = [normalize_row(r, pdf_filename) for r in (rows or [])]
    filtered = []
    seen = set()
    for r in normalized:
        if not row_is_valid_for_excel(r, snp_only=snp_only):
            continue
        if dedup:
            key = dedup_key(r)
            if key in seen:
                continue
            seen.add(key)
        filtered.append(r)
    print(f"[EXCEL] Rows after filter/dedup = {len(filtered)}", flush=True)
    data_cols = [c for c in COLS if c != "S.No"]
    df = pd.DataFrame(filtered, columns=data_cols)
    df.insert(0, "S.No", range(1, len(df) + 1))
    df = df[COLS]
    df.to_excel(excel_path, index=False)
    return excel_path, len(df)

def _rows_from_extraction(extraction: Extraction) -> list:
    if extraction.edited_data:
        try:
            rows = json.loads(extraction.edited_data)
            if rows:
                return rows
        except Exception:
            pass
    if extraction.extracted_data:
        try:
            rows = json.loads(extraction.extracted_data)
            if rows:
                return rows
        except Exception:
            pass
    return []

def analyze_pdf_background(extraction_id: int, pdf_path: str, pdf_filename: str):
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
        if not extraction:
            return
        rows = extract_rows_from_pdf(pdf_path)
        extraction.extracted_data = json.dumps(rows or [])
        session.commit()
        if not rows:
            extraction.status = ExtractionStatus.PENDING
            session.commit()
            return
        excel_path, excel_rows = write_excel_per_pdf(rows, pdf_filename, snp_only=False, dedup=True)
        extraction.excel_path = excel_path
        extraction.status = ExtractionStatus.PENDING
        session.commit()
    except Exception:
        traceback.print_exc()
        try:
            extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
            if extraction:
                extraction.status = ExtractionStatus.PENDING
                session.commit()
        except Exception:
            pass
    finally:
        session.close()

# ==========================
# AUTH ENDPOINTS
# ==========================

@app.post("/api/auth/register/researcher")
async def register_researcher(data: ResearcherRegister):
    if data.password != data.password_confirm:
        raise HTTPException(status_code=400, detail="Passwords do not match")
    
    session = SessionLocal()
    try:
        existing = session.query(User).filter(User.email == data.email).first()
        if existing:
            raise HTTPException(status_code=400, detail="Email already registered")
        
        otp = generate_otp()
        otp_expiry = datetime.utcnow() + timedelta(minutes=10)
        
        user = User(
            email=data.email,
            full_name=data.full_name,
            institution=data.institution,
            password_hash=hash_password(data.password),
            role=UserRole.RESEARCHER,
            is_active=0,
            is_verified=0,
            otp_code=otp,
            otp_expiry=otp_expiry
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        
        send_otp_email(data.email, otp, data.full_name)
        
        return {
            "status": "success",
            "message": "Registration initiated. Please verify your email with OTP.",
            "user_id": user.id,
            "otp_sent": True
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
        
        otp = generate_otp()
        otp_expiry = datetime.utcnow() + timedelta(minutes=10)
        
        user = User(
            email=data.email,
            full_name=data.full_name,
            license_number=data.license_number,
            password_hash=hash_password(data.password),
            role=UserRole.DOCTOR,
            is_active=0,
            is_verified=0,
            otp_code=otp,
            otp_expiry=otp_expiry
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        
        send_otp_email(data.email, otp, data.full_name)
        
        return {
            "status": "success",
            "message": "Registration initiated. Please verify your email with OTP.",
            "user_id": user.id,
            "otp_sent": True
        }
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=400, detail="Email already registered")
    finally:
        session.close()

@app.post("/api/auth/verify-otp")
async def verify_otp(request: Request):
    try:
        body = await request.json()
        user_id = body.get('user_id')
        otp = body.get('otp')
        
        if not user_id or not otp:
            raise HTTPException(status_code=400, detail="user_id and otp are required")
        
        session = SessionLocal()
        try:
            user = session.query(User).filter(User.id == user_id).first()
            if not user:
                raise HTTPException(status_code=404, detail="User not found")
            
            if user.is_verified == 1:
                raise HTTPException(status_code=400, detail="Email already verified")
            
            if user.otp_code != otp:
                raise HTTPException(status_code=400, detail="Invalid OTP")
            
            if user.otp_expiry < datetime.utcnow():
                raise HTTPException(status_code=400, detail="OTP has expired")
            
            user.is_verified = 1
            user.is_active = 1
            user.otp_code = None
            user.otp_expiry = None
            session.commit()
            
            token = create_access_token(user.id, user.role.value.lower())
            
            return {
                "status": "success",
                "message": "Email verified successfully!",
                "access_token": token,
                "token_type": "bearer",
                "user": {
                    "id": user.id,
                    "email": user.email,
                    "full_name": user.full_name,
                    "role": user.role.value.lower()
                }
            }
        finally:
            session.close()
    except Exception as e:
        print(f"Error in verify-otp: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/auth/resend-otp")
async def resend_otp(request: Request):
    try:
        body = await request.json()
        user_id = body.get('user_id')
        
        if not user_id:
            raise HTTPException(status_code=400, detail="user_id is required")
        
        session = SessionLocal()
        try:
            user = session.query(User).filter(User.id == user_id).first()
            if not user:
                raise HTTPException(status_code=404, detail="User not found")
            
            if user.is_verified == 1:
                raise HTTPException(status_code=400, detail="Email already verified")
            
            otp = generate_otp()
            otp_expiry = datetime.utcnow() + timedelta(minutes=10)
            
            user.otp_code = otp
            user.otp_expiry = otp_expiry
            session.commit()
            
            send_otp_email(user.email, otp, user.full_name)
            
            return {"status": "success", "message": "OTP resent successfully"}
        finally:
            session.close()
    except Exception as e:
        print(f"Error in resend-otp: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/auth/login")
async def login(data: UserLogin, request: Request):
    client_ip = request.client.host
    user_agent = request.headers.get("user-agent", "")
    
    if client_ip in failed_attempts and failed_attempts[client_ip] >= 5:
        raise HTTPException(status_code=403, detail="Too many failed attempts. Try again later.")
    
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.email == data.email).first()
        
        if not user or not verify_password(data.password, user.password_hash):
            failed_attempts[client_ip] = failed_attempts.get(client_ip, 0) + 1
            raise HTTPException(status_code=401, detail="Invalid credentials")
        
        if user.is_verified == 0:
            raise HTTPException(status_code=403, detail="Email not verified. Please verify your email first.")
        
        if user.is_active == 0:
            raise HTTPException(status_code=403, detail="Account pending admin approval. Please wait.")
        
        failed_attempts[client_ip] = 0
        
        if user.role == UserRole.ADMIN:
            if not is_admin_ip_allowed(client_ip):
                raise HTTPException(status_code=403, detail="Access denied from this location")
            if not is_admin_time_allowed():
                raise HTTPException(status_code=403, detail=f"Admin access only allowed between {ADMIN_ALLOWED_HOURS_START}:00 and {ADMIN_ALLOWED_HOURS_END}:00")
            key = f"{user.email}_{client_ip}"
            if key in admin_failed_attempts and admin_failed_attempts[key] >= 3:
                raise HTTPException(status_code=403, detail="Too many failed attempts. Try again later.")
            log_admin_action(user.id, "LOGIN", f"Successful login from {client_ip}", client_ip, user_agent)
            logger.info(f"Admin login: {user.email} from {client_ip}")
        
       # In the login endpoint, convert role to lowercase for frontend
        role_value = user.role.value.lower()  # This converts "RESEARCHER" to "researcher"
        token = create_access_token(user.id, role_value)

        return {
            "access_token": token,
            "token_type": "bearer",
            "user": {
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "role": role_value  # Sends lowercase to frontend
            }
        }
        
    finally:
        session.close()

# ==========================
# SETTINGS ENDPOINTS
# ==========================

@app.get("/api/researcher/profile")
async def get_researcher_profile(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_researcher(role):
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
async def update_researcher_profile(data: ResearcherSettingsUpdate, current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_researcher(role):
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
        return {"status": "updated"}
    finally:
        session.close()

@app.get("/api/doctor/profile")
async def get_doctor_profile(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_doctor(role):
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
async def update_doctor_profile(data: DoctorSettingsUpdate, current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_doctor(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        if data.full_name:
            user.full_name = data.full_name
        if data.specialization:
            user.institution = data.specialization
        session.commit()
        return {"status": "updated"}
    finally:
        session.close()

@app.post("/api/change_password")
async def change_password(data: ChangePassword, current_user=Depends(get_current_user)):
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
        return {"status": "password_changed"}
    finally:
        session.close()

# ==========================
# RESEARCHER ENDPOINTS
# ==========================

@app.post("/api/upload_pdf")
async def upload_pdf(file: UploadFile = File(...), current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_researcher(role):
        raise HTTPException(status_code=403, detail="Only researchers can upload PDFs")
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files allowed")
    file_content = await file.read()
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
        session.refresh(extraction)
        loop = asyncio.get_running_loop()
        loop.run_in_executor(executor, analyze_pdf_background, extraction.id, pdf_path, extraction.pdf_filename)
        return {
            "status": "ok",
            "extraction_id": extraction.id,
            "pdf": file.filename,
            "message": "Uploaded and analysis started"
        }
    finally:
        session.close()

@app.post("/api/upload_multiple_pdfs")
async def upload_multiple_pdfs(files: List[UploadFile] = File(...), current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_researcher(role):
        raise HTTPException(status_code=403, detail="Only researchers can upload PDFs")
    results = []
    session = SessionLocal()
    try:
        for file in files:
            if not file.filename.lower().endswith(".pdf"):
                results.append({"filename": file.filename, "status": "error", "message": "Only PDF files allowed"})
                continue
            file_content = await file.read()
            pdf_path = os.path.join(UPLOAD_DIR, file.filename)
            with open(pdf_path, "wb") as f:
                f.write(file_content)
            extraction = Extraction(researcher_id=user_id, pdf_filename=file.filename, status=ExtractionStatus.PENDING)
            session.add(extraction)
            session.flush()
            results.append({"filename": file.filename, "status": "queued", "extraction_id": extraction.id})
        session.commit()
        return {"status": "ok", "total_files": len(files), "results": results}
    finally:
        session.close()

@app.post("/api/analyze_pdf/{extraction_id}")
async def analyze_pdf(extraction_id: int, current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_researcher(role):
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
        loop = asyncio.get_running_loop()
        loop.run_in_executor(executor, analyze_pdf_background, extraction_id, pdf_path, extraction.pdf_filename)
        return {"status": "analyzing", "extraction_id": extraction_id, "message": "PDF analysis started"}
    finally:
        session.close()

@app.get("/api/researcher/my_uploads")
async def get_researcher_uploads(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_researcher(role):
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
async def get_approved_downloads(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_researcher(role):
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
async def download_excel(extraction_id: int, current_user=Depends(get_current_user)):
    user_id, role = current_user
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
        if not extraction:
            raise HTTPException(status_code=404, detail="Extraction not found")
        if is_researcher(role):
            if extraction.researcher_id != user_id:
                raise HTTPException(status_code=403, detail="Unauthorized")
            if extraction.status != ExtractionStatus.APPROVED:
                raise HTTPException(status_code=403, detail="File not approved yet. Please wait for doctor approval.")
        rows = _rows_from_extraction(extraction)
        if not rows:
            raise HTTPException(status_code=404, detail="No data available to export")
        excel_path, row_count = write_excel_per_pdf(rows, extraction.pdf_filename, snp_only=False, dedup=False)
        if not os.path.exists(excel_path):
            raise HTTPException(status_code=500, detail="Failed to generate Excel file")
        extraction.excel_path = excel_path
        session.commit()
        filename = os.path.basename(extraction.pdf_filename).replace(".pdf", ".xlsx")
        return FileResponse(excel_path, filename=filename, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    finally:
        session.close()

# ==========================
# DOCTOR ENDPOINTS
# ==========================

@app.get("/api/doctor/pending_reviews")
async def get_pending_reviews(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_doctor(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        pending = session.query(Extraction).filter(Extraction.status == ExtractionStatus.PENDING).order_by(Extraction.created_at.desc()).all()
        result = []
        for extraction in pending:
            data = _rows_from_extraction(extraction)
            researcher = session.query(User).filter(User.id == extraction.researcher_id).first()
            result.append({
                "extraction_id": extraction.id,
                "pdf_filename": extraction.pdf_filename,
                "researcher_name": researcher.full_name if researcher else "Unknown",
                "researcher_email": researcher.email if researcher else "Unknown",
                "created_at": extraction.created_at.isoformat(),
                "row_count": len(data),
                "preview": data[:5],
                "has_excel": bool(extraction.excel_path and os.path.exists(extraction.excel_path)),
            })
        return {"pending_reviews": result}
    finally:
        session.close()

@app.get("/api/doctor/completed_reviews")
async def get_completed_reviews(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_doctor(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        completed = session.query(Extraction).filter(Extraction.status.in_([ExtractionStatus.APPROVED, ExtractionStatus.REJECTED])).order_by(Extraction.reviewed_at.desc()).all()
        result = []
        for extraction in completed:
            researcher = session.query(User).filter(User.id == extraction.researcher_id).first()
            result.append({
                "extraction_id": extraction.id,
                "pdf_filename": extraction.pdf_filename,
                "researcher_name": researcher.full_name if researcher else "Unknown",
                "status": extraction.status.value,
                "reviewed_at": extraction.reviewed_at.isoformat() if extraction.reviewed_at else None,
                "feedback": extraction.doctor_feedback,
            })
        return {"completed_reviews": result}
    finally:
        session.close()

@app.get("/api/doctor/sheet/{extraction_id}", response_model=SheetDataResponse)
async def doctor_get_sheet(extraction_id: int, current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_doctor(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
        if not extraction:
            raise HTTPException(status_code=404, detail="Extraction not found")
        rows = _rows_from_extraction(extraction)
        return {
            "extraction_id": extraction.id,
            "pdf_filename": extraction.pdf_filename,
            "rows": rows,
            "last_saved_at": extraction.updated_at.isoformat() if extraction.updated_at else None,
        }
    finally:
        session.close()

@app.put("/api/doctor/sheet/{extraction_id}")
async def doctor_save_sheet(extraction_id: int, payload: SheetSaveRequest, current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_doctor(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
        if not extraction:
            raise HTTPException(status_code=404, detail="Extraction not found")
        extraction.edited_data = json.dumps([r.model_dump() for r in payload.rows], ensure_ascii=False)
        extraction.updated_at = datetime.utcnow()
        session.commit()
        print(f"[SAVE] Saved edited_data for extraction {extraction_id} with {len(payload.rows)} rows", flush=True)
        return {"status": "saved", "extraction_id": extraction_id, "saved_at": datetime.utcnow().isoformat()}
    finally:
        session.close()

@app.get("/api/doctor/download_excel/{extraction_id}")
async def doctor_download_excel(extraction_id: int, current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_doctor(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
        if not extraction:
            raise HTTPException(status_code=404, detail="Extraction not found")
        rows = _rows_from_extraction(extraction)
        if not rows:
            raise HTTPException(status_code=404, detail="No data available to export")
        excel_path, row_count = write_excel_per_pdf(rows, extraction.pdf_filename, snp_only=False, dedup=False)
        if not os.path.exists(excel_path):
            raise HTTPException(status_code=500, detail="Failed to generate Excel file")
        extraction.excel_path = excel_path
        session.commit()
        print(f"[DOWNLOAD] Doctor downloaded Excel with {row_count} rows from edited_data", flush=True)
        filename = os.path.basename(extraction.pdf_filename).replace(".pdf", ".xlsx")
        return FileResponse(excel_path, filename=filename, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    finally:
        session.close()

@app.post("/api/doctor/approve/{extraction_id}")
async def approve_extraction(extraction_id: int, payload: ReviewActionRequest, current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_doctor(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
        if not extraction:
            raise HTTPException(status_code=404, detail="Extraction not found")
        if payload and payload.comment:
            extraction.doctor_feedback = payload.comment
        rows = _rows_from_extraction(extraction)
        if rows:
            excel_path, row_count = write_excel_per_pdf(rows, extraction.pdf_filename, snp_only=False, dedup=False)
            extraction.excel_path = excel_path
            print(f"[APPROVE] Approved with {row_count} rows from edited_data", flush=True)
        extraction.status = ExtractionStatus.APPROVED
        extraction.reviewed_at = datetime.utcnow()
        extraction.reviewed_by = user_id
        session.commit()
        return {"status": "approved", "extraction_id": extraction_id}
    finally:
        session.close()

@app.post("/api/doctor/reject/{extraction_id}")
async def reject_extraction(extraction_id: int, payload: ReviewActionRequest, current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_doctor(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    if not payload or not payload.comment or not payload.comment.strip():
        raise HTTPException(status_code=400, detail="Rejection comment is required")
    session = SessionLocal()
    try:
        extraction = session.query(Extraction).filter(Extraction.id == extraction_id).first()
        if not extraction:
            raise HTTPException(status_code=404, detail="Extraction not found")
        extraction.status = ExtractionStatus.REJECTED
        extraction.reviewed_at = datetime.utcnow()
        extraction.reviewed_by = user_id
        extraction.doctor_feedback = payload.comment.strip()
        session.commit()
        return {"status": "rejected", "extraction_id": extraction_id}
    finally:
        session.close()

# ==========================
# ADMIN ENDPOINTS
# ==========================

@app.get("/api/admin/stats")
async def get_admin_stats(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_admin(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        total_researchers = session.query(User).filter(User.role == UserRole.RESEARCHER).count()
        total_doctors = session.query(User).filter(User.role == UserRole.DOCTOR).count()
        active_users = session.query(User).filter(User.role != UserRole.ADMIN, User.is_active == 1).count()
        inactive_users = session.query(User).filter(User.role != UserRole.ADMIN, User.is_active == 0).count()
        total_uploads = session.query(Extraction).count()
        pending_reviews = session.query(Extraction).filter(Extraction.status == ExtractionStatus.PENDING).count()
        approved_count = session.query(Extraction).filter(Extraction.status == ExtractionStatus.APPROVED).count()
        rejected_count = session.query(Extraction).filter(Extraction.status == ExtractionStatus.REJECTED).count()
        total_rows = 0
        extractions = session.query(Extraction).all()
        for ext in extractions:
            rows = _rows_from_extraction(ext)
            total_rows += len(rows)
        monthly_uploads = []
        current_month = datetime.utcnow().month
        current_year = datetime.utcnow().year
        for i in range(5, -1, -1):
            month_num = current_month - i
            year = current_year
            if month_num <= 0:
                month_num += 12
                year -= 1
            month_start = datetime(year, month_num, 1, 0, 0, 0)
            if month_num < 12:
                month_end = datetime(year, month_num + 1, 1, 0, 0, 0)
            else:
                month_end = datetime(year + 1, 1, 1, 0, 0, 0)
            count = session.query(Extraction).filter(Extraction.created_at >= month_start, Extraction.created_at < month_end).count()
            monthly_uploads.append({"month": month_start.strftime("%b"), "count": count})
        all_rows = []
        for ext in extractions:
            rows = _rows_from_extraction(ext)
            all_rows.extend(rows)
        unique_genes = set()
        for row in all_rows:
            if row.get('gene'):
                unique_genes.add(str(row.get('gene')).strip())
        gene_counts = {}
        for row in all_rows:
            gene = row.get('gene')
            if gene:
                gene_str = str(gene).strip()
                if gene_str:
                    gene_counts[gene_str] = gene_counts.get(gene_str, 0) + 1
        top_genes = sorted(gene_counts.items(), key=lambda x: x[1], reverse=True)[:10]
        top_genes_list = [{"gene": g, "count": c} for g, c in top_genes]
        return {
            "users": {
                "total_researchers": total_researchers,
                "total_doctors": total_doctors,
                "active_users": active_users,
                "inactive_users": inactive_users,
            },
            "extractions": {
                "total_uploads": total_uploads,
                "pending_reviews": pending_reviews,
                "approved": approved_count,
                "rejected": rejected_count,
                "total_rows": total_rows,
            },
            "genes": {
                "total_unique_genes": len(unique_genes),
                "top_genes": top_genes_list,
            },
            "monthly_uploads": monthly_uploads,
            "approval_rate": round((approved_count / (approved_count + rejected_count) * 100) if (approved_count + rejected_count) > 0 else 0, 1),
            "verified_papers": approved_count
        }
    except Exception as e:
        print(f"Error in admin stats: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        session.close()

@app.get("/api/admin/users")
async def get_all_users(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_admin(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        users = session.query(User).order_by(User.created_at.desc()).all()
        result = []
        for user in users:
            if user.role == UserRole.ADMIN:
                continue
            result.append({
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "role": user.role.value,
                "is_active": user.is_active == 1,
                "is_verified": user.is_verified == 1,
                "created_at": user.created_at.isoformat(),
                "institution": user.institution,
                "license_number": user.license_number,
            })
        return {"users": result}
    finally:
        session.close()

@app.get("/api/admin/extractions")
async def get_all_extractions(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_admin(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        extractions = session.query(Extraction).order_by(Extraction.created_at.desc()).all()
        result = []
        for extraction in extractions:
            researcher = session.query(User).filter(User.id == extraction.researcher_id).first()
            result.append({
                "id": extraction.id,
                "pdf_filename": extraction.pdf_filename,
                "researcher_name": researcher.full_name if researcher else "Unknown",
                "status": extraction.status.value,
                "created_at": extraction.created_at.isoformat(),
                "reviewed_at": extraction.reviewed_at.isoformat() if extraction.reviewed_at else None,
                "row_count": len(_rows_from_extraction(extraction)),
            })
        return {"extractions": result}
    finally:
        session.close()

@app.put("/api/admin/users/{user_id}/toggle-status")
async def toggle_user_status(user_id: int, current_user=Depends(get_current_user)):
    admin_id, role = current_user
    if not is_admin(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        if user.role == UserRole.ADMIN:
            raise HTTPException(status_code=403, detail="Cannot modify admin user")
        user.is_active = 0 if user.is_active == 1 else 1
        session.commit()
        return {"status": "success", "is_active": user.is_active == 1}
    finally:
        session.close()

@app.put("/api/admin/users/{user_id}/approve")
async def approve_user(user_id: int, current_user=Depends(get_current_user)):
    admin_id, role = current_user
    if not is_admin(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        if user.role == UserRole.ADMIN:
            raise HTTPException(status_code=403, detail="Cannot modify admin user")
        user.is_active = 1
        session.commit()
        return {"status": "success", "message": f"User {user.full_name} approved successfully"}
    finally:
        session.close()

@app.delete("/api/admin/users/{user_id}")
async def delete_user(user_id: int, current_user=Depends(get_current_user)):
    admin_id, role = current_user
    if not is_admin(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        if user.role == UserRole.ADMIN:
            raise HTTPException(status_code=403, detail="Cannot delete admin user")
        session.delete(user)
        session.commit()
        return {"status": "success", "message": "User deleted successfully"}
    finally:
        session.close()

# ==========================
# ADMIN EXPORT ENDPOINTS
# ==========================

@app.get("/api/admin/export/users")
async def export_users_csv(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_admin(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        users = session.query(User).filter(User.role != UserRole.ADMIN).order_by(User.created_at.desc()).all()
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(['ID', 'Full Name', 'Email', 'Role', 'Status', 'Verified', 'Institution/License', 'Joined Date'])
        for user in users:
            writer.writerow([
                user.id,
                user.full_name,
                user.email,
                user.role.value,
                'Active' if user.is_active == 1 else 'Pending Approval',
                'Yes' if user.is_verified == 1 else 'No',
                user.institution or user.license_number or '-',
                user.created_at.strftime('%Y-%m-%d %H:%M:%S') if user.created_at else ''
            ])
        output.seek(0)
        return StreamingResponse(
            iter([output.getvalue().encode('utf-8-sig')]),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename=users_export_{datetime.now().strftime('%Y%m%d')}.csv"}
        )
    finally:
        session.close()

@app.get("/api/admin/export/extractions")
async def export_extractions_excel(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_admin(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        extractions = session.query(Extraction).order_by(Extraction.created_at.desc()).all()
        data = []
        for extraction in extractions:
            researcher = session.query(User).filter(User.id == extraction.researcher_id).first()
            rows_data = _rows_from_extraction(extraction)
            data.append({
                'ID': extraction.id,
                'PDF Filename': extraction.pdf_filename,
                'Researcher': researcher.full_name if researcher else 'Unknown',
                'Researcher Email': researcher.email if researcher else 'Unknown',
                'Status': extraction.status.value,
                'Rows Extracted': len(rows_data),
                'Created Date': extraction.created_at.strftime('%Y-%m-%d %H:%M:%S') if extraction.created_at else '',
                'Reviewed Date': extraction.reviewed_at.strftime('%Y-%m-%d %H:%M:%S') if extraction.reviewed_at else '-',
                'Doctor Feedback': extraction.doctor_feedback or '-'
            })
        df = pd.DataFrame(data)
        excel_filename = f"extractions_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        excel_path = os.path.join(EXCEL_DIR, excel_filename)
        df.to_excel(excel_path, index=False)
        return FileResponse(excel_path, filename=excel_filename, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    finally:
        session.close()

@app.get("/api/admin/export/monthly-report")
async def export_monthly_report(current_user=Depends(get_current_user)):
    user_id, role = current_user
    if not is_admin(role):
        raise HTTPException(status_code=403, detail="Not authorized")
    session = SessionLocal()
    try:
        now = datetime.utcnow()
        start_of_month = datetime(now.year, now.month, 1, 0, 0, 0)
        new_users = session.query(User).filter(User.created_at >= start_of_month, User.role != UserRole.ADMIN).count()
        new_researchers = session.query(User).filter(User.role == UserRole.RESEARCHER, User.created_at >= start_of_month).count()
        new_doctors = session.query(User).filter(User.role == UserRole.DOCTOR, User.created_at >= start_of_month).count()
        new_uploads = session.query(Extraction).filter(Extraction.created_at >= start_of_month).count()
        approved_this_month = session.query(Extraction).filter(Extraction.status == ExtractionStatus.APPROVED, Extraction.reviewed_at >= start_of_month).count()
        rejected_this_month = session.query(Extraction).filter(Extraction.status == ExtractionStatus.REJECTED, Extraction.reviewed_at >= start_of_month).count()
        total_reviewed_this_month = approved_this_month + rejected_this_month
        approval_rate_this_month = round((approved_this_month / total_reviewed_this_month * 100) if total_reviewed_this_month > 0 else 0, 1)
        report_data = [
            ['Report Information', ''],
            ['Report Generated', now.strftime('%Y-%m-%d %H:%M:%S')],
            ['Report Period', f"{start_of_month.strftime('%Y-%m-%d')} to {now.strftime('%Y-%m-%d')}"],
            ['Month', start_of_month.strftime('%B %Y')],
            ['', ''],
            ['USER STATISTICS', ''],
            ['Total New Users (This Month)', new_users],
            ['New Researchers', new_researchers],
            ['New Doctors', new_doctors],
            ['', ''],
            ['Pending Approvals', session.query(User).filter(User.is_active == 0, User.role != UserRole.ADMIN).count()],
            ['', ''],
            ['EXTRACTION STATISTICS', ''],
            ['Total Uploads This Month', new_uploads],
            ['Approved This Month', approved_this_month],
            ['Rejected This Month', rejected_this_month],
            ['Monthly Approval Rate', f"{approval_rate_this_month}%"],
            ['', ''],
            ['SYSTEM SUMMARY', ''],
            ['Total Users Overall', session.query(User).filter(User.role != UserRole.ADMIN).count()],
            ['Total Researchers Overall', session.query(User).filter(User.role == UserRole.RESEARCHER).count()],
            ['Total Doctors Overall', session.query(User).filter(User.role == UserRole.DOCTOR).count()],
            ['Total Extractions Overall', session.query(Extraction).count()],
            ['Total Approved Overall', session.query(Extraction).filter(Extraction.status == ExtractionStatus.APPROVED).count()],
            ['Total Rejected Overall', session.query(Extraction).filter(Extraction.status == ExtractionStatus.REJECTED).count()],
            ['Overall Approval Rate', f"{round((session.query(Extraction).filter(Extraction.status == ExtractionStatus.APPROVED).count() / max(session.query(Extraction).filter(Extraction.status.in_([ExtractionStatus.APPROVED, ExtractionStatus.REJECTED])).count(), 1) * 100), 1)}%"],
            ['', ''],
            ['SYSTEM STATUS', ''],
            ['Status', 'Operational']
        ]
        df = pd.DataFrame(report_data)
        excel_filename = f"monthly_report_{now.strftime('%Y%m')}.xlsx"
        excel_path = os.path.join(EXCEL_DIR, excel_filename)
        df.to_excel(excel_path, index=False, header=False)
        return FileResponse(excel_path, filename=excel_filename, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    finally:
        session.close()

@app.get("/")
def root():
    return {"message": "Gene–Nutrient Evidence API v2 is running"}

@app.on_event("startup")
def startup_event():
    init_db()