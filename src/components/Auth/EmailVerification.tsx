import React, { useState } from 'react';

interface EmailVerificationProps {
  userId: number;
  email: string;
  onVerified: () => void;
  onResend: () => void;
}

const EmailVerification: React.FC<EmailVerificationProps> = ({ userId, email, onVerified, onResend }) => {
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handleVerify = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('http://localhost:8000/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, otp })
      });
      const data = await response.json();
      if (response.ok) {
        setMessage('Email verified! Awaiting admin approval.');
        setTimeout(onVerified, 2000);
      } else {
        setError(data.detail || 'Verification failed');
      }
    } catch (err) {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setLoading(true);
    try {
      const response = await fetch('http://localhost:8000/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId })
      });
      if (response.ok) {
        setMessage('OTP resent to your email');
        onResend();
      } else {
        setError('Failed to resend OTP');
      }
    } catch (err) {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-form-container">
      <div className="auth-header">
        <div className="logo">📧</div>
        <h1>Email Verification</h1>
      </div>

      <div className="verification-container" style={{ textAlign: 'center', marginBottom: '30px' }}>
        <p>We've sent a 6-digit OTP to</p>
        <p><strong>{email}</strong></p>
        <p className="form-subtitle">Please enter the OTP to verify your email</p>
        
        <input
          type="text"
          placeholder="Enter 6-digit OTP"
          value={otp}
          onChange={(e) => setOtp(e.target.value)}
          maxLength={6}
          style={{
            width: '100%',
            padding: '14px',
            fontSize: '18px',
            textAlign: 'center',
            letterSpacing: '4px',
            border: '2px solid #e2e8f0',
            borderRadius: '12px',
            marginBottom: '20px'
          }}
        />
        
        {error && <div className="error-message">{error}</div>}
        {message && <div className="success-message" style={{ background: '#d4edda', color: '#155724', padding: '10px', borderRadius: '8px', marginBottom: '16px' }}>{message}</div>}
        
        <button 
          onClick={handleVerify} 
          disabled={loading || otp.length !== 6}
          className="btn-primary btn-register"
          style={{ marginBottom: '12px' }}
        >
          {loading ? 'Verifying...' : 'Verify Email'}
        </button>
        
        <button 
          onClick={handleResend} 
          disabled={loading}
          className="btn-secondary"
          style={{
            width: '100%',
            padding: '12px',
            background: 'transparent',
            border: '1px solid #667eea',
            color: '#667eea',
            borderRadius: '12px',
            cursor: 'pointer',
            fontWeight: '600'
          }}
        >
          Resend OTP
        </button>
      </div>

      <div className="auth-footer">
        <a onClick={() => window.location.reload()}>Back to Login</a>
      </div>
    </div>
  );
};

export default EmailVerification;