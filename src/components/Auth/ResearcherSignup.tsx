import React, { useState } from 'react';
import './Auth.css';
import { User, Mail, Building2, Lock, ArrowLeft } from 'lucide-react';

interface ResearcherSignupProps {
  setCurrentStep: (step: any) => void;
}

const ResearcherSignup: React.FC<ResearcherSignupProps> = ({ setCurrentStep }) => {
  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    institution: '',
    password: '',
    password_confirm: '',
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

    if (formData.password !== formData.password_confirm) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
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
        return;
      }

      localStorage.setItem('access_token', data.access_token);
      localStorage.setItem('user', JSON.stringify(data.user));
      
      window.location.href = '/dashboard';
    } catch (err: any) {
      setError(err.message || 'Network error. Please try again.');
    } finally {
      setLoading(false);
    }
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

      <h2 className="form-title">Researcher Registration</h2>

      <form onSubmit={handleSubmit} className="auth-form">
        <div className="form-group">
          <div className="input-icon">
            <User size={20} />
          </div>
          <input
            type="text"
            name="full_name"
            placeholder="Full Name"
            value={formData.full_name}
            onChange={handleChange}
            required
          />
        </div>

        <div className="form-group">
          <div className="input-icon">
            <Mail size={20} />
          </div>
          <input
            type="email"
            name="email"
            placeholder="Institutional Email"
            value={formData.email}
            onChange={handleChange}
            required
          />
        </div>

        <div className="form-group">
          <div className="input-icon">
            <Building2 size={20} />
          </div>
          <input
            type="text"
            name="institution"
            placeholder="Academic/Research Institute"
            value={formData.institution}
            onChange={handleChange}
            required
          />
        </div>

        <div className="form-group">
          <div className="input-icon">
            <Lock size={20} />
          </div>
          <input
            type="password"
            name="password"
            placeholder="Create Password"
            value={formData.password}
            onChange={handleChange}
            required
          />
        </div>

        <div className="form-group">
          <div className="input-icon">
            <Lock size={20} />
          </div>
          <input
            type="password"
            name="password_confirm"
            placeholder="Confirm Password"
            value={formData.password_confirm}
            onChange={handleChange}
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