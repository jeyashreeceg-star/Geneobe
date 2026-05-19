import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
import os
import random
import string

def generate_otp():
    """Generate 6-digit OTP"""
    return ''.join(random.choices(string.digits, k=6))

def send_otp_email(to_email: str, otp: str, name: str):
    """Send OTP to user's email"""
    try:
        smtp_server = os.getenv("EMAIL_HOST", "smtp.gmail.com")
        smtp_port = int(os.getenv("EMAIL_PORT", 587))
        smtp_user = os.getenv("EMAIL_USER")
        smtp_password = os.getenv("EMAIL_PASSWORD")
        
        if not smtp_user or not smtp_password:
            print("Email credentials not configured. Skipping email send.")
            return False
        
        subject = "GeneObe - Email Verification OTP"
        body = f"""
        Dear {name},
        
        Thank you for registering with GeneObe - Gene-Nutrient Evidence Platform.
        
        Your One-Time Password (OTP) for email verification is: {otp}
        
        This OTP is valid for 10 minutes.
        
        Please enter this OTP to complete your registration.
        
        If you did not request this, please ignore this email.
        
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
        return False