import React, { useState, useEffect } from 'react';
import './App.css';
import AuthPage from './pages/AuthPage';
import ResearcherDashboard from './pages/ResearcherDashboard';
import DoctorDashboard from './pages/DoctorDashboard';

interface User {
  id: number;
  email: string;
  full_name: string;
  role: 'researcher' | 'doctor';
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check if user is already logged in
    const token = localStorage.getItem('access_token');
    const userStr = localStorage.getItem('user');
    
    if (token && userStr) {
      try {
        const userData = JSON.parse(userStr);
        setUser(userData);
      } catch (err) {
        console.error('Error parsing user data:', err);
        localStorage.removeItem('access_token');
        localStorage.removeItem('user');
      }
    }
    setLoading(false);
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('user');
    setUser(null);
    window.location.href = '/';
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <div>Loading...</div>
      </div>
    );
  }

  // Not logged in - show auth page
  if (!user) {
    return <AuthPage />;
  }

  // Logged in as researcher
  if (user.role === 'researcher') {
    return <ResearcherDashboard user={user} onLogout={handleLogout} />;
  }

  // Logged in as doctor
  if (user.role === 'doctor') {
    return <DoctorDashboard user={user} onLogout={handleLogout} />;
  }

  return <AuthPage />;
}

export default App;