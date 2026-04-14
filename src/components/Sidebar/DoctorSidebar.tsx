import React from 'react';
import './Sidebar.css';
import { FileCheck, CheckCircle, Settings, LogOut, User } from 'lucide-react';

interface DoctorUser {
  id: number;
  email: string;
  full_name: string;
  role: 'researcher' | 'doctor';
}

interface DoctorSidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  user: DoctorUser;
  onLogout: () => void;
}

const DoctorSidebar: React.FC<DoctorSidebarProps> = ({
  activeTab,
  setActiveTab,
  user,
  onLogout,
}) => {
  return (
    <div className="sidebar">
      <div className="sidebar-header">
        <div className="logo">
          <div className="logo-icon">🧬</div>
          <span className="logo-text">GeneObe</span>
        </div>
      </div>

      <nav className="sidebar-nav">
        <button
          className={`nav-item ${activeTab === 'pending' ? 'active' : ''}`}
          onClick={() => setActiveTab('pending')}
        >
          <FileCheck size={20} />
          <span>Pending Reviews</span>
        </button>
        <button
          className={`nav-item ${activeTab === 'completed' ? 'active' : ''}`}
          onClick={() => setActiveTab('completed')}
        >
          <CheckCircle size={20} />
          <span>Completed</span>
        </button>
        <button
          className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <Settings size={20} />
          <span>Settings</span>
        </button>
      </nav>

      <div className="sidebar-footer">
        <div className="user-info">
          <div className="user-avatar">
            <User size={24} />
          </div>
          <div className="user-details">
            <div className="user-name">{user.full_name}</div>
            <div className="user-email">{user.email}</div>
          </div>
        </div>
        <button className="btn-logout" onClick={onLogout}>
          <LogOut size={18} />
          Logout
        </button>
      </div>
    </div>
  );
};

export default DoctorSidebar;