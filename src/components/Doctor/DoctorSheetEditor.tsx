import React, { useEffect, useState, useRef, useCallback } from 'react';
import { FileSpreadsheet, CheckCircle2, XCircle, Save } from 'lucide-react';

const API_BASE = 'http://localhost:8000';

interface SheetRow {
  [key: string]: string | number | null | undefined;
}

const DoctorSheetEditor: React.FC = () => {
  const extractionId = window.location.pathname.split('/').pop() || '';
  const [data, setData] = useState<SheetRow[]>([]);
  const [originalData, setOriginalData] = useState<SheetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [pdfName, setPdfName] = useState('');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: string } | null>(null);
  
  // Column width state
  const [colWidths, setColWidths] = useState<{ [key: string]: number }>({});
  const [resizingCol, setResizingCol] = useState<string | null>(null);
  
  const resizeStartX = useRef<number>(0);
  const resizeStartWidth = useRef<number>(0);
  const resizeCol = useRef<string | null>(null);
  const gridContainerRef = useRef<HTMLDivElement>(null);

  // Load sheet data
  const loadSheetData = useCallback(async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('access_token');
      
      const response = await fetch(`${API_BASE}/api/doctor/sheet/${extractionId}`, {
        headers: { 
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
      });
      
      if (!response.ok) throw new Error('Failed to load sheet data');
      
      const result = await response.json();
      
      setPdfName(result.pdf_filename || 'Untitled');
      const rows: SheetRow[] = result.rows || [];
      setData(rows);
      setOriginalData(JSON.parse(JSON.stringify(rows)));
      
      // Load saved column widths
      const savedWidths = localStorage.getItem(`sheet_widths_${extractionId}`);
      if (savedWidths) {
        setColWidths(JSON.parse(savedWidths));
      } else if (rows.length > 0) {
        // Set default widths based on content
        const defaultWidths: { [key: string]: number } = {};
        Object.keys(rows[0]).forEach(key => {
          // Find max content length in this column
          let maxLength = key.length;
          rows.forEach((row: SheetRow) => {
            const val = row[key];
            if (val) {
              maxLength = Math.max(maxLength, String(val).length);
            }
          });
          // Set width based on content (min 120, max 400)
          defaultWidths[key] = Math.min(400, Math.max(120, maxLength * 8));
        });
        setColWidths(defaultWidths);
      }
      
    } catch (error) {
      console.error('Error loading sheet:', error);
      setError('Failed to load sheet data');
    } finally {
      setLoading(false);
    }
  }, [extractionId]);

  // Save sheet data
  const saveSheet = useCallback(async (updatedData: SheetRow[]) => {
    if (!extractionId) return;
    
    setSaving(true);
    
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(`${API_BASE}/api/doctor/sheet/${extractionId}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ rows: updatedData }),
      });
      
      if (response.ok) {
        setOriginalData(JSON.parse(JSON.stringify(updatedData)));
        setLastSaved(new Date().toLocaleTimeString());
        const statusEl = document.getElementById('saveStatus');
        if (statusEl) {
          statusEl.style.color = '#10b981';
          statusEl.textContent = '✓ Saved';
          setTimeout(() => {
            if (statusEl) statusEl.textContent = 'All changes saved';
          }, 2000);
        }
      }
    } catch (error) {
      console.error('Save error:', error);
      const statusEl = document.getElementById('saveStatus');
      if (statusEl) {
        statusEl.style.color = '#ef4444';
        statusEl.textContent = '✗ Save failed';
      }
    } finally {
      setSaving(false);
    }
  }, [extractionId]);

  useEffect(() => {
    if (extractionId && extractionId !== 'sheet') {
      loadSheetData();
    } else {
      setError('Invalid extraction ID');
      setLoading(false);
    }
  }, [extractionId, loadSheetData]);

  // Auto-save on data change
  const saveTimeoutRef = useRef<NodeJS.Timeout>();
  useEffect(() => {
    if (originalData.length > 0 && JSON.stringify(data) !== JSON.stringify(originalData)) {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = setTimeout(() => {
        saveSheet(data);
      }, 1000);
    }
    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [data, originalData, saveSheet]);

  // Ctrl+S handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        saveSheet(data);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [data, saveSheet]);

  // Resize handlers
  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!resizeCol.current) return;
    
    const delta = e.clientX - resizeStartX.current;
    const newWidth = Math.max(80, Math.min(600, resizeStartWidth.current + delta));
    
    setColWidths(prev => ({
      ...prev,
      [resizeCol.current!]: newWidth
    }));
  }, []);

  const handleMouseUp = useCallback(() => {
    if (resizeCol.current) {
      // Save widths to localStorage
      localStorage.setItem(`sheet_widths_${extractionId}`, JSON.stringify(colWidths));
    }
    setResizingCol(null);
    resizeCol.current = null;
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
  }, [extractionId, colWidths, handleMouseMove]);

  const startResize = (col: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    
    resizeCol.current = col;
    resizeStartX.current = e.clientX;
    resizeStartWidth.current = colWidths[col] || 180;
    setResizingCol(col);
    
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleCellChange = (rowIndex: number, colKey: string, value: string) => {
    const updatedData = [...data];
    updatedData[rowIndex] = { ...updatedData[rowIndex], [colKey]: value };
    setData(updatedData);
    setSelectedCell({ row: rowIndex, col: colKey });
  };

  const handleDownload = async () => {
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(`${API_BASE}/api/doctor/download_excel/${extractionId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      
      if (!response.ok) throw new Error('Download failed');
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${pdfName.replace('.pdf', '')}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      alert('Failed to download Excel');
    }
  };

  const handleApprove = async () => {
    try {
      await saveSheet(data);
      
      const token = localStorage.getItem('access_token');
      const response = await fetch(`${API_BASE}/api/doctor/approve/${extractionId}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ comment: comment || '' }),
      });
      
      if (response.ok) {
        alert('Successfully approved!');
        window.close();
      } else {
        throw new Error('Approve failed');
      }
    } catch (error) {
      alert('Failed to approve');
    }
  };

  const handleReject = async () => {
    if (!comment.trim()) {
      alert('Please provide a comment for rejection');
      return;
    }
    
    try {
      await saveSheet(data);
      
      const token = localStorage.getItem('access_token');
      const response = await fetch(`${API_BASE}/api/doctor/reject/${extractionId}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ comment }),
      });
      
      if (response.ok) {
        alert('Successfully rejected!');
        window.close();
      } else {
        throw new Error('Reject failed');
      }
    } catch (error) {
      alert('Failed to reject');
    }
  };

  const getColumns = (): string[] => {
    if (data.length === 0) return [];
    return Object.keys(data[0]);
  };

  const formatHeader = (key: string): string => {
    return key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  const hasChanges = JSON.stringify(data) !== JSON.stringify(originalData);

  const getCellValue = (value: string | number | null | undefined): string => {
    if (value === null || value === undefined) return '';
    return String(value);
  };

  const columns = getColumns();

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', flexDirection: 'column', gap: '16px', background: '#f0f2f5' }}>
        <div style={{ width: '50px', height: '50px', border: '4px solid #e0e0e0', borderTopColor: '#4f46e5', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        <p style={{ color: '#666' }}>Loading spreadsheet...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', flexDirection: 'column', gap: '16px' }}>
        <div style={{ color: '#dc2626', fontSize: '48px' }}>⚠️</div>
        <h3>Error Loading Sheet</h3>
        <p>{error}</p>
        <button onClick={() => window.close()} style={{ padding: '8px 20px', background: '#4f46e5', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer' }}>
          Close Window
        </button>
      </div>
    );
  }

  return (
    <div style={{ 
      display: 'flex', 
      flexDirection: 'column', 
      height: '100vh',
      backgroundColor: '#f0f2f5',
      fontFamily: 'Segoe UI, -apple-system, BlinkMacSystemFont, Roboto, sans-serif'
    }}>
      {/* Header */}
      <div style={{ 
        background: '#2c3e50', 
        color: 'white', 
        padding: '12px 24px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottom: '1px solid #1a2632',
        flexShrink: 0
      }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 500 }}>📊 {pdfName}</h1>
          <div style={{ fontSize: '11px', marginTop: '4px', color: '#bdc3c7' }}>
            <span id="saveStatus">
              {hasChanges ? 'Unsaved changes' : 'All changes saved'}
            </span>
            {lastSaved && <span> • Last saved: {lastSaved}</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button
            onClick={() => saveSheet(data)}
            disabled={!hasChanges || saving}
            style={{
              padding: '8px 20px',
              backgroundColor: '#3b82f6',
              color: 'white',
              border: 'none',
              borderRadius: '6px',
              cursor: hasChanges ? 'pointer' : 'default',
              opacity: hasChanges ? 1 : 0.6,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
              fontWeight: 500
            }}
          >
            <Save size={16} />
            {saving ? 'Saving...' : 'Save (Ctrl+S)'}
          </button>
          <button
            onClick={handleDownload}
            style={{
              padding: '8px 20px',
              backgroundColor: '#10b981',
              color: 'white',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
              fontWeight: 500
            }}
          >
            <FileSpreadsheet size={16} />
            Download Excel
          </button>
        </div>
      </div>

      {/* Spreadsheet Grid */}
      <div 
        ref={gridContainerRef}
        style={{ 
          flex: 1, 
          overflow: 'auto', 
          padding: '20px',
          position: 'relative'
        }}
      >
        <div style={{ 
          background: 'white',
          borderRadius: '4px',
          boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
          border: '1px solid #ddd',
          minWidth: 'fit-content'
        }}>
          {/* Header Row */}
          <div style={{ 
            display: 'flex', 
            backgroundColor: '#f5f5f5', 
            borderBottom: '1px solid #ddd',
            position: 'sticky',
            top: 0,
            zIndex: 10
          }}>
            {/* Row number header */}
            <div style={{ 
              width: '50px', 
              padding: '10px 8px', 
              textAlign: 'center', 
              fontWeight: 600,
              borderRight: '1px solid #ddd',
              backgroundColor: '#fafafa',
              flexShrink: 0
            }}>
              #
            </div>
            {/* Column headers */}
            {columns.map((col) => (
              <div 
                key={col} 
                style={{ 
                  width: colWidths[col] || 180,
                  padding: '10px 12px',
                  fontWeight: 600,
                  borderRight: '1px solid #ddd',
                  backgroundColor: '#fafafa',
                  position: 'relative',
                  userSelect: 'none',
                  flexShrink: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {formatHeader(col)}
                {/* Resize handle */}
                <div
                  onMouseDown={(e) => startResize(col, e)}
                  style={{
                    position: 'absolute',
                    right: '-5px',
                    top: 0,
                    width: '10px',
                    height: '100%',
                    cursor: 'col-resize',
                    zIndex: 20,
                    backgroundColor: resizingCol === col ? '#4f46e5' : 'transparent'
                  }}
                  onMouseEnter={(e) => {
                    if (resizingCol !== col) {
                      e.currentTarget.style.backgroundColor = '#cbd5e1';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (resizingCol !== col) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }
                  }}
                />
              </div>
            ))}
          </div>

          {/* Data Rows */}
          {data.map((row, rowIndex) => (
            <div key={rowIndex} style={{ display: 'flex', borderBottom: '1px solid #eee' }}>
              {/* Row number */}
              <div style={{ 
                width: '50px', 
                padding: '8px', 
                textAlign: 'center', 
                backgroundColor: '#fafafa',
                borderRight: '1px solid #ddd',
                color: '#666',
                fontWeight: 500,
                fontSize: '12px',
                flexShrink: 0
              }}>
                {rowIndex + 1}
              </div>
              {/* Cell values */}
              {columns.map((col) => (
                <div 
                  key={col} 
                  style={{ 
                    width: colWidths[col] || 180,
                    padding: '4px',
                    borderRight: '1px solid #eee',
                    backgroundColor: selectedCell?.row === rowIndex && selectedCell?.col === col ? '#e8f0fe' : 'white',
                    flexShrink: 0
                  }}
                >
                  <textarea
                    value={getCellValue(row[col])}
                    onChange={(e) => handleCellChange(rowIndex, col, e.target.value)}
                    onFocus={() => setSelectedCell({ row: rowIndex, col: col })}
                    onBlur={() => setSelectedCell(null)}
                    rows={1}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      border: 'none',
                      fontSize: '13px',
                      fontFamily: 'inherit',
                      backgroundColor: 'transparent',
                      outline: 'none',
                      borderRadius: '2px',
                      resize: 'vertical',
                      overflow: 'auto',
                      minHeight: '34px'
                    }}
                  />
                </div>
              ))}
            </div>
          ))}

          {data.length === 0 && (
            <div style={{ textAlign: 'center', padding: '60px', color: '#999' }}>
              No data available in this sheet
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div style={{ 
        padding: '16px 24px', 
        background: '#f9fafb', 
        borderTop: '1px solid #ddd',
        display: 'flex',
        gap: '20px',
        alignItems: 'flex-start',
        flexShrink: 0
      }}>
        <div style={{ flex: 2 }}>
          <label style={{ fontSize: '12px', color: '#666', marginBottom: '5px', display: 'block' }}>
            Doctor Comment <span style={{ color: '#999' }}>(Optional for approve, required for reject)</span>
          </label>
          <textarea
            placeholder="Add your comments here..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            style={{
              width: '100%',
              padding: '10px',
              borderRadius: '6px',
              border: '1px solid #ddd',
              resize: 'vertical',
              fontFamily: 'inherit',
              fontSize: '13px'
            }}
          />
        </div>
        <div style={{ flex: 1, display: 'flex', gap: '12px', alignItems: 'flex-end' }}>
          <button
            onClick={handleApprove}
            style={{
              flex: 1,
              padding: '10px 20px',
              backgroundColor: '#22c55e',
              color: 'white',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              fontSize: '14px'
            }}
          >
            <CheckCircle2 size={18} />
            Approve
          </button>
          <button
            onClick={handleReject}
            style={{
              flex: 1,
              padding: '10px 20px',
              backgroundColor: '#ef4444',
              color: 'white',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              fontSize: '14px'
            }}
          >
            <XCircle size={18} />
            Reject
          </button>
        </div>
      </div>
    </div>
  );
};

export default DoctorSheetEditor;