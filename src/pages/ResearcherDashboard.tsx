import React, { useState } from 'react';
import '../styles/Dashboard.css';
import Sidebar from '../components/Sidebar/Sidebar';
import Dashboard from '../components/Dashboard/Dashboard';

interface User {
  id: number;
  email: string;
  full_name: string;
  role: 'researcher' | 'doctor';
}

interface ResearcherDashboardProps {
  user: User;
  onLogout: () => void;
}

const ResearcherDashboard: React.FC<ResearcherDashboardProps> = ({ user, onLogout }) => {
  const [activeTab, setActiveTab] = useState('upload');

  return (
    <div className="app-container">
      <Sidebar 
        activeTab={activeTab} 
        setActiveTab={setActiveTab}
        user={user}
        onLogout={onLogout}
      />
      <div className="main-content">
        <Dashboard activeTab={activeTab} user={user} />
      </div>
    </div>
  );
};

export default ResearcherDashboard;