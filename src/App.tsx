import React, { useState, useEffect } from 'react';
import './App.css';
import AuthPage from './pages/AuthPage';
import ResearcherDashboard from './pages/ResearcherDashboard';
import DoctorDashboard from './pages/DoctorDashboard';
import AdminDashboard from './pages/AdminDashboard';
import AdminLogin from './pages/AdminLogin';
import DoctorSheetEditor from './components/Doctor/DoctorSheetEditor';

interface User {
  id: number;
  email: string;
  full_name: string;
  role: 'researcher' | 'doctor' | 'admin';
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdminRoute, setIsAdminRoute] = useState(false);

  useEffect(() => {
    const path = window.location.pathname;
    
    // Check if on admin route
    if (path === '/admin' || path === '/admin-login') {
      setIsAdminRoute(true);
      setLoading(false);
      return;
    }
    
    if (path.startsWith('/doctor/sheet/')) {
      setLoading(false);
      return;
    }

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

  const handleAdminLogin = () => {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      const userData = JSON.parse(userStr);
      if (userData.role === 'admin') {
        setUser(userData);
        window.location.href = '/admin-dashboard';
      }
    }
  };

  const path = window.location.pathname;
  
  // Admin routes
  if (path === '/admin' || path === '/admin-login') {
    return <AdminLogin onLogin={handleAdminLogin} />;
  }
  
  if (path === '/admin-dashboard' && user?.role === 'admin') {
    return <AdminDashboard user={user} onLogout={handleLogout} />;
  }

  // Doctor sheet editor route
  if (path.startsWith('/doctor/sheet/')) {
    return <DoctorSheetEditor />;
  }

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p>Loading...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  // Regular user dashboards
  if (user.role === 'researcher') {
    return <ResearcherDashboard user={user} onLogout={handleLogout} />;
  }

  if (user.role === 'doctor') {
    return <DoctorDashboard user={user} onLogout={handleLogout} />;
  }

  return <AuthPage />;
}

export default App;