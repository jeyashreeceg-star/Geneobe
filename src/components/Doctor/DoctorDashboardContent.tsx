import React, { useState, useEffect } from 'react';
import '../../styles/DoctorDashboard.css';
import { CheckCircle2, XCircle, Clock, Eye } from 'lucide-react';

interface Review {
  extraction_id: number;
  pdf_filename: string;
  researcher_name: string;
  researcher_email: string;
  created_at: string;
  row_count: number;
  preview: any[];
  status?: string;
  reviewed_at?: string;
  feedback?: string;
}

interface DoctorDashboardContentProps {
  activeTab: string;
  user?: any;
}

const DoctorDashboardContent: React.FC<DoctorDashboardContentProps> = ({ activeTab, user }) => {
  const [pendingReviews, setPendingReviews] = useState<Review[]>([]);
  const [completedReviews, setCompletedReviews] = useState<Review[]>([]);
  const [feedback, setFeedback] = useState<{ [key: number]: string }>({});
  const [processing, setProcessing] = useState(false);
  const [processingId, setProcessingId] = useState<number | null>(null);
  const [selectedReview, setSelectedReview] = useState<Review | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  useEffect(() => {
    fetchReviews();
    const interval = setInterval(fetchReviews, 5000);
    return () => clearInterval(interval);
  }, []);

  const fetchReviews = async () => {
    try {
      const token = localStorage.getItem('access_token');
      
      const [pendingRes, completedRes] = await Promise.all([
        fetch('http://localhost:8000/api/doctor/pending_reviews', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('http://localhost:8000/api/doctor/completed_reviews', {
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

  const handleApprove = async (extractionId: number) => {
    setProcessing(true);
    setProcessingId(extractionId);
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(
        `http://localhost:8000/api/doctor/approve/${extractionId}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (response.ok) {
        setPendingReviews(pendingReviews.filter(r => r.extraction_id !== extractionId));
        fetchReviews();
      }
    } catch (error) {
      console.error('Error approving:', error);
    } finally {
      setProcessing(false);
      setProcessingId(null);
    }
  };

  const handleReject = async (extractionId: number) => {
    const rejectFeedback = feedback[extractionId] || 'Rejected by doctor';
    setProcessing(true);
    setProcessingId(extractionId);

    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(
        `http://localhost:8000/api/doctor/reject/${extractionId}?feedback=${encodeURIComponent(
          rejectFeedback
        )}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (response.ok) {
        setFeedback({ ...feedback, [extractionId]: '' });
        setPendingReviews(pendingReviews.filter(r => r.extraction_id !== extractionId));
        fetchReviews();
      }
    } catch (error) {
      console.error('Error rejecting:', error);
    } finally {
      setProcessing(false);
      setProcessingId(null);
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

  return (
    <div className="doctor-dashboard-content">
      <div className="reviews-container">
        {activeTab === 'pending' && (
          <div className="reviews-section">
            <h2 className="section-title">
              <Clock size={24} />
              Pending Reviews ({pendingReviews.length})
            </h2>

            {pendingReviews.length === 0 ? (
              <div className="empty-state">
                <Clock size={64} className="empty-icon" />
                <h3>No Pending Reviews</h3>
                <p>All extractions have been reviewed!</p>
              </div>
            ) : (
              <div className="reviews-list">
                {pendingReviews.map((review) => (
                  <div key={review.extraction_id} className="review-item">
                    <div className="review-header">
                      <div className="review-info">
                        <h3>{review.pdf_filename}</h3>
                        <p className="researcher-info">
                          📧 {review.researcher_name} ({review.researcher_email})
                        </p>
                        <p className="row-info">📊 {review.row_count} rows extracted</p>
                        <p className="date-info">
                          📅 {new Date(review.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="review-actions">
                        <button
                          className="btn-preview"
                          onClick={() => openPreview(review)}
                        >
                          <Eye size={18} />
                          Preview
                        </button>
                        <button
                          className="btn-approve"
                          onClick={() => handleApprove(review.extraction_id)}
                          disabled={processing && processingId === review.extraction_id}
                        >
                          {processing && processingId === review.extraction_id ? (
                            'Approving...'
                          ) : (
                            <>
                              <CheckCircle2 size={18} />
                              Approve
                            </>
                          )}
                        </button>
                        <button
                          className="btn-reject"
                          onClick={() => handleReject(review.extraction_id)}
                          disabled={processing && processingId === review.extraction_id}
                        >
                          {processing && processingId === review.extraction_id ? (
                            'Rejecting...'
                          ) : (
                            <>
                              <XCircle size={18} />
                              Reject
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="review-feedback">
                      <textarea
                        placeholder="Add feedback for rejection (optional)"
                        value={feedback[review.extraction_id] || ''}
                        onChange={(e) =>
                          setFeedback({
                            ...feedback,
                            [review.extraction_id]: e.target.value,
                          })
                        }
                        rows={3}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'completed' && (
          <div className="reviews-section">
            <h2 className="section-title">
              <CheckCircle2 size={24} />
              Completed Reviews ({completedReviews.length})
            </h2>

            {completedReviews.length === 0 ? (
              <div className="empty-state">
                <CheckCircle2 size={64} className="empty-icon" />
                <h3>No Completed Reviews</h3>
                <p>Reviewed extractions will appear here.</p>
              </div>
            ) : (
              <div className="reviews-list">
                {completedReviews.map((review) => (
                  <div key={review.extraction_id} className="review-item completed">
                    <div className="review-header">
                      <div className="review-info">
                        <h3>{review.pdf_filename}</h3>
                        <p className="researcher-info">
                          📧 {review.researcher_name}
                        </p>
                        <p className="status-badge">
                          {review.status === 'approved' ? (
                            <>
                              <CheckCircle2 size={16} />
                              Approved
                            </>
                          ) : (
                            <>
                              <XCircle size={16} />
                              Rejected
                            </>
                          )}
                        </p>
                        <p className="date-info">
                          📅 {new Date(review.reviewed_at || '').toLocaleDateString()}
                        </p>
                      </div>
                    </div>

                    {review.feedback && (
                      <div className="feedback-display">
                        <strong>Feedback:</strong>
                        <p>{review.feedback}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ✅ FULL DATA PREVIEW MODAL */}
      {showPreviewModal && selectedReview && (
        <div className="modal-overlay" onClick={closePreview}>
          <div className="modal-content large" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>📊 Data Preview - {selectedReview.pdf_filename}</h2>
              <button className="btn-close" onClick={closePreview}>✕</button>
            </div>

            <div className="modal-body">
              <p className="preview-count">
                Showing {selectedReview.preview.length} of {selectedReview.row_count} rows
              </p>

              {selectedReview.preview.length > 0 ? (
                <div className="preview-table-wrapper">
                  <table className="preview-table">
                    <thead>
                      <tr>
                        <th>Gene</th>
                        <th>Traits</th>
                        <th>RSID</th>
                        <th>Nutrient</th>
                        <th>Risk Allele</th>
                        <th>Reference</th>
                        <th>Findings</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedReview.preview.map((row, idx) => (
                        <tr key={idx}>
                          <td className="cell-gene">{row.gene || '-'}</td>
                          <td>{row.traits || '-'}</td>
                          <td className="cell-rsid">{row.rsid || '-'}</td>
                          <td>{row.nutrient_involved || '-'}</td>
                          <td>{row.risk_allele || '-'}</td>
                          <td className="cell-reference">{row.reference || '-'}</td>
                          <td className="cell-findings">
                            {row.findings ? row.findings.substring(0, 80) + '...' : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-preview">
                  <p>No data available for preview</p>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button className="btn-close-modal" onClick={closePreview}>
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DoctorDashboardContent;