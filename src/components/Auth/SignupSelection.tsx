import React from 'react';
import './Auth.css';
import { Beaker, Stethoscope } from 'lucide-react';

interface SignupSelectionProps {
  setCurrentStep: (step: any) => void;
}

const SignupSelection: React.FC<SignupSelectionProps> = ({ setCurrentStep }) => {
  return (
    <div className="auth-form-container auth-selection-container">
      <div className="auth-header">
        <div className="logo">🧬</div>
        <h1>GeneObe Platform</h1>
      </div>

      <div className="auth-title">Select Your <strong>Registration Pathway</strong></div>

      <div className="signup-options">
        <div className="signup-card">
          <div className="card-icon">
            <Beaker size={100} />
          </div>
          <h3>Register as Researcher</h3>
          <p>For PhDs and academic investigators uploading research papers and gene-nutrient evidence studies</p>
          <button 
            className="btn-primary"
            onClick={() => setCurrentStep('researcher-signup')}
          >
            Researcher Signup
          </button>
        </div>

        <div className="signup-card">
          <div className="card-icon">
            <Stethoscope size={100} />
          </div>
          <h3>Register as Doctor</h3>
          <p>For medical practitioners validating and reviewing gene-nutrient clinical evidence</p>
          <button 
            className="btn-primary"
            onClick={() => setCurrentStep('doctor-signup')}
          >
            Doctor Signup
          </button>
        </div>
      </div>
    </div>
  );
};

export default SignupSelection;