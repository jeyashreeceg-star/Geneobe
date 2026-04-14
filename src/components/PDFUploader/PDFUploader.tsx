import React, { useRef, useState } from 'react';
import './PDFUploader.css';
import { FileText, Zap, X, Plus } from 'lucide-react';

interface PDFUploaderProps {
  onFilesUpload: (files: File[], extractionId: number) => void;
}

interface SelectedFileWithId {
  file: File;
  id: string;
}

const PDFUploader: React.FC<PDFUploaderProps> = ({ onFilesUpload }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<SelectedFileWithId[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [uploadProgress, setUploadProgress] = useState<{ [key: string]: number }>({});

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(e.type !== 'dragleave');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files) {
      const files = Array.from(e.dataTransfer.files).filter(
        (file) => file.type === 'application/pdf'
      );
      addFiles(files);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files).filter(
        (file) => file.type === 'application/pdf'
      );
      addFiles(files);
    }
  };

  const addFiles = (files: File[]) => {
    const newFiles = files.map((file) => ({
      file,
      id: Math.random().toString(36).substr(2, 9),
    }));
    setSelectedFiles([...selectedFiles, ...newFiles]);
  };

  const removeFile = (id: string) => {
    setSelectedFiles(selectedFiles.filter((f) => f.id !== id));
  };

  const uploadFiles = async () => {
    if (selectedFiles.length === 0) {
      setMessage('Please select at least one PDF');
      return;
    }

    setIsUploading(true);
    setMessage('');

    const formData = new FormData();
    selectedFiles.forEach(({ file }) => {
      formData.append('files', file);
    });

    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch('http://localhost:8000/api/upload_multiple_pdfs', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const data = await response.json();

      if (response.ok) {
        setMessage(`✅ ${data.total_files} files uploaded successfully!`);
        
        // Auto-analyze all files
        for (const result of data.results) {
          if (result.status === 'queued') {
            setTimeout(() => analyzeFile(result.extraction_id), 500);
          }
        }

        setSelectedFiles([]);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      } else {
        setMessage(`❌ ${data.detail || 'Upload failed'}`);
      }
    } catch (error) {
      setMessage(`❌ ${error}`);
    } finally {
      setIsUploading(false);
    }
  };

  const analyzeFile = async (extractionId: number) => {
    try {
      const token = localStorage.getItem('access_token');
      await fetch(`http://localhost:8000/api/analyze_pdf/${extractionId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (error) {
      console.error('Error analyzing file:', error);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
  };

  return (
    <div className="pdf-uploader-container">
      <div
        className={`upload-zone ${dragActive ? 'active' : ''} ${
          selectedFiles.length > 0 ? 'has-files' : ''
        }`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf"
          onChange={handleChange}
          style={{ display: 'none' }}
        />

        {selectedFiles.length === 0 ? (
          <div className="upload-placeholder">
            <FileText size={64} className="upload-icon" />
            <h3>Upload PDF Files</h3>
            <p>Drag and drop multiple PDFs here or click to browse</p>
            <button
              className="btn-browse"
              onClick={() => fileInputRef.current?.click()}
              type="button"
            >
              <Plus size={20} />
              Select Files
            </button>
          </div>
        ) : (
          <div className="file-list-display">
            <h3>Selected Files ({selectedFiles.length})</h3>
            <div className="files-grid">
              {selectedFiles.map(({ file, id }) => (
                <div key={id} className="file-card">
                  <div className="file-card-header">
                    <FileText size={32} className="file-icon" />
                    <button
                      className="btn-remove"
                      onClick={() => removeFile(id)}
                      type="button"
                      disabled={isUploading}
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <div className="file-card-info">
                    <p className="file-name">{file.name}</p>
                    <p className="file-size">{formatFileSize(file.size)}</p>
                  </div>
                </div>
              ))}
            </div>

            <button
              className="btn-browse"
              onClick={() => fileInputRef.current?.click()}
              type="button"
              disabled={isUploading}
            >
              <Plus size={20} />
              Add More Files
            </button>
          </div>
        )}
      </div>

      {message && (
        <div className={`upload-message ${message.includes('✅') ? 'success' : 'error'}`}>
          {message}
        </div>
      )}

      {selectedFiles.length > 0 && (
        <button
          className="btn-upload-main"
          onClick={uploadFiles}
          disabled={isUploading}
        >
          <Zap size={20} />
          {isUploading ? `Uploading... (${selectedFiles.length} files)` : 'Upload & Analyze All'}
        </button>
      )}
    </div>
  );
};

export default PDFUploader;