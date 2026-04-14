import React from 'react';
import './ApprovedDownloads.css';
import { Download, FileSpreadsheet } from 'lucide-react';

interface ApprovedFile {
  extraction_id: number;
  pdf_filename: string;
  approved_at: string;
  excel_path: string;
}

interface ApprovedDownloadsProps {
  files: ApprovedFile[];
  onDownload: (extractionId: number, filename: string) => void;
}

const ApprovedDownloads: React.FC<ApprovedDownloadsProps> = ({ files, onDownload }) => {
  return (
    <div className="approved-downloads-container">
      <h2 className="section-title">Approved Extractions</h2>

      {files.length === 0 ? (
        <div className="empty-state">
          <FileSpreadsheet size={64} className="empty-icon" />
          <h3>No approved files yet</h3>
          <p>Your uploaded files will appear here once approved by a doctor.</p>
        </div>
      ) : (
        <div className="approved-files-grid">
          {files.map((file) => (
            <div key={file.extraction_id} className="approved-file-card">
              <div className="file-header">
                <FileSpreadsheet size={32} className="file-icon" />
                <span className="badge-approved">Approved</span>
              </div>
              
              <div className="file-details">
                <h3 className="file-title">{file.pdf_filename.replace('.pdf', '')}</h3>
                <p className="approved-date">
                  ✓ {new Date(file.approved_at).toLocaleDateString()}
                </p>
              </div>

              <button
                onClick={() => onDownload(file.extraction_id, file.pdf_filename)}
                className="btn-download-file"
              >
                <Download size={18} />
                Download Excel
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ApprovedDownloads;