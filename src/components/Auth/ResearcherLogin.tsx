import React, { useState } from 'react';
import './Auth.css';
import { Mail, Lock, ArrowLeft } from 'lucide-react';

interface ResearcherLoginProps {
  setCurrentStep: (step: any) => void;
}

const ResearcherLogin: React.FC<ResearcherLoginProps> = ({ setCurrentStep }) => {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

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

    try {
      const response = await fetch('http://localhost:8000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.detail || 'Login failed');
        return;
      }

      if (data.user.role !== 'researcher') {
        setError('This account is not a researcher account');
        return;
      }

      localStorage.setItem('access_token', data.access_token);
      localStorage.setItem('user', JSON.stringify(data.user));
      
      window.location.href = '/dashboard';
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Inline styles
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

      <h2 className="form-title">Researcher Login</h2>

      <form onSubmit={handleSubmit} className="auth-form">
        <div style={inputWrapperStyle}>
          <div style={iconStyle}>
            <Mail size={20} />
          </div>
          <input
            type="email"
            name="email"
            placeholder="Institutional Email"
            value={formData.email}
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
            placeholder="Password"
            value={formData.password}
            onChange={handleChange}
            style={inputStyle}
            required
          />
        </div>

        {error && <div className="error-message">{error}</div>}

        <button 
          type="submit" 
          className="btn-primary btn-register"
          disabled={loading}
        >
          {loading ? 'Signing In...' : 'Sign In'}
        </button>
      </form>

      <div className="auth-footer">
        <a href="#forgot">Forgot Password?</a>
      </div>
    </div>
  );
};

export default ResearcherLogin;