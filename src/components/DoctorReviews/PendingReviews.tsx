import React, { useState } from 'react';
import './DoctorReviews.css';
import { Check, X, Eye } from 'lucide-react';

interface ReviewItem {
  extraction_id: number;
  pdf_filename: string;
  created_at: string;
  row_count: number;
  preview: any[];
}

interface PendingReviewsProps {
  reviews: ReviewItem[];
  onApprove: (extractionId: number) => void;
  onReject: (extractionId: number, feedback: string) => void;
}

const PendingReviews: React.FC<PendingReviewsProps> = ({
  reviews,
  onApprove,
  onReject,
}) => {
  const [selectedReview, setSelectedReview] = useState<ReviewItem | null>(null);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [rejectingId, setRejectingId] = useState<number | null>(null);

  const handleRejectClick = (extractionId: number) => {
    setRejectingId(extractionId);
    setShowFeedbackModal(true);
  };

  const handleSubmitFeedback = () => {
    if (rejectingId) {
      onReject(rejectingId, feedback);
      setShowFeedbackModal(false);
      setFeedback('');
      setRejectingId(null);
    }
  };

  return (
    <div className="reviews-container">
      {reviews.length === 0 ? (
        <div className="empty-state">
          <p>No pending reviews</p>
        </div>
      ) : (
        <div className="reviews-grid">
          {reviews.map((review) => (
            <div key={review.extraction_id} className="review-card">
              <div className="review-header">
                <h3 className="review-filename">{review.pdf_filename}</h3>
                <span className="review-status pending">Pending Review</span>
              </div>

              <div className="review-info">
                <p><strong>Rows to Review:</strong> {review.row_count}</p>
                <p><strong>Uploaded:</strong> {new Date(review.created_at).toLocaleDateString()}</p>
              </div>

              <button
                className="btn-preview"
                onClick={() => setSelectedReview(review)}
              >
                <Eye size={16} />
                Preview Data
              </button>

              <div className="review-actions">
                <button
                  className="btn-approve"
                  onClick={() => onApprove(review.extraction_id)}
                >
                  <Check size={18} />
                  Approve
                </button>
                <button
                  className="btn-reject"
                  onClick={() => handleRejectClick(review.extraction_id)}
                >
                  <X size={18} />
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedReview && (
        <div className="modal-overlay" onClick={() => setSelectedReview(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2>Data Preview - {selectedReview.pdf_filename}</h2>
            <div className="preview-table-wrapper">
              <table className="preview-table">
                <thead>
                  <tr>
                    <th>Gene</th>
                    <th>Traits</th>
                    <th>Nutrient</th>
                    <th>Reference</th>
                    <th>Findings</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedReview.preview.map((row, idx) => (
                    <tr key={idx}>
                      <td>{row.gene || '-'}</td>
                      <td>{row.traits || '-'}</td>
                      <td>{row.nutrient_involved || '-'}</td>
                      <td>{row.reference || '-'}</td>
                      <td>{row.findings ? row.findings.substring(0, 50) + '...' : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="btn-close-modal" onClick={() => setSelectedReview(null)}>
              Close
            </button>
          </div>
        </div>
      )}

      {showFeedbackModal && (
        <div className="modal-overlay" onClick={() => setShowFeedbackModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2>Reject Extraction</h2>
            <p className="modal-subtitle">Please provide feedback for the researcher</p>
            <textarea
              className="feedback-textarea"
              placeholder="Describe the issues found in the data..."
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              rows={5}
            />
            <div className="modal-actions">
              <button
                className="btn-cancel"
                onClick={() => setShowFeedbackModal(false)}
              >
                Cancel
              </button>
              <button
                className="btn-submit-reject"
                onClick={handleSubmitFeedback}
              >
                Submit Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PendingReviews;