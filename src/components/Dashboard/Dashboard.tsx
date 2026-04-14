import React, { useState, useEffect } from 'react';
import '../../styles/Dashboard.css';
import PDFUploader from '../PDFUploader/PDFUploader';
import RecentUploads from '../RecentUploads/RecentUploads';
import ApprovedDownloads from '../ApprovedDownloads/ApprovedDownloads';
import Settings from '../Settings/Settings';
import { Settings as SettingsIcon } from 'lucide-react';

interface User {
  id: number;
  email: string;
  full_name: string;
  role: 'researcher' | 'doctor';
}

interface DashboardProps {
  activeTab: string;
  user?: User;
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

const Dashboard: React.FC<DashboardProps> = ({ activeTab, user }) => {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [approvedFiles, setApprovedFiles] = useState<ApprovedFile[]>([]);
  const [analyzing, setAnalyzing] = useState<number | null>(null);
  const [currentTab, setCurrentTab] = useState(activeTab);

  useEffect(() => {
    setCurrentTab(activeTab);
  }, [activeTab]);

  useEffect(() => {
    if (currentTab === 'upload') {
      fetchUploads();
      const interval = setInterval(fetchUploads, 5000);
      return () => clearInterval(interval);
    } else if (currentTab === 'downloads') {
      fetchApprovedFiles();
      const interval = setInterval(fetchApprovedFiles, 5000);
      return () => clearInterval(interval);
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

  const handleFilesUpload = () => {
    fetchUploads();
  };

  return (
    <div className="dashboard">
      <div className="dna-background"></div>

      <div className="dashboard-content">
        <h1 className="dashboard-title">Researcher Dashboard</h1>

        {currentTab === 'upload' && (
          <div className="dashboard-layout">
            <div className="main-section">
              <PDFUploader onFilesUpload={handleFilesUpload} />
            </div>

            <aside className="sidebar-right">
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
            </aside>
          </div>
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

export default Dashboard;