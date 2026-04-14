import React, { useState } from 'react';
import '../styles/AuthPage.css';
import SignupSelection from '../components/Auth/SignupSelection';
import ResearcherSignup from '../components/Auth/ResearcherSignup';
import DoctorSignup from '../components/Auth/DoctorSignup';
import ResearcherLogin from '../components/Auth/ResearcherLogin';
import DoctorLogin from '../components/Auth/DoctorLogin';

type AuthStep = 'selection' | 'researcher-signup' | 'doctor-signup' | 'researcher-login' | 'doctor-login';

const AuthPage: React.FC = () => {
  const [currentStep, setCurrentStep] = useState<AuthStep>('selection');

  return (
    <div className="auth-page">
      <div className="auth-background"></div>
      
      <div className="auth-container">
        {currentStep === 'selection' && (
          <SignupSelection setCurrentStep={setCurrentStep} />
        )}
        
        {currentStep === 'researcher-signup' && (
          <ResearcherSignup setCurrentStep={setCurrentStep} />
        )}
        
        {currentStep === 'doctor-signup' && (
          <DoctorSignup setCurrentStep={setCurrentStep} />
        )}
        
        {currentStep === 'researcher-login' && (
          <ResearcherLogin setCurrentStep={setCurrentStep} />
        )}
        
        {currentStep === 'doctor-login' && (
          <DoctorLogin setCurrentStep={setCurrentStep} />
        )}
      </div>
    </div>
  );
};

export default AuthPage;