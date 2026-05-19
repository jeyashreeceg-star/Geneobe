import React, { useState, useEffect } from 'react';
import '../styles/AdminDashboard.css';
import { 
  Users, UserCheck, FileText, Clock, CheckCircle, XCircle, 
  TrendingUp, Settings, LogOut, 
  Trash2, ToggleLeft, ToggleRight, 
  RefreshCw, BarChart3, Calendar,
  Award, Activity, Database, Key, Download, FileSpreadsheet, FileBarChart
} from 'lucide-react';

interface User {
  id: number;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: string;
  institution?: string;
  license_number?: string;
}

interface Stats {
  users: {
    total_researchers: number;
    total_doctors: number;
    active_users: number;
    inactive_users: number;
  };
  extractions: {
    total_uploads: number;
    pending_reviews: number;
    approved: number;
    rejected: number;
    total_rows: number;
  };
  genes: {
    total_unique_genes: number;
    top_genes: { gene: string; count: number }[];
  };
  monthly_uploads: { month: string; count: number }[];
  approval_rate: number;
  verified_papers: number;
}

interface Extraction {
  id: number;
  pdf_filename: string;
  researcher_name: string;
  status: string;
  created_at: string;
  reviewed_at: string | null;
  row_count: number;
}

const API_BASE = 'http://localhost:8000';

