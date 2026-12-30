import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CloudUpload,
  FileImage,
  Folder as FolderIcon,
  FolderPlus,
  Upload,
  X,
  ChevronDown,
  Gauge,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/Toast';
import { useUpload } from '../components/UploadContext';
import { type Folder, type UserPlanResponse, FOLDER_COLORS } from '../types';
import { buildFolderPathOptions } from '../utils/folders';

export default function UploadPage() {
  const { apiFetch } = useAuth();
  const { toast } = useToast();
  const { upload, jobs, removeJob, lastUploadTime } = useUpload();
  const [searchParams] = useSearchParams();
  const [dragging, setDragging] = useState(false);
  const [planData, setPlanData] = useState<UserPlanResponse | null>(null);

  // Folder picker state
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(
    () => searchParams.get('folderId') || ''
  );
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState(FOLDER_COLORS[0]);
  const [creatingFolder, setCreatingFolder] = useState(false);

  const fetchFolders = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/folders');
      if (res.ok) {
        const data = await res.json();
        setFolders(data.folders || []);
      }
    } catch {
      // ignore — user can still upload unfiled
    }
  }, [apiFetch]);

  const fetchPlan = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/users/plan');
      if (res.ok) {
        const data: UserPlanResponse = await res.json();
        setPlanData(data);
      }
    } catch {
      // ignore — quota strip is informational
    }
  }, [apiFetch]);

  useEffect(() => {
    fetchFolders();
  }, [fetchFolders]);

  useEffect(() => {
    fetchPlan();
  }, [fetchPlan, lastUploadTime]);

  const folderOptions = useMemo(() => buildFolderPathOptions(folders), [folders]);

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setCreatingFolder(true);
    try {
      const res = await apiFetch('/api/v1/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newFolderName.trim(),
          color: newFolderColor,
          parentId: selectedFolderId || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || 'Failed to create folder', 'error');
        return;
      }
      setFolders((prev) => [...prev, data]);
      setSelectedFolderId(data._id);
      setNewFolderName('');
      setShowNewFolder(false);
      toast(`Folder "${data.name}" created`, 'success');
      fetchPlan();
    } catch {
      toast('Failed to create folder', 'error');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleFile = useCallback(
    (file: File) => {
      upload(file, selectedFolderId || null);
    },
    [upload, selectedFolderId]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const files = Array.from(e.dataTransfer.files).filter((f) =>
        f.type.startsWith('image/')
      );
      files.forEach(handleFile);
    },
    [handleFile]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragging(false);
  }, []);

  const recentJobs = jobs.slice(-5).reverse();

  return (
    <div className="flex flex-col p-4 sm:p-6 lg:p-8 gap-5 sm:gap-6">
      <div>
        <h1 className="font-heading text-xl sm:text-2xl font-bold text-text-primary">
          Upload Bill
        </h1>
        <span className="text-[12px] sm:text-[13px] text-text-secondary">
          Upload a bill image and AI will extract the details — uploads continue in the background
        </span>
      </div>

      {/* Live Plan & Quota Strip */}
      {planData && (() => {
        const q = planData.quota;
        const pct = q.isUnlimitedUploads || q.effectiveDailyLimit <= 0
          ? 0
          : Math.min(100, Math.round((q.todayUploadCount / q.effectiveDailyLimit) * 100));
        const limitReached = !q.isUnlimitedUploads && q.remainingUploadsToday === 0;
        const barColor = limitReached ? 'bg-danger' : pct >= 75 ? 'bg-warning' : 'bg-primary';
        return (
          <div className="flex flex-col gap-2">
            {planData.maintenanceMode && !planData.isStaff && (
              <div className="flex items-start gap-2 px-4 py-2.5 rounded-xl bg-warning/10 border border-warning/30 text-xs text-text-primary">
                <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                <span>{planData.maintenanceMessage || 'Maintenance mode is active. Bill uploads are temporarily paused.'}</span>
              </div>
            )}
            <div className="bg-bg-card rounded-xl border border-border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <Gauge className={`w-4 h-4 shrink-0 ${limitReached ? 'text-danger' : 'text-primary'}`} />
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/15 text-primary shrink-0">
                  {planData.currentPlan.name}
                </span>
                <span className="text-xs text-text-secondary truncate">
                  {q.isUnlimitedUploads
                    ? `${q.todayUploadCount} today · Unlimited`
                    : `${q.todayUploadCount} / ${q.effectiveDailyLimit} uploads today`}
                </span>
                {!q.isUnlimitedUploads && (
                  <div className="hidden sm:block flex-1 max-w-[160px] h-1.5 rounded-full bg-border overflow-hidden">
                    <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                  </div>
                )}
              </div>
              <Link
                to="/settings?tab=plan"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary-dark shrink-0"
              >
                Plan & Quota
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {limitReached && (
              <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-danger/10 border border-danger/30 text-xs text-danger">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Daily upload limit reached — resets at 00:00 UTC</span>
              </div>
            )}
          </div>
        );
      })()}

      {/* Save to Folder Picker */}
      <div className="bg-bg-card rounded-xl border border-border p-4 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2 text-[13px] font-medium text-text-primary shrink-0">
            <FolderIcon className="w-4 h-4 text-primary" />
            <span>Save to folder:</span>
          </div>
          <div className="relative flex-1 min-w-0 sm:max-w-[340px]">
            <select
              value={selectedFolderId}
              onChange={(e) => setSelectedFolderId(e.target.value)}
              aria-label="Destination folder"
              className="w-full h-10 px-3 pr-8 bg-bg rounded-lg border border-border text-[13px] text-text-primary outline-none focus:border-primary appearance-none cursor-pointer"
            >
              <option value="">No folder (Unfiled)</option>
              {folderOptions.map((opt) => (
                <option key={opt._id} value={opt._id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-text-muted absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          <button
            type="button"
            onClick={() => setShowNewFolder((prev) => !prev)}
            className="flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-lg border border-border bg-bg text-[13px] font-medium text-text-primary hover:border-primary hover:text-primary transition-colors self-start sm:self-auto"
          >
            <FolderPlus className="w-4 h-4" />
            <span>{selectedFolderId ? 'New Subfolder' : 'New Folder'}</span>
          </button>
        </div>

        {showNewFolder && (
          <form onSubmit={handleCreateFolder} className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2 border-t border-border">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder={selectedFolderId ? 'Subfolder name...' : 'Folder name (e.g. Home Utilities)...'}
              maxLength={80}
              className="flex-1 h-9 px-3 bg-bg rounded-lg border border-border text-[13px] text-text-primary placeholder:text-text-muted outline-none focus:border-primary"
              required
              autoFocus
            />
            <div className="flex items-center gap-1.5">
              {FOLDER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewFolderColor(c)}
                  aria-label={`Color ${c}`}
                  className={`w-6 h-6 rounded-full transition-transform ${
                    newFolderColor === c ? 'ring-2 ring-offset-2 ring-primary ring-offset-bg-card scale-110' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={creatingFolder || !newFolderName.trim()}
                className="h-9 px-4 bg-primary rounded-lg text-[12px] font-semibold text-white disabled:opacity-50"
              >
                {creatingFolder ? 'Creating...' : 'Create'}
              </button>
              <button
                type="button"
                onClick={() => setShowNewFolder(false)}
                className="h-9 px-3 rounded-lg border border-border text-[12px] text-text-secondary hover:bg-bg"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="flex flex-col lg:flex-row gap-5 sm:gap-6 flex-1">
        {/* Drop Zone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => document.getElementById('file-input')?.click()}
          className={`flex flex-col items-center justify-center flex-1 rounded-2xl border-2 border-dashed gap-3 sm:gap-4 cursor-pointer transition-colors ${
            dragging
              ? 'border-primary bg-primary/5'
              : 'border-primary-light bg-bg-card hover:bg-bg'
          } ${dragging ? 'py-12 sm:py-16' : 'py-10 sm:py-16'}`}
        >
          <CloudUpload className={`w-12 h-12 sm:w-14 sm:h-14 ${dragging ? 'text-primary' : 'text-primary-light'}`} />
          <span className="font-heading text-base sm:text-lg font-semibold text-text-primary text-center px-4">
            Drag & drop your bill images here
          </span>
          <span className="text-[12px] sm:text-[13px] text-text-secondary text-center px-4">
            Supports JPG, PNG, WebP · Max 10MB each · Upload multiple files
          </span>
          <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] text-text-muted">
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" /></svg>
            Drag & drop anywhere above, or click "Browse Files" to select
          </span>
          <div className="flex items-center gap-2 h-10 sm:h-11 px-5 rounded-lg border border-primary bg-bg-card">
            <FileImage className="w-4 h-4 text-primary" />
            <span className="text-[13px] font-medium text-primary">
              Browse Files
            </span>
          </div>
          <span className="text-[11px] text-text-muted">
            English & Myanmar (Burmese) text supported
          </span>
          <input
            id="file-input"
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              files.forEach(handleFile);
              e.target.value = '';
            }}
          />
        </div>

        {/* Recent Uploads + Tips — stacks below on mobile & tablet */}
        <div className="w-full lg:w-[380px] xl:w-[420px] flex flex-col gap-4 sm:gap-5 shrink-0">
          <div className="bg-bg-card rounded-xl border border-border p-4 sm:p-5 flex flex-col gap-3 sm:gap-4">
            <span className="font-heading text-[14px] sm:text-[15px] font-semibold text-text-primary">
              Recent Uploads
            </span>
            {recentJobs.length === 0 ? (
              <div className="flex flex-col items-center py-6 sm:py-8 text-text-muted">
                <Upload className="w-8 h-8 mb-2" />
                <span className="text-sm">No uploads yet</span>
                <span className="text-[11px] mt-1">Drop an image to get started</span>
              </div>
            ) : (
              <div className="flex flex-col gap-2 sm:gap-2.5">
                {recentJobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex items-center gap-3 p-2.5 sm:p-3 bg-bg rounded-lg"
                  >
                    {job.preview ? (
                      <img
                        src={job.preview}
                        alt={job.fileName}
                        className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-bg-card border border-border flex items-center justify-center shrink-0">
                        <FileImage className="w-4 h-4 text-text-muted" />
                      </div>
                    )}
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="text-[12px] sm:text-[13px] font-medium text-text-primary truncate">
                        {job.fileName}
                      </span>
                      <span className="text-[10px] sm:text-[11px] text-text-secondary">
                        {job.stage === 'uploading' && 'Uploading...'}
                        {job.stage === 'ocr' && 'Extracting text...'}
                        {job.stage === 'ai' && 'Classifying...'}
                        {job.stage === 'done' && (
                          <span className="text-success">✓ Bill created</span>
                        )}
                        {job.stage === 'error' && (
                          <span className="text-danger">✗ {job.error}</span>
                        )}
                      </span>
                    </div>
                    {(job.stage === 'uploading' || job.stage === 'ocr' || job.stage === 'ai') && (
                      <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin shrink-0" />
                    )}
                    {job.stage === 'done' && (
                      <div className="w-6 h-6 rounded-full bg-success/15 flex items-center justify-center shrink-0">
                        <svg className="w-3.5 h-3.5 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                    )}
                    <button
                      onClick={() => removeJob(job.id)}
                      className="w-7 h-7 sm:w-6 sm:h-6 flex items-center justify-center rounded-full hover:bg-bg-card transition-colors shrink-0"
                    >
                      <X className="w-3.5 h-3.5 text-text-muted" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tips */}
          <div className="bg-bg-card rounded-xl border border-border p-4 sm:p-5 flex flex-col gap-3">
            <span className="font-heading text-[14px] sm:text-[15px] font-semibold text-text-primary">
              Tips
            </span>
            <div className="flex flex-col gap-2">
              {[
                'Pick a folder above to auto-organize uploaded bills',
                'Upload multiple bills at once — they process in parallel',
                'Navigate away freely — uploads continue in the background',
              ].map((tip, i) => (
                <div key={i} className="flex items-start gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  <span className="text-[11px] sm:text-[12px] text-text-secondary">{tip}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
