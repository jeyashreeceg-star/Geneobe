import React, { useState } from 'react';
import './Auth.css';
import { User, Mail, Building2, Lock, ArrowLeft } from 'lucide-react';

interface ResearcherSignupProps {
  setCurrentStep: (step: any) => void;
  onRegistrationSuccess?: (userId: number, email: string, name: string, role: string) => void;
}

const ResearcherSignup: React.FC<ResearcherSignupProps> = ({ setCurrentStep, onRegistrationSuccess }) => {
  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    institution: '',
    password: '',
    password_confirm: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showOtp, setShowOtp] = useState(false);
  const [userId, setUserId] = useState<number | null>(null);
  const [otp, setOtp] = useState('');
  const [otpMessage, setOtpMessage] = useState('');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    if (formData.password !== formData.password_confirm) {
      setError('Passwords do not match');
      setLoading(false);
      return;
    }

    try {
      const response = await fetch('http://localhost:8000/api/auth/register/researcher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok) {
        const errorMsg = typeof data.detail === 'string' 
          ? data.detail 
          : (data.detail && data.detail[0]?.msg) || 'Registration failed';
        setError(errorMsg);
        setLoading(false);
        return;
      }

      // Registration successful, now show OTP verification
      setUserId(data.user_id);
      setShowOtp(true);
      setOtpMessage(`OTP sent to ${formData.email}. Please check your email or console for OTP.`);
      setLoading(false);
      
    } catch (err: any) {
      setError(err.message || 'Network error. Please try again.');
      setLoading(false);
    }
  };
const handleVerifyOtp = async () => {
  if (!otp || otp.length !== 6) {
    setError('Please enter 6-digit OTP');
    return;
  }

  setLoading(true);
  setError('');
  
  try {
    const response = await fetch('http://localhost:8000/api/auth/verify-otp', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ 
        user_id: userId, 
        otp: otp 
      })
    });

    const data = await response.json();

    if (!response.ok) {
      setError(data.detail || 'OTP verification failed');
      setLoading(false);
      return;
    }

    // Store token and redirect on success
    if (data.access_token) {
      localStorage.setItem('access_token', data.access_token);
      localStorage.setItem('user', JSON.stringify(data.user));
      window.location.href = '/dashboard';
    } else {
      setOtpMessage('Email verified successfully! You can now login.');
      setTimeout(() => {
        if (onRegistrationSuccess) {
          onRegistrationSuccess(userId!, formData.email, formData.full_name, 'researcher');
        }
      }, 2000);
    }
  } catch (err) {
    console.error('Verification error:', err);
    setError('Network error. Please try again.');
  } finally {
    setLoading(false);
  }
};

const handleResendOtp = async () => {
  if (!userId) {
    setError('Invalid session. Please register again.');
    return;
  }
  
  setLoading(true);
  setError('');
  
  try {
    const response = await fetch('http://localhost:8000/api/auth/resend-otp', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ user_id: userId })
    });

    const data = await response.json();

    if (response.ok) {
      setOtpMessage('OTP resent successfully! Check your email or console.');
      setTimeout(() => setOtpMessage(''), 3000);
    } else {
      setError(data.detail || 'Failed to resend OTP');
    }
  } catch (err) {
    console.error('Resend error:', err);
    setError('Network error. Please try again.');
  } finally {
    setLoading(false);
  }
};

  // Styles
  const inputWrapperStyle: React.CSSProperties = {
    position: 'relative',
    marginBottom: '20px',
    width: '100%',
  };

  const iconStyle: React.CSSProperties = {
    position: 'absolute',
    left: '14px',
    top: '50%',
    transform: 'translateY(-50%)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#94a3b8',
    zIndex: 2,
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '14px 16px 14px 48px',
    border: '2px solid #e2e8f0',
    borderRadius: '12px',
    fontSize: '16px',
    color: '#1e293b',
    background: '#ffffff',
    transition: 'all 0.2s ease',
    outline: 'none',
  };

  if (showOtp) {
    return (
      <div className="auth-form-container">
        <button className="btn-back" onClick={() => setShowOtp(false)}>
          <ArrowLeft size={20} /> Back
        </button>

        <div className="auth-header">
          <div className="logo">📧</div>
          <h1>Email Verification</h1>
        </div>

        <h2 className="form-title">Verify Your Email</h2>
        
        <div style={{ textAlign: 'center', marginBottom: '30px' }}>
          <p>We've sent a 6-digit OTP to</p>
          <p><strong>{formData.email}</strong></p>
          {otpMessage && <p style={{ color: '#22c55e', fontSize: '14px' }}>{otpMessage}</p>}
        </div>

        <div style={inputWrapperStyle}>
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
        </div>

        {error && <div className="error-message">{error}</div>}

        <button 
          onClick={handleVerifyOtp}
          className="btn-primary btn-register"
          disabled={loading || otp.length !== 6}
          style={{ marginBottom: '12px' }}
        >
          {loading ? 'Verifying...' : 'Verify Email'}
        </button>

        <div className="auth-footer">
          <a onClick={handleResendOtp} style={{ cursor: 'pointer' }}>
            Resend OTP
          </a>
          {' '} | {' '}
          <a onClick={() => setShowOtp(false)} style={{ cursor: 'pointer' }}>
            Back to Registration
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-form-container">
      <button 
        className="btn-back"
        onClick={() => setCurrentStep('selection')}
      >
        <ArrowLeft size={20} /> Back
      </button>

      <div className="auth-header">
        <div className="logo">🧬</div>
        <h1>GeneObe Platform</h1>
      </div>

      <h2 className="form-title">Researcher Registration</h2>

      <form onSubmit={handleSubmit} className="auth-form">
        <div style={inputWrapperStyle}>
          <div style={iconStyle}>
            <User size={20} />
          </div>
          <input
            type="text"
            name="full_name"
            placeholder="Full Name"
            value={formData.full_name}
            onChange={handleChange}
            style={inputStyle}
            required
          />
        </div>

        <div style={inputWrapperStyle}>
          <div style={iconStyle}>
            <Mail size={20} />
          </div>
          <input
            type="email"
            name="email"
            placeholder="Email Address"
            value={formData.email}
            onChange={handleChange}
            style={inputStyle}
            required
          />
        </div>

        <div style={inputWrapperStyle}>
          <div style={iconStyle}>
            <Building2 size={20} />
          </div>
          <input
            type="text"
            name="institution"
            placeholder="Academic/Research Institute"
            value={formData.institution}
            onChange={handleChange}
            style={inputStyle}
            required
          />
        </div>

        <div style={inputWrapperStyle}>
          <div style={iconStyle}>
            <Lock size={20} />
          </div>
          <input
            type="password"
            name="password"
            placeholder="Create Password"
            value={formData.password}
            onChange={handleChange}
            style={inputStyle}
            required
          />
        </div>

        <div style={inputWrapperStyle}>
          <div style={iconStyle}>
            <Lock size={20} />
          </div>
          <input
            type="password"
            name="password_confirm"
            placeholder="Confirm Password"
            value={formData.password_confirm}
            onChange={handleChange}
            style={inputStyle}
            required
          />
        </div>

        {error && <div className="error-message">{String(error)}</div>}

        <button 
          type="submit" 
          className="btn-primary btn-register"
          disabled={loading}
        >
          {loading ? 'Registering...' : 'Register as Researcher'}
        </button>
      </form>

      <div className="auth-footer">
        Already have an account? 
        <a onClick={() => setCurrentStep('researcher-login')}> Login here</a>
      </div>
    </div>
  );
};

export default ResearcherSignup;