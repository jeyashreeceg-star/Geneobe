import React, { useState } from 'react';
import '../styles/AuthPage.css';
import SignupSelection from '../components/Auth/SignupSelection';
import ResearcherSignup from '../components/Auth/ResearcherSignup';
import DoctorSignup from '../components/Auth/DoctorSignup';
import ResearcherLogin from '../components/Auth/ResearcherLogin';
import DoctorLogin from '../components/Auth/DoctorLogin';
import EmailVerification from '../components/Auth/EmailVerification';

type AuthStep = 'selection' | 'researcher-signup' | 'doctor-signup' | 'researcher-login' | 'doctor-login' | 'email-verification';

interface PendingUser {
  id: number;
  email: string;
  name: string;
  role: string;
}

const AuthPage: React.FC = () => {
  const [currentStep, setCurrentStep] = useState<AuthStep>('selection');
  const [pendingUser, setPendingUser] = useState<PendingUser | null>(null);

  const handleRegistrationSuccess = (userId: number, email: string, name: string, role: string) => {
    setPendingUser({ id: userId, email, name, role });
    setCurrentStep('email-verification');
  };

  const handleVerificationComplete = () => {
    // After email verification, show success message and redirect to login
    alert('Registration successful! Please wait for admin approval. You will be notified once approved.');
    setCurrentStep('selection');
    setPendingUser(null);
  };

  const handleResendOTP = () => {
    console.log('OTP resent to', pendingUser?.email);
  };

  return (
    <div className="auth-page">
      <div className="auth-background"></div>
      
      <div className="auth-container">
        {currentStep === 'selection' && (
          <SignupSelection setCurrentStep={setCurrentStep} />
        )}
        
        {currentStep === 'researcher-signup' && (
          <ResearcherSignup 
            setCurrentStep={setCurrentStep} 
            onRegistrationSuccess={handleRegistrationSuccess}
          />
        )}
        
        {currentStep === 'doctor-signup' && (
          <DoctorSignup 
            setCurrentStep={setCurrentStep} 
            onRegistrationSuccess={handleRegistrationSuccess}
          />
        )}
        
        {currentStep === 'researcher-login' && (
          <ResearcherLogin setCurrentStep={setCurrentStep} />
        )}
        
        {currentStep === 'doctor-login' && (
          <DoctorLogin setCurrentStep={setCurrentStep} />
        )}

        {currentStep === 'email-verification' && pendingUser && (
          <EmailVerification
            userId={pendingUser.id}
            email={pendingUser.email}
            onVerified={handleVerificationComplete}
            onResend={handleResendOTP}
          />
        )}
      </div>
    </div>
  );
};

export default AuthPage;