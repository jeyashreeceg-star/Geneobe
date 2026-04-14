import React from 'react';
import './DoctorReviews.css';
import { CheckCircle2, XCircle } from 'lucide-react';

interface CompletedReview {
  extraction_id: number;
  pdf_filename: string;
  status: 'approved' | 'rejected';
  reviewed_at: string;
  feedback?: string;
}

interface CompletedReviewsProps {
  reviews: CompletedReview[];
}

const CompletedReviews: React.FC<CompletedReviewsProps> = ({ reviews }) => {
  return (
    <div className="reviews-container">
      {reviews.length === 0 ? (
        <div className="empty-state">
          <p>No completed reviews yet</p>
        </div>
      ) : (
        <div className="reviews-grid">
          {reviews.map((review) => (
            <div
              key={review.extraction_id}
              className={`review-card completed ${review.status}`}
            >
              <div className="review-header">
                <h3 className="review-filename">{review.pdf_filename}</h3>
                <span className={`review-status ${review.status}`}>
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
                </span>
              </div>

              <div className="review-info">
                <p><strong>Reviewed:</strong> {new Date(review.reviewed_at).toLocaleDateString()}</p>
                {review.feedback && (
                  <div className="feedback-box">
                    <strong>Feedback:</strong>
                    <p>{review.feedback}</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default CompletedReviews;