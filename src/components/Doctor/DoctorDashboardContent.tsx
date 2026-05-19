import React, { useEffect, useState } from 'react';
import '../../styles/DoctorDashboard.css';
import SettingsComponent from '../Settings/Settings';
import { CheckCircle2, XCircle, Clock, Eye, FileSpreadsheet, Table2, Settings, LogOut } from 'lucide-react';

interface Review {
  extraction_id: number;
  pdf_filename: string;
  researcher_name: string;
  researcher_email: string;
  created_at: string;
  row_count: number;
  preview: any[];
  has_excel?: boolean;
  status?: string;
  reviewed_at?: string;
  feedback?: string;
}

const API_BASE = 'http://localhost:8000';

interface DoctorDashboardContentProps {
  activeTab: string;
  user?: any;
  onLogout?: () => void;
}

const DoctorDashboardContent: React.FC<DoctorDashboardContentProps> = ({ activeTab: initialTab, user, onLogout }) => {
  const [pendingReviews, setPendingReviews] = useState<Review[]>([]);
  const [completedReviews, setCompletedReviews] = useState<Review[]>([]);
  const [commentByExtractionId, setCommentByExtractionId] = useState<{ [key: number]: string }>({});
  const [selectedReview, setSelectedReview] = useState<Review | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState(initialTab || 'pending');

  useEffect(() => {
    fetchReviews();
    const interval = setInterval(fetchReviews, 5000);
    return () => clearInterval(interval);
  }, []);

  const fetchReviews = async () => {
    try {
      const token = localStorage.getItem('access_token');
      const [pendingRes, completedRes] = await Promise.all([
        fetch(`${API_BASE}/api/doctor/pending_reviews`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_BASE}/api/doctor/completed_reviews`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (pendingRes.ok) {
        const data = await pendingRes.json();
        setPendingReviews(data.pending_reviews || []);
      }
      if (completedRes.ok) {
        const data = await completedRes.json();
        setCompletedReviews(data.completed_reviews || []);
      }
    } catch (error) {
      console.error('Error fetching reviews:', error);
    }
  };

  const downloadExcel = async (review: Review) => {
    setDownloadingId(review.extraction_id);
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch(`${API_BASE}/api/doctor/download_excel/${review.extraction_id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Download failed');
      
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const filename = review.pdf_filename.replace(/\.pdf$/i, '.xlsx');
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert('Failed to download Excel');
    } finally {
      setDownloadingId(null);
    }
  };

  const openPreview = (review: Review) => {
    setSelectedReview(review);
    setShowPreviewModal(true);
  };

  const closePreview = () => {
    setShowPreviewModal(false);
    setSelectedReview(null);
  };

  const openSheet = (review: Review) => {
    const url = `/doctor/sheet/${review.extraction_id}`;
    window.open(url, '_blank');
  };

  const doctorInitial = user?.full_name?.charAt(0)?.toUpperCase() || 'D';
  const doctorName = user?.full_name || 'Doctor';

  return (
    <div className="doctor-dashboard">
      {/* Top Colorful Navbar */}
      <div className="top-navbar">
        <div className="navbar-left">
          <h1>🧬 GeneObe</h1>
        </div>
        
        <div className="navbar-center">
          <button 
            className={`nav-item ${activeTab === 'pending' ? 'active' : ''}`}
            onClick={() => setActiveTab('pending')}
          >
            <Clock size={18} />
            Pending Reviews
          </button>
          <button 
            className={`nav-item ${activeTab === 'completed' ? 'active' : ''}`}
            onClick={() => setActiveTab('completed')}
          >
            <CheckCircle2 size={18} />
            Completed
          </button>
          <button 
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <Settings size={18} />
            Settings
          </button>
        </div>

        <div className="navbar-right">
          <div className="doctor-info">
            <div className="doctor-avatar">
              {doctorInitial}
            </div>
            <span>Dr. {doctorName}</span>
          </div>
          <button className="logout-btn" onClick={onLogout}>
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="main-content">
        {activeTab === 'pending' && (
          <>
            <div className="section-header">
              <div className="section-title">
                <Clock size={28} />
                <h2>Pending Reviews</h2>
                <span className="badge">{pendingReviews.length}</span>
              </div>
            </div>

            {pendingReviews.length === 0 ? (
              <div className="empty-state">
                <Clock size={64} />
                <h3>No Pending Reviews</h3>
                <p>All extractions have been reviewed!</p>
              </div>
            ) : (
              <div className="reviews-grid">
                {pendingReviews.map((review) => (
                  <div key={review.extraction_id} className="review-card">
                    <div className="card-header">
                      <h3>{review.pdf_filename}</h3>
                      <div className="card-badges">
                        <span className="badge-count">📊 {review.row_count} rows</span>
                        <span className="badge-date">📅 {new Date(review.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                    
                    <div className="card-info">
                      <p>👨‍🔬 {review.researcher_name}</p>
                      <p>📧 {review.researcher_email}</p>
                    </div>

                    <div className="card-actions">
                      <button className="btn-action btn-open" onClick={() => openSheet(review)}>
                        <Table2 size={16} />
                        Open Sheet
                      </button>
                      <button 
                        className="btn-action btn-excel" 
                        onClick={() => downloadExcel(review)}
                        disabled={downloadingId === review.extraction_id}
                      >
                        <FileSpreadsheet size={16} />
                        {downloadingId === review.extraction_id ? 'Downloading...' : 'Download Excel'}
                      </button>
                      <button className="btn-action btn-preview" onClick={() => openPreview(review)}>
                        <Eye size={16} />
                        Preview
                      </button>
                    </div>

                    <div className="card-comment">
                      <textarea
                        placeholder="Doctor comment (required for reject, optional for approve)"
                        value={commentByExtractionId[review.extraction_id] || ''}
                        onChange={(e) =>
                          setCommentByExtractionId({
                            ...commentByExtractionId,
                            [review.extraction_id]: e.target.value,
                          })
                        }
                        rows={2}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === 'completed' && (
          <>
            <div className="section-header">
              <div className="section-title">
                <CheckCircle2 size={28} />
                <h2>Completed Reviews</h2>
                <span className="badge">{completedReviews.length}</span>
              </div>
            </div>

            {completedReviews.length === 0 ? (
              <div className="empty-state">
                <CheckCircle2 size={64} />
                <h3>No Completed Reviews</h3>
                <p>Reviewed extractions will appear here</p>
              </div>
            ) : (
              <div className="reviews-grid">
                {completedReviews.map((review) => (
                  <div key={review.extraction_id} className="review-card completed">
                    <div className="card-header">
                      <h3>{review.pdf_filename}</h3>
                      <div className={`status-badge ${review.status}`}>
                        {review.status === 'approved' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                        {review.status}
                      </div>
                    </div>
                    
                    <div className="card-info">
                      <p>👨‍🔬 {review.researcher_name}</p>
                      <p>📅 Reviewed: {new Date(review.reviewed_at || '').toLocaleDateString()}</p>
                    </div>

                    {review.feedback && (
                      <div className="card-feedback">
                        <strong>Comment:</strong>
                        <p>{review.feedback}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === 'settings' && (
          <SettingsComponent user={user} />
        )}
      </div>

      {/* Preview Modal */}
      {showPreviewModal && selectedReview && (
        <div className="modal-overlay" onClick={closePreview}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Preview: {selectedReview.pdf_filename}</h3>
              <button className="modal-close" onClick={closePreview}>×</button>
            </div>
            <div className="modal-body">
              <div className="preview-info">
                Showing {selectedReview.preview.length} of {selectedReview.row_count} rows
              </div>
              <div className="table-wrapper">
                <table className="preview-table">
                  <thead>
                    <tr>
                      <th>Gene</th>
                      <th>Traits</th>
                      <th>RSID</th>
                      <th>Nutrient</th>
                      <th>Findings</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedReview.preview.map((row, idx) => (
                      <tr key={idx}>
                        <td>{row.gene || '-'}</td>
                        <td>{row.traits || '-'}</td>
                        <td>{row.rsid || '-'}</td>
                        <td>{row.nutrient_involved || '-'}</td>
                        <td className="findings-cell">{row.findings ? row.findings.substring(0, 100) : '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={closePreview}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DoctorDashboardContent;