const AdminDashboard: React.FC<{ user: any; onLogout: () => void }> = ({ user, onLogout }) => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [extractions, setExtractions] = useState<Extraction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [debugInfo, setDebugInfo] = useState<string>('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
  }, [activeTab]);

  // Export functions
  const exportUsers = async () => {
    setExporting('users');
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(`${API_BASE}/api/admin/export/users`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const contentDisposition = response.headers.get('Content-Disposition');
        let filename = 'users_export.csv';
        if (contentDisposition) {
          const match = contentDisposition.match(/filename=(.+)/);
          if (match) filename = match[1];
        }
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        alert('Users exported successfully!');
      } else {
        alert('Failed to export users');
      }
    } catch (err) {
      console.error('Export error:', err);
      alert('Export failed');
    } finally {
      setExporting(null);
    }
  };

  const exportExtractions = async () => {
    setExporting('extractions');
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(`${API_BASE}/api/admin/export/extractions`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const contentDisposition = response.headers.get('Content-Disposition');
        let filename = 'extractions_export.xlsx';
        if (contentDisposition) {
          const match = contentDisposition.match(/filename=(.+)/);
          if (match) filename = match[1];
        }
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        alert('Extractions exported successfully!');
      } else {
        alert('Failed to export extractions');
      }
    } catch (err) {
      console.error('Export error:', err);
      alert('Export failed');
    } finally {
      setExporting(null);
    }
  };

  const exportMonthlyReport = async () => {
    setExporting('report');
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(`${API_BASE}/api/admin/export/monthly-report`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const contentDisposition = response.headers.get('Content-Disposition');
        let filename = 'monthly_report.xlsx';
        if (contentDisposition) {
          const match = contentDisposition.match(/filename=(.+)/);
          if (match) filename = match[1];
        }
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        alert('Monthly report generated successfully!');
      } else {
        alert('Failed to generate monthly report');
      }
    } catch (err) {
      console.error('Export error:', err);
      alert('Export failed');
    } finally {
      setExporting(null);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    setDebugInfo('');
    const token = localStorage.getItem('access_token');
    
    console.log('[Admin] Fetching data for tab:', activeTab);
    console.log('[Admin] Token exists:', !!token);
    
    try {
      if (activeTab === 'dashboard') {
        const response = await fetch(`${API_BASE}/api/admin/stats`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        console.log('[Admin] Stats response status:', response.status);
        if (response.ok) {
          const data = await response.json();
          console.log('[Admin] Stats data:', data);
          setStats(data);
        } else {
          const errorText = await response.text();
          console.error('[Admin] Stats error:', errorText);
          setError(`Failed to fetch stats: ${response.status}`);
        }
      }
      
      if (activeTab === 'users') {
        console.log('[Admin] Fetching users...');
        const response = await fetch(`${API_BASE}/api/admin/users`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        console.log('[Admin] Users response status:', response.status);
        
        if (response.ok) {
          const data = await response.json();
          console.log('[Admin] Users data received:', data);
          console.log('[Admin] Users count:', data.users?.length);
          
          const filteredUsers = (data.users || []).filter((u: User) => u.role !== 'admin');
          console.log('[Admin] Filtered users (non-admin):', filteredUsers.length);
          setUsers(filteredUsers);
          setDebugInfo(`Found ${filteredUsers.length} users`);
        } else {
          const errorText = await response.text();
          console.error('[Admin] Users error:', errorText);
          setError(`Failed to fetch users: ${response.status}`);
          setDebugInfo(`Error: ${response.status}`);
        }
      }
      
      if (activeTab === 'extractions') {
        console.log('[Admin] Fetching extractions...');
        const response = await fetch(`${API_BASE}/api/admin/extractions`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        console.log('[Admin] Extractions response status:', response.status);
        
        if (response.ok) {
          const data = await response.json();
          console.log('[Admin] Extractions data:', data);
          console.log('[Admin] Extractions count:', data.extractions?.length);
          setExtractions(data.extractions || []);
          setDebugInfo(`Found ${data.extractions?.length || 0} extractions`);
        } else {
          const errorText = await response.text();
          console.error('[Admin] Extractions error:', errorText);
          setError(`Failed to fetch extractions: ${response.status}`);
          setDebugInfo(`Error: ${response.status}`);
        }
      }
    } catch (err) {
      console.error('[Admin] Fetch error:', err);
      setError('Network error. Please check if backend is running.');
      setDebugInfo(`Network error: ${err}`);
    } finally {
      setLoading(false);
    }
  };

  const toggleUserStatus = async (userId: number, currentStatus: boolean) => {
    const token = localStorage.getItem('access_token');
    const response = await fetch(`${API_BASE}/api/admin/users/${userId}/toggle-status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` }
    });
    
    if (response.ok) {
      setUsers(users.map(u => 
        u.id === userId ? { ...u, is_active: !currentStatus } : u
      ));
    } else {
      alert('Failed to update user status');
    }
  };

  const deleteUser = async (userId: number, userName: string) => {
    if (window.confirm(`Are you sure you want to delete ${userName}? This action cannot be undone.`)) {
      const token = localStorage.getItem('access_token');
      const response = await fetch(`${API_BASE}/api/admin/users/${userId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (response.ok) {
        setUsers(users.filter(u => u.id !== userId));
        alert('User deleted successfully');
      } else {
        alert('Failed to delete user');
      }
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setPasswordMessage('New passwords do not match');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordMessage('Password must be at least 8 characters');
      return;
    }
    
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(`${API_BASE}/api/change_password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          old_password: currentPassword,
          new_password: newPassword,
          confirm_password: confirmPassword
        })
      });
      
      if (response.ok) {
        setPasswordMessage('✅ Password changed successfully!');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setTimeout(() => setPasswordMessage(''), 3000);
      } else {
        const error = await response.json();
        setPasswordMessage(`❌ ${error.detail || 'Failed to change password'}`);
      }
    } catch (err) {
      setPasswordMessage('❌ Network error');
    }
  };

  const adminName = user?.full_name || 'Admin';
  const adminInitial = adminName.charAt(0).toUpperCase();

  const getTotalUsers = () => {
    if (!stats?.users) return 0;
    return (stats.users.total_researchers || 0) + (stats.users.total_doctors || 0);
  };

  const getActiveUsers = () => {
    if (!stats?.users) return 0;
    return stats.users.active_users || 0;
  };

  const getInactiveUsers = () => {
    if (!stats?.users) return 0;
    return stats.users.inactive_users || 0;
  };

  return (
    <div className="admin-dashboard">
      {/* Sidebar */}
      <aside className="admin-sidebar">
        <div className="sidebar-header">
          <div className="logo-icon">📊</div>
          <h2>GeneObe Admin</h2>
          <span className="admin-badge">Admin</span>
        </div>
        
        <nav className="sidebar-nav">
          <button 
            className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <BarChart3 size={20} />
            <span>Dashboard</span>
          </button>
          <button 
            className={`nav-item ${activeTab === 'users' ? 'active' : ''}`}
            onClick={() => setActiveTab('users')}
          >
            <Users size={20} />
            <span>Users</span>
            {users.length > 0 && <span className="nav-badge">{users.length}</span>}
          </button>
          <button 
            className={`nav-item ${activeTab === 'extractions' ? 'active' : ''}`}
            onClick={() => setActiveTab('extractions')}
          >
            <FileText size={20} />
            <span>Extractions</span>
          </button>
          <button 
            className={`nav-item ${activeTab === 'analytics' ? 'active' : ''}`}
            onClick={() => setActiveTab('analytics')}
          >
            <TrendingUp size={20} />
            <span>Analytics</span>
          </button>
          <button 
            className={`nav-item ${activeTab === 'reports' ? 'active' : ''}`}
            onClick={() => setActiveTab('reports')}
          >
            <FileBarChart size={20} />
            <span>Reports</span>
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
          <div className="admin-info">
            <div className="admin-avatar">{adminInitial}</div>
            <div className="admin-details">
              <span className="admin-name">{adminName}</span>
              <span className="admin-role">Administrator</span>
            </div>
          </div>
          <button className="logout-btn" onClick={onLogout}>
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="admin-main">
        <header className="admin-header">
          <div className="header-title">
            <h1>{activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}</h1>
            <p className="header-subtitle">
              {activeTab === 'dashboard' && 'System overview and key metrics'}
              {activeTab === 'users' && 'Manage all registered researchers and doctors'}
              {activeTab === 'extractions' && 'Monitor all PDF extractions'}
              {activeTab === 'analytics' && 'Platform insights and trends'}
              {activeTab === 'reports' && 'Download system usage reports'}
              {activeTab === 'settings' && 'Account settings and preferences'}
            </p>
          </div>
          <button className="refresh-btn" onClick={fetchData}>
            <RefreshCw size={18} />
            Refresh
          </button>
        </header>

        {debugInfo && (
          <div className="debug-info" style={{ background: '#f0f0f0', padding: '8px', marginBottom: '16px', borderRadius: '4px', fontSize: '12px' }}>
            Debug: {debugInfo}
          </div>
        )}

        {loading && <div className="loading-spinner">Loading...</div>}
        {error && <div className="error-message">{error}</div>}

        {/* DASHBOARD TAB - Keep as is */}
        {!loading && activeTab === 'dashboard' && stats && (
          <div className="dashboard-content">
            {/* Keep existing dashboard content */}
            <div className="stats-grid-4">
              <div className="stat-card">
                <div className="stat-icon blue"><Users size={28} /></div>
                <div className="stat-info">
                  <h3>{getTotalUsers()}</h3>
                  <p>Total Users</p>
                  <small>{stats.users.total_researchers} Researchers • {stats.users.total_doctors} Doctors</small>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon purple"><Database size={28} /></div>
                <div className="stat-info">
                  <h3>{stats.genes?.total_unique_genes || 0}</h3>
                  <p>Genes in Database</p>
                  <small>Unique genes from all extractions</small>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon orange"><FileText size={28} /></div>
                <div className="stat-info">
                  <h3>{stats.extractions.total_uploads}</h3>
                  <p>Total Extractions</p>
                  <small>{stats.extractions.total_rows || 0} rows extracted</small>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon green"><CheckCircle size={28} /></div>
                <div className="stat-info">
                  <h3>{stats.extractions.approved}</h3>
                  <p>Verified Papers</p>
                  <small>Approved by doctors</small>
                </div>
              </div>
            </div>

            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon green"><UserCheck size={24} /></div>
                <div className="stat-info">
                  <h3>{getActiveUsers()}</h3>
                  <p>Active Users</p>
                  <small>{getInactiveUsers()} inactive</small>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-icon orange"><Clock size={24} /></div>
                <div className="stat-info">
                  <h3>{stats.extractions.pending_reviews}</h3>
                  <p>Pending Reviews</p>
                  <small>Awaiting doctor approval</small>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-icon teal"><Award size={24} /></div>
                <div className="stat-info">
                  <h3>{stats.approval_rate}%</h3>
                  <p>Approval Rate</p>
                  <small>{stats.extractions.approved} approved, {stats.extractions.rejected} rejected</small>
                </div>
              </div>
            </div>

            <div className="charts-row">
              <div className="chart-card">
                <h3>Monthly Uploads Trend</h3>
                <div className="bar-chart">
                  {stats.monthly_uploads && stats.monthly_uploads.map((item, idx) => {
                    const maxCount = Math.max(...stats.monthly_uploads.map(m => m.count), 1);
                    const heightPercentage = (item.count / maxCount) * 100;
                    return (
                      <div key={idx} className="bar-item">
                        <div className="bar-label">{item.month}</div>
                        <div className="bar-container">
                          <div className="bar-fill" style={{ height: `${heightPercentage}%` }} />
                        </div>
                        <div className="bar-value">{item.count}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
              
              <div className="chart-card">
                <h3>Extraction Status Distribution</h3>
                <div className="donut-chart">
                  <div className="rate-circle" style={{ background: `conic-gradient(#22c55e 0deg ${stats.approval_rate * 3.6}deg, #ef4444 ${stats.approval_rate * 3.6}deg 360deg)` }}>
                    <span className="rate-value">{stats.approval_rate}%</span>
                  </div>
                  <div className="rate-details">
                    <div className="rate-item"><span className="dot green"></span>Approved: {stats.extractions.approved}</div>
                    <div className="rate-item"><span className="dot red"></span>Rejected: {stats.extractions.rejected}</div>
                    <div className="rate-item"><span className="dot orange"></span>Pending: {stats.extractions.pending_reviews}</div>
                  </div>
                </div>
              </div>
            </div>

            {stats.genes?.top_genes && stats.genes.top_genes.length > 0 && (
              <div className="top-genes-card">
                <h3><Database size={18} /> Top Genes Found</h3>
                <div className="genes-list">
                  {stats.genes.top_genes.slice(0, 5).map((gene, idx) => (
                    <div key={idx} className="gene-item">
                      <span className="gene-name">{gene.gene}</span>
                      <span className="gene-count">{gene.count} occurrences</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* USERS TAB - Keep as is */}
        {!loading && activeTab === 'users' && (
          <div className="users-table-container">
            {loading ? (
              <div className="loading-spinner">Loading users...</div>
            ) : users.length === 0 ? (
              <div className="empty-state">
                <Users size={48} />
                <h3>No users found</h3>
                <p>Debug: {debugInfo || 'No data received'}</p>
                <button onClick={fetchData} className="refresh-btn" style={{ marginTop: '16px' }}>Retry</button>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Joined</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(userItem => (
                    <tr key={userItem.id}>
                      <td>{userItem.id}</td>
                      <td><strong>{userItem.full_name}</strong></td>
                      <td>{userItem.email}</td>
                      <td><span className={`role-badge ${userItem.role}`}>{userItem.role}</span></td>
                      <td>
                        <span className={`status-badge ${userItem.is_active ? 'active' : 'inactive'}`}>
                          {userItem.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>{new Date(userItem.created_at).toLocaleDateString()}</td>
                      <td className="actions">
                        <button 
                          className="action-btn toggle"
                          onClick={() => toggleUserStatus(userItem.id, userItem.is_active)}
                          title={userItem.is_active ? 'Deactivate' : 'Activate'}
                        >
                          {userItem.is_active ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                        </button>
                        <button 
                          className="action-btn delete"
                          onClick={() => deleteUser(userItem.id, userItem.full_name)}
                          title="Delete user"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* EXTRACTIONS TAB - Keep as is */}
        {!loading && activeTab === 'extractions' && (
          <div className="extractions-table-container">
            {loading ? (
              <div className="loading-spinner">Loading extractions...</div>
            ) : extractions.length === 0 ? (
              <div className="empty-state">
                <FileText size={48} />
                <h3>No extractions found</h3>
                <p>Debug: {debugInfo || 'No data received'}</p>
                <button onClick={fetchData} className="refresh-btn" style={{ marginTop: '16px' }}>Retry</button>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>PDF Filename</th>
                    <th>Researcher</th>
                    <th>Rows</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th>Reviewed</th>
                  </tr>
                </thead>
                <tbody>
                  {extractions.map(ext => (
                    <tr key={ext.id}>
                      <td>{ext.id}</td>
                      <td>{ext.pdf_filename}</td>
                      <td>{ext.researcher_name}</td>
                      <td>{ext.row_count}</td>
                      <td><span className={`status-badge ${ext.status}`}>{ext.status}</span></td>
                      <td>{new Date(ext.created_at).toLocaleDateString()}</td>
                      <td>{ext.reviewed_at ? new Date(ext.reviewed_at).toLocaleDateString() : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ANALYTICS TAB - Keep as is */}
        {!loading && activeTab === 'analytics' && stats && (
          <div className="analytics-content">
            <div className="analytics-card">
              <h3>User Distribution</h3>
              <div className="pie-chart">
                <div className="pie-segment">
                  <span className="pie-label">Researchers</span>
                  <div className="pie-bar">
                    <div className="pie-fill researcher" style={{ width: `${(stats.users.total_researchers / getTotalUsers()) * 100}%` }} />
                  </div>
                  <span className="pie-value">{stats.users.total_researchers}</span>
                </div>
                <div className="pie-segment">
                  <span className="pie-label">Doctors</span>
                  <div className="pie-bar">
                    <div className="pie-fill doctor" style={{ width: `${(stats.users.total_doctors / getTotalUsers()) * 100}%` }} />
                  </div>
                  <span className="pie-value">{stats.users.total_doctors}</span>
                </div>
              </div>
            </div>
            <div className="analytics-card">
              <h3>Extraction Status</h3>
              <div className="pie-chart">
                <div className="pie-segment">
                  <span className="pie-label">Approved</span>
                  <div className="pie-bar"><div className="pie-fill approved" style={{ width: `${(stats.extractions.approved / stats.extractions.total_uploads) * 100}%` }} /></div>
                  <span className="pie-value">{stats.extractions.approved}</span>
                </div>
                <div className="pie-segment">
                  <span className="pie-label">Rejected</span>
                  <div className="pie-bar"><div className="pie-fill rejected" style={{ width: `${(stats.extractions.rejected / stats.extractions.total_uploads) * 100}%` }} /></div>
                  <span className="pie-value">{stats.extractions.rejected}</span>
                </div>
                <div className="pie-segment">
                  <span className="pie-label">Pending</span>
                  <div className="pie-bar"><div className="pie-fill pending" style={{ width: `${(stats.extractions.pending_reviews / stats.extractions.total_uploads) * 100}%` }} /></div>
                  <span className="pie-value">{stats.extractions.pending_reviews}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* REPORTS TAB - NEW */}
        {!loading && activeTab === 'reports' && (
          <div className="reports-content">
            <div className="reports-grid">
              <div className="report-card">
                <div className="report-icon users-icon">
                  <Users size={32} />
                </div>
                <h3>Export Users List</h3>
                <p>Download all registered researchers and doctors as CSV file</p>
                <button 
                  className="report-btn" 
                  onClick={exportUsers}
                  disabled={exporting === 'users'}
                >
                  <Download size={18} />
                  {exporting === 'users' ? 'Exporting...' : 'Export Users (CSV)'}
                </button>
              </div>

              <div className="report-card">
                <div className="report-icon extractions-icon">
                  <FileSpreadsheet size={32} />
                </div>
                <h3>Export Extractions</h3>
                <p>Download all PDF extraction records as Excel file</p>
                <button 
                  className="report-btn" 
                  onClick={exportExtractions}
                  disabled={exporting === 'extractions'}
                >
                  <Download size={18} />
                  {exporting === 'extractions' ? 'Exporting...' : 'Export Extractions (Excel)'}
                </button>
              </div>

              <div className="report-card">
                <div className="report-icon report-icon-purple">
                  <FileBarChart size={32} />
                </div>
                <h3>Monthly Report</h3>
                <p>Generate comprehensive monthly system report</p>
                <button 
                  className="report-btn" 
                  onClick={exportMonthlyReport}
                  disabled={exporting === 'report'}
                >
                  <Download size={18} />
                  {exporting === 'report' ? 'Generating...' : 'Generate Monthly Report'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS TAB - Keep as is */}
        {!loading && activeTab === 'settings' && (
          <div className="settings-content">
            <div className="settings-card">
              <h3><Key size={20} /> Change Password</h3>
              <form onSubmit={handleChangePassword} className="password-form">
                <input 
                  type="password" 
                  placeholder="Current Password" 
                  value={currentPassword} 
                  onChange={(e) => setCurrentPassword(e.target.value)} 
                  required 
                />
                <input 
                  type="password" 
                  placeholder="New Password (min 8 characters)" 
                  value={newPassword} 
                  onChange={(e) => setNewPassword(e.target.value)} 
                  required 
                />
                <input 
                  type="password" 
                  placeholder="Confirm New Password" 
                  value={confirmPassword} 
                  onChange={(e) => setConfirmPassword(e.target.value)} 
                  required 
                />
                <button type="submit" className="save-settings-btn">Update Password</button>
                {passwordMessage && <div className="password-message">{passwordMessage}</div>}
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default AdminDashboard;