import React, { useState, useEffect } from 'react';
import './Settings.css';
import { User, Lock, Mail, Building2, FileText } from 'lucide-react';

interface User {
  id: number;
  email: string;
  full_name: string;
  institution?: string;
  license_number?: string;
  role: 'researcher' | 'doctor';
}

interface SettingsProps {
  user?: User;
}

const Settings: React.FC<SettingsProps> = ({ user }) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'password'>('profile');
  const [profileData, setProfileData] = useState({
    full_name: user?.full_name || '',
    institution: user?.institution || '',
  });
  const [passwordData, setPasswordData] = useState({
    old_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const showMessage = (text: string, type: 'success' | 'error') => {
    setMessage(text);
    setTimeout(() => setMessage(''), 5000);
  };

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const token = localStorage.getItem('access_token');
      const endpoint =
        user?.role === 'researcher'
          ? 'http://localhost:8000/api/researcher/profile'
          : 'http://localhost:8000/api/doctor/profile';

      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(profileData),
      });

      if (response.ok) {
        showMessage('✅ Profile updated successfully!', 'success');
      } else {
        const error = await response.json();
        showMessage(`❌ ${error.detail || 'Update failed'}`, 'error');
      }
    } catch (error) {
      showMessage(`❌ Error: ${error}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();

    if (passwordData.new_password !== passwordData.confirm_password) {
      showMessage('❌ Passwords do not match', 'error');
      return;
    }

    if (passwordData.new_password.length < 8) {
      showMessage('❌ Password must be at least 8 characters', 'error');
      return;
    }

    setLoading(true);

    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch('http://localhost:8000/api/change_password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(passwordData),
      });

      if (response.ok) {
        showMessage('✅ Password changed successfully!', 'success');
        setPasswordData({
          old_password: '',
          new_password: '',
          confirm_password: '',
        });
      } else {
        const error = await response.json();
        showMessage(`❌ ${error.detail || 'Password change failed'}`, 'error');
      }
    } catch (error) {
      showMessage(`❌ Error: ${error}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="settings-container">
      <div className="settings-header">
        <h1>⚙️ Settings</h1>
        <p>Manage your account and preferences</p>
      </div>

      {message && (
        <div
          className={`settings-message ${
            message.includes('✅') ? 'success' : 'error'
          }`}
        >
          {message}
        </div>
      )}

      <div className="settings-tabs">
        <button
          className={`tab ${activeTab === 'profile' ? 'active' : ''}`}
          onClick={() => setActiveTab('profile')}
        >
          <User size={20} />
          Profile
        </button>
        <button
          className={`tab ${activeTab === 'password' ? 'active' : ''}`}
          onClick={() => setActiveTab('password')}
        >
          <Lock size={20} />
          Password
        </button>
      </div>

      <div className="settings-content">
        {activeTab === 'profile' && (
          <div className="settings-section">
            <h2>Profile Information</h2>

            <div className="profile-info-display">
              <div className="info-item">
                <Mail size={20} />
                <div>
                  <label>Email</label>
                  <p>{user?.email}</p>
                </div>
              </div>
              <div className="info-item">
                <FileText size={20} />
                <div>
                  <label>Role</label>
                  <p className="role-badge">
                    {user?.role === 'researcher' ? '👨‍🔬 Researcher' : '👨‍⚕️ Doctor'}
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleProfileUpdate} className="settings-form">
              <div className="form-group">
                <label htmlFor="full_name">Full Name</label>
                <input
                  type="text"
                  id="full_name"
                  value={profileData.full_name}
                  onChange={(e) =>
                    setProfileData({ ...profileData, full_name: e.target.value })
                  }
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="institution">
                  {user?.role === 'researcher' ? 'Institution' : 'Hospital/Clinic'}
                </label>
                <input
                  type="text"
                  id="institution"
                  value={profileData.institution}
                  onChange={(e) =>
                    setProfileData({
                      ...profileData,
                      institution: e.target.value,
                    })
                  }
                  placeholder={
                    user?.role === 'researcher'
                      ? 'e.g., MIT, Stanford'
                      : 'e.g., General Hospital'
                  }
                />
              </div>

              <button type="submit" className="btn-submit" disabled={loading}>
                {loading ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        )}

        {activeTab === 'password' && (
          <div className="settings-section">
            <h2>Change Password</h2>
            <p className="section-description">
              Keep your account secure by using a strong password
            </p>

            <form onSubmit={handlePasswordChange} className="settings-form">
              <div className="form-group">
                <label htmlFor="old_password">Current Password</label>
                <input
                  type="password"
                  id="old_password"
                  value={passwordData.old_password}
                  onChange={(e) =>
                    setPasswordData({
                      ...passwordData,
                      old_password: e.target.value,
                    })
                  }
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="new_password">New Password</label>
                <input
                  type="password"
                  id="new_password"
                  value={passwordData.new_password}
                  onChange={(e) =>
                    setPasswordData({
                      ...passwordData,
                      new_password: e.target.value,
                    })
                  }
                  required
                  minLength={8}
                />
                <small>At least 8 characters</small>
              </div>

              <div className="form-group">
                <label htmlFor="confirm_password">Confirm Password</label>
                <input
                  type="password"
                  id="confirm_password"
                  value={passwordData.confirm_password}
                  onChange={(e) =>
                    setPasswordData({
                      ...passwordData,
                      confirm_password: e.target.value,
                    })
                  }
                  required
                />
              </div>

              <button type="submit" className="btn-submit" disabled={loading}>
                {loading ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

export default Settings;