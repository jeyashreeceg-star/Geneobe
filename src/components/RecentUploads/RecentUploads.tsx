import React from 'react';
import './RecentUploads.css';
import { CheckCircle2, Clock, AlertCircle, Zap } from 'lucide-react';

interface Upload {
  id: string;
  name: string;
  size: number;
  status: 'processing' | 'completed' | 'error' | 'pending' | 'approved' | 'rejected';
  uploadedAt: Date;
  extractionId?: number;
  file_size_mb?: string;
  feedback?: string;
}

interface RecentUploadsProps {
  uploads: Upload[];
  onAnalyze?: (extractionId: number) => void;
  analyzing?: number | null;
}

const RecentUploads: React.FC<RecentUploadsProps> = ({ uploads, onAnalyze, analyzing }) => {
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
  };

  // Map API status to UI status
  const mapStatus = (apiStatus: string): 'processing' | 'completed' | 'error' => {
    if (apiStatus === 'pending') return 'processing';
    if (apiStatus === 'approved') return 'completed';
    if (apiStatus === 'rejected') return 'error';
    return 'processing';
  };

  return (
    <div className="recent-uploads-card">
      <h2 className="recent-uploads-title">Recent Uploads</h2>
      
      <div className="uploads-table">
        <div className="table-header">
          <div className="col-name">Name</div>
          <div className="col-size">Size</div>
        </div>

        <div className="table-body">
          {uploads.length === 0 ? (
            <div className="empty-state">
              <p>No uploads yet</p>
            </div>
          ) : (
            uploads.map((upload) => {
              const mappedStatus = mapStatus(upload.status);
              const isPending = upload.status === 'pending' || upload.status === 'processing';
              const isRejected = upload.status === 'rejected';
              
              return (
                <div key={upload.id} className={`table-row status-${mappedStatus}`}>
                  <div className="col-name">
                    <div className="file-item">
                      <span className="status-indicator">
                        {mappedStatus === 'processing' && (
                          <Clock size={14} className="loading-icon" />
                        )}
                        {mappedStatus === 'completed' && (
                          <CheckCircle2 size={14} />
                        )}
                        {mappedStatus === 'error' && (
                          <AlertCircle size={14} />
                        )}
                      </span>
                      <span className="file-name-text">{upload.name}</span>
                    </div>
                  </div>
                  <div className="col-size">
                    <div className="size-with-action">
                      <span>{upload.file_size_mb || formatFileSize(upload.size)}</span>
                      {isPending && onAnalyze && upload.extractionId && (
                        <button
                          className="btn-analyze-small"
                          onClick={() => onAnalyze(upload.extractionId!)}
                          disabled={analyzing === upload.extractionId}
                          title="Analyze with AI"
                        >
                          {analyzing === upload.extractionId ? (
                            <Clock size={14} className="loading-icon" />
                          ) : (
                            <Zap size={14} />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {uploads.some(u => isRejectedStatus(u) && u.feedback) && (
        <div className="feedback-section">
          <h3>Feedback</h3>
          {uploads
            .filter(u => isRejectedStatus(u) && u.feedback)
            .map(u => (
              <div key={u.id} className="feedback-item">
                <p><strong>{u.name}</strong></p>
                <p className="feedback-text">{u.feedback}</p>
              </div>
            ))}
        </div>
      )}
    </div>
  );
};

// Helper function to check if status is rejected
const isRejectedStatus = (upload: Upload): boolean => {
  return upload.status === 'rejected' || upload.status === 'error';
};

export default RecentUploads;