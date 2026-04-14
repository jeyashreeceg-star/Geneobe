import React, { useState } from 'react';
import '../styles/DoctorDashboard.css';
import DoctorSidebar from '../components/Sidebar/DoctorSidebar';
import DoctorDashboardContent from '../components/Doctor/DoctorDashboardContent';

interface User {
  id: number;
  email: string;
  full_name: string;
  role: 'researcher' | 'doctor';
}

interface DoctorDashboardProps {
  user: User;
  onLogout: () => void;
}

const DoctorDashboard: React.FC<DoctorDashboardProps> = ({ user, onLogout }) => {
  const [activeTab, setActiveTab] = useState('pending');

  return (
    <div className="app-container">
      <DoctorSidebar 
        activeTab={activeTab} 
        setActiveTab={setActiveTab}
        user={user}
        onLogout={onLogout}
      />
      <div className="main-content">
        <DoctorDashboardContent activeTab={activeTab} user={user} />
      </div>
    </div>
  );
};

export default DoctorDashboard;