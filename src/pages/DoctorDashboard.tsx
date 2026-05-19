import React, { useState } from 'react';
import DoctorDashboardContent from '../components/Doctor/DoctorDashboardContent';

interface User {
  id: number;
  email: string;
  full_name: string;
  role: 'researcher' | 'doctor' | 'admin';
}

interface DoctorDashboardProps {
  user: User;
  onLogout: () => void;
}

const DoctorDashboard: React.FC<DoctorDashboardProps> = ({ user, onLogout }) => {
  const [activeTab, setActiveTab] = useState('pending');

  return (
    <DoctorDashboardContent 
      activeTab={activeTab} 
      user={user} 
      onLogout={onLogout}
    />
  );
};

export default DoctorDashboard;