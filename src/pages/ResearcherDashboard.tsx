import React, { useState, useEffect } from 'react';
import '../styles/ResearcherDashboard.css';
import PDFUploader from '../components/PDFUploader/PDFUploader';
import RecentUploads from '../components/RecentUploads/RecentUploads';
import ApprovedDownloads from '../components/ApprovedDownloads/ApprovedDownloads';
import Settings from '../components/Settings/Settings';
import { Upload, Download, Settings as SettingsIcon, User, LogOut } from 'lucide-react';

interface User {
  id: number;
  email: string;
  full_name: string;
  role: 'researcher' | 'doctor' | 'admin';
}

interface ResearcherDashboardProps {
  user: User;
  onLogout: () => void;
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

const ResearcherDashboard: React.FC<ResearcherDashboardProps> = ({ user, onLogout }) => {
  const [activeTab, setActiveTab] = useState('upload');
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [approvedFiles, setApprovedFiles] = useState<ApprovedFile[]>([]);
  const [analyzing, setAnalyzing] = useState<number | null>(null);

  useEffect(() => {
    if (activeTab === 'upload') {
      fetchUploads();
      const interval = setInterval(fetchUploads, 5000);
      return () => clearInterval(interval);
    } else if (activeTab === 'downloads') {
      fetchApprovedFiles();
      const interval = setInterval(fetchApprovedFiles, 5000);
      return () => clearInterval(interval);
    }
  }, [activeTab]);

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

  const handleFilesUpload = () => {
    fetchUploads();
  };

  const completedCount = uploads.filter(u => u.status === 'completed').length;
  const approvedCount = approvedFiles.length;
  const researcherInitial = user?.full_name?.charAt(0)?.toUpperCase() || 'R';
  const researcherName = user?.full_name || 'Researcher';

  return (
    <div className="researcher-dashboard">
      {/* Top Colorful Navbar */}
      <div className="top-navbar">
        <div className="navbar-left">
          <h1>🧬 GeneObe</h1>
          <span className="role-badge">Researcher</span>
        </div>
        
        <div className="navbar-center">
          <button 
            className={`nav-btn ${activeTab === 'upload' ? 'active' : ''}`}
            onClick={() => setActiveTab('upload')}
          >
            <Upload size={18} />
            Upload Papers
          </button>
          <button 
            className={`nav-btn ${activeTab === 'downloads' ? 'active' : ''}`}
            onClick={() => setActiveTab('downloads')}
          >
            <Download size={18} />
            Downloads
          </button>
          <button 
            className={`nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <SettingsIcon size={18} />
            Settings
          </button>
        </div>

        <div className="navbar-right">
          <div className="user-info">
            <div className="user-avatar">
              {researcherInitial}
            </div>
            <span>{researcherName}</span>
          </div>
          <button className="logout-btn" onClick={onLogout}>
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="main-content">
        {activeTab === 'upload' && (
          <>
            <div className="stats-banner">
              <div className="banner-content">
                <h2>Welcome back, {user?.full_name?.split(' ')[0] || 'Researcher'}!</h2>
                <p>Upload your research PDFs for genetic data extraction. Our AI will analyze and extract relevant genetic information.</p>
              </div>
              <div className="stats-group">
                <div className="stat">
                  <div className="stat-number">{completedCount}</div>
                  <div className="stat-label">Completed Extractions</div>
                </div>
                <div className="stat">
                  <div className="stat-number">{approvedCount}</div>
                  <div className="stat-label">Approved Files</div>
                </div>
              </div>
            </div>

            <div className="two-column-layout">
              <div className="upload-column">
                <PDFUploader onFilesUpload={handleFilesUpload} />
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

        {activeTab === 'downloads' && (
          <ApprovedDownloads 
            files={approvedFiles}
            onDownload={handleDownload}
          />
        )}

        {activeTab === 'settings' && (
          <Settings user={user as any} />
        )}
      </div>
    </div>
  );
};

export default ResearcherDashboard;