import React, { useState, useEffect } from 'react';
import '../../styles/ResearcherDashboard.css';
import PDFUploader from '../PDFUploader/PDFUploader';
import RecentUploads from '../RecentUploads/RecentUploads';
import ApprovedDownloads from '../ApprovedDownloads/ApprovedDownloads';
import Settings from '../Settings/Settings';
import { Settings as SettingsIcon, Upload, Download, User, LogOut } from 'lucide-react';

interface User {
  id: number;
  email: string;
  full_name: string;
  role: 'researcher' | 'doctor';
}

interface DashboardProps {
  activeTab?: string;
  user?: User;
  onLogout?: () => void;
}

interface Upload {
  extraction_id: number;
  pdf_filename: string;
  status: string;
  created_at: string;
  file_size: number;
  file_size_mb: string;
  feedback?: string;
}

interface ApprovedFile {
  extraction_id: number;
  pdf_filename: string;
  approved_at: string;
  excel_path: string;
}

const ResearcherDashboard: React.FC<DashboardProps> = ({ activeTab = 'upload', user, onLogout }) => {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [approvedFiles, setApprovedFiles] = useState<ApprovedFile[]>([]);
  const [analyzing, setAnalyzing] = useState<number | null>(null);
  const [currentTab, setCurrentTab] = useState(activeTab);

  useEffect(() => {
    if (currentTab === 'upload') {
      fetchUploads();
      const interval = setInterval(fetchUploads, 5000);
      return () => clearInterval(interval);
    } else if (currentTab === 'downloads') {
      fetchApprovedFiles();
    }
  }, [currentTab]);

  const fetchUploads = async () => {
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch('http://localhost:8000/api/researcher/my_uploads', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      setUploads(data.uploads || []);
    } catch (error) {
      console.error('Error fetching uploads:', error);
    }
  };

  const fetchApprovedFiles = async () => {
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch('http://localhost:8000/api/researcher/approved_downloads', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      setApprovedFiles(data.approved_files || []);
    } catch (error) {
      console.error('Error fetching approved files:', error);
    }
  };

  const handleAnalyze = async (extraction_id: number) => {
    setAnalyzing(extraction_id);
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(`http://localhost:8000/api/analyze_pdf/${extraction_id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        setTimeout(fetchUploads, 1000);
      }
    } catch (error) {
      console.error('Error analyzing PDF:', error);
    } finally {
      setAnalyzing(null);
    }
  };

  const handleDownload = async (extraction_id: number, filename: string) => {
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(`http://localhost:8000/api/download_excel/${extraction_id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename.replace('.pdf', '.xlsx');
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      }
    } catch (error) {
      console.error('Error downloading file:', error);
    }
  };

  const completedCount = uploads.filter(u => u.status === 'completed').length;
  const approvedCount = approvedFiles.length;

  return (
    <div className="researcher-dashboard">
      {/* Top Navigation Bar */}
      <div className="top-navbar">
        <div className="navbar-left">
          <h1>GeneObe</h1>
          <span className="role-badge">Researcher</span>
        </div>
        
        <div className="navbar-center">
          <button 
            className={`nav-btn ${currentTab === 'upload' ? 'active' : ''}`}
            onClick={() => setCurrentTab('upload')}
          >
            <Upload size={16} />
            Upload Papers
          </button>
          <button 
            className={`nav-btn ${currentTab === 'downloads' ? 'active' : ''}`}
            onClick={() => setCurrentTab('downloads')}
          >
            <Download size={16} />
            Downloads
          </button>
          <button 
            className={`nav-btn ${currentTab === 'settings' ? 'active' : ''}`}
            onClick={() => setCurrentTab('settings')}
          >
            <SettingsIcon size={16} />
            Settings
          </button>
        </div>

        <div className="navbar-right">
          <div className="user-info">
            <User size={14} />
            <span>{user?.full_name || 'Researcher'}</span>
          </div>
          <button className="logout-btn" onClick={onLogout}>
            <LogOut size={14} />
            Logout
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="main-content">
        {currentTab === 'upload' && (
          <>
            {/* Stats Banner */}
            <div className="stats-banner">
              <div className="banner-content">
                <h2>Welcome back, {user?.full_name?.split(' ')[0] || 'Researcher'}!</h2>
                <p>Upload your research PDFs for genetic data extraction</p>
              </div>
              <div className="stats-group">
                <div className="stat">
                  <div className="stat-number">{completedCount}</div>
                  <div className="stat-label">Completed</div>
                </div>
                <div className="stat">
                  <div className="stat-number">{approvedCount}</div>
                  <div className="stat-label">Approved</div>
                </div>
              </div>
            </div>

            {/* Two Column Layout */}
            <div className="two-column-layout">
              <div className="upload-column">
                <PDFUploader onFilesUpload={fetchUploads} />
              </div>
              <div className="recent-column">
                <RecentUploads 
                  uploads={uploads.map((u) => ({
                    id: u.extraction_id.toString(),
                    name: u.pdf_filename,
                    size: u.file_size,
                    status: u.status as 'processing' | 'completed' | 'error',
                    uploadedAt: new Date(u.created_at),
                    extractionId: u.extraction_id,
                    file_size_mb: u.file_size_mb,
                    feedback: u.feedback,
                  }))} 
                  onAnalyze={handleAnalyze}
                  analyzing={analyzing}
                />
              </div>
            </div>
          </>
        )}

        {currentTab === 'downloads' && (
          <ApprovedDownloads 
            files={approvedFiles}
            onDownload={handleDownload}
          />
        )}

        {currentTab === 'settings' && (
          <Settings user={user} />
        )}
      </div>
    </div>
  );
};

export default ResearcherDashboard;