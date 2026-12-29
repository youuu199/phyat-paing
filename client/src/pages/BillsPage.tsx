import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Filter,
  Download,
  Plus,
  Pencil,
  Trash2,
  Receipt,
  Zap,
  Droplets,
  Wifi,
  Smartphone,
  ShoppingBag,
  X,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Upload,
  ImageIcon,
  Folder as FolderIcon,
  FolderPlus,
  FolderOpen,
  FolderInput,
  Search,
  Check,
} from 'lucide-react';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/Toast';
import { useCurrency } from '../hooks/useCurrency';
import { onBillUpload } from '../components/UploadContext';
import { type Bill, type Folder, FOLDER_COLORS } from '../types';
import { isBillOverdue, formatBillDueDate } from '../utils/billStatus';
import {
  getChildFolders,
  getFolderBreadcrumbs,
  getDescendantFolderIds,
  buildFolderPathOptions,
} from '../utils/folders';
import { BillTableSkeleton } from '../components/ui/Skeleton';
import ImageLightbox from '../components/ui/ImageLightbox';
import useBreakpoint from '../hooks/useBreakpoint';

interface MonthEntry {
  year: number;
  month: number;
  label: string;
  count: number;
}

const CATEGORIES = ['All', 'Electricity', 'Water', 'Internet', 'Phone', 'Shopping', 'Other'];

const CATEGORY_ICONS: Record<string, React.ElementType> = {
  Electricity: Zap,
  Water: Droplets,
  Internet: Wifi,
  Phone: Smartphone,
  Shopping: ShoppingBag,
  Other: Receipt,
};

const CATEGORY_COLORS: Record<string, string> = {
  Electricity: 'bg-cat-electricity',
  Water: 'bg-cat-water',
  Internet: 'bg-cat-internet',
  Phone: 'bg-cat-phone',
  Shopping: 'bg-cat-shopping',
  Other: 'bg-cat-other',
};

interface BillFormData {
  title: string;
  amount: string;
  category: string;
  dueDate: string;
  folderId: string;
}

const emptyForm: BillFormData = {
  title: '',
  amount: '',
  category: 'Electricity',
  dueDate: '',
  folderId: '',
};

function BillFormModal({
  bill,
  folders,
  onClose,
  onSave,
  onSaveWithImage,
  isMobile,
}: {
  bill?: Bill | null;
  folders: Folder[];
  onClose: () => void;
  onSave: (data: BillFormData) => Promise<void>;
  onSaveWithImage?: (data: BillFormData, file: File) => Promise<void>;
  isMobile: boolean;
}) {
  const [form, setForm] = useState<BillFormData>(
    bill
      ? {
          title: bill.title,
          amount: String(bill.amount),
          category: bill.category,
          dueDate: bill.dueDate ? bill.dueDate.split('T')[0] : '',
          folderId: bill.folderId || '',
        }
      : emptyForm
  );
  const [saving, setSaving] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const folderOptions = useMemo(() => buildFolderPathOptions(folders), [folders]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => setImagePreview(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const removeImage = () => {
    setImageFile(null);
    setImagePreview(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.amount) return;
    setSaving(true);
    try {
      if (imageFile && onSaveWithImage) {
        await onSaveWithImage(form, imageFile);
      } else {
        await onSave(form);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`bg-bg-card rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:w-[480px] max-h-[90vh] overflow-y-auto ${
          isMobile ? 'mx-0' : ''
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="font-heading text-lg font-semibold text-text-primary">
            {bill ? 'Edit Bill' : 'New Bill'}
          </h2>
          <button
            onClick={onClose}
            className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center hover:bg-bg"
          >
            <X className="w-4 h-4 text-text-muted" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
          {bill && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-text-primary">Bill Image</label>
              {imagePreview ? (
                <div className="relative">
                  <img
                    src={imagePreview}
                    alt="Preview"
                    className="w-full h-[140px] object-cover rounded-lg border border-border"
                  />
                  <button
                    type="button"
                    onClick={removeImage}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 flex items-center justify-center hover:bg-black/80 transition-colors"
                  >
                    <X className="w-3.5 h-3.5 text-white" />
                  </button>
                  <div className="absolute bottom-2 left-2 flex items-center gap-1.5 px-2 py-1 rounded-md bg-black/60 text-white text-[11px]">
                    <ImageIcon className="w-3 h-3" />
                    New image selected
                  </div>
                </div>
              ) : bill.imageUrl ? (
                <div className="relative group">
                  <img
                    src={bill.imageUrl}
                    alt={bill.title}
                    className="w-full h-[140px] object-cover rounded-lg border border-border"
                  />
                  <label className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                    <Upload className="w-5 h-5 text-white mb-1" />
                    <span className="text-[12px] text-white font-medium">Click to replace image</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/tiff"
                      onChange={handleImageChange}
                      className="hidden"
                    />
                  </label>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center h-[140px] bg-bg rounded-lg border-2 border-dashed border-border hover:border-primary/50 cursor-pointer transition-colors">
                  <Upload className="w-6 h-6 text-text-muted mb-2" />
                  <span className="text-[13px] text-text-muted">Click to upload bill image</span>
                  <span className="text-[11px] text-text-muted/60 mt-1">JPEG, PNG, WebP up to 10MB</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/tiff"
                    onChange={handleImageChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-text-primary">Title</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Electricity Bill - June"
              className="h-11 sm:h-10 px-3 bg-bg rounded-lg border border-border text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-primary"
              required
            />
          </div>
          <div className="flex gap-4">
            <div className="flex flex-col gap-1.5 flex-1">
              <label className="text-[13px] font-medium text-text-primary">Amount (K)</label>
              <input
                type="number"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="0"
                className="h-11 sm:h-10 px-3 bg-bg rounded-lg border border-border text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-primary font-mono"
                required
                min="0"
              />
            </div>
            <div className="flex flex-col gap-1.5 flex-1">
              <label className="text-[13px] font-medium text-text-primary">Category</label>
              <div className="relative">
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="h-11 sm:h-10 px-3 bg-bg rounded-lg border border-border text-sm text-text-primary outline-none focus:border-primary w-full appearance-none"
                >
                  {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
              </div>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex flex-col gap-1.5 flex-1">
              <label className="text-[13px] font-medium text-text-primary">Due Date</label>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="h-11 sm:h-10 px-3 bg-bg rounded-lg border border-border text-sm text-text-primary outline-none focus:border-primary"
              />
            </div>
            <div className="flex flex-col gap-1.5 flex-1">
              <label className="text-[13px] font-medium text-text-primary">Folder</label>
              <div className="relative">
                <select
                  value={form.folderId}
                  onChange={(e) => setForm({ ...form, folderId: e.target.value })}
                  className="h-11 sm:h-10 px-3 pr-8 bg-bg rounded-lg border border-border text-sm text-text-primary outline-none focus:border-primary w-full appearance-none"
                >
                  <option value="">No folder (Unfiled)</option>
                  {folderOptions.map((opt) => (
                    <option key={opt._id} value={opt._id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-3 mt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 sm:h-10 px-5 rounded-lg border border-border text-[13px] text-text-secondary hover:bg-bg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !form.title.trim() || !form.amount}
              className="h-11 sm:h-10 px-6 bg-primary rounded-lg text-[13px] font-semibold text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : bill ? 'Save Changes' : 'Create Bill'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function FolderFormModal({
  folder,
  folders,
  defaultParentId,
  onClose,
  onSave,
  isMobile,
}: {
  folder?: Folder | null;
  folders: Folder[];
  defaultParentId: string | null;
  onClose: () => void;
  onSave: (data: { name: string; color: string; parentId: string | null }) => Promise<void>;
  isMobile: boolean;
}) {
  const [name, setName] = useState(folder?.name || '');
  const [color, setColor] = useState(folder?.color || FOLDER_COLORS[0]);
  const [parentId, setParentId] = useState<string>(
    folder ? folder.parentId || '' : defaultParentId || ''
  );
  const [saving, setSaving] = useState(false);

  const excludeIds = useMemo(
    () => (folder ? getDescendantFolderIds(folders, folder._id) : new Set<string>()),
    [folder, folders]
  );

  const parentOptions = useMemo(
    () => buildFolderPathOptions(folders, excludeIds),
    [folders, excludeIds]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave({ name: name.trim(), color, parentId: parentId || null });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`bg-bg-card rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:w-[440px] max-h-[90vh] overflow-y-auto ${
          isMobile ? 'mx-0' : ''
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="font-heading text-lg font-semibold text-text-primary">
            {folder ? 'Edit Folder' : defaultParentId ? 'New Subfolder' : 'New Folder'}
          </h2>
          <button
            onClick={onClose}
            className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center hover:bg-bg"
          >
            <X className="w-4 h-4 text-text-muted" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-text-primary">Folder Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Home Utilities, Office, 2026"
              maxLength={80}
              className="h-11 sm:h-10 px-3 bg-bg rounded-lg border border-border text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-primary"
              required
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-text-primary">Parent Folder</label>
            <div className="relative">
              <select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="h-11 sm:h-10 px-3 pr-8 bg-bg rounded-lg border border-border text-sm text-text-primary outline-none focus:border-primary w-full appearance-none"
              >
                <option value="">Top level (No parent)</option>
                {parentOptions.map((opt) => (
                  <option key={opt._id} value={opt._id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-[13px] font-medium text-text-primary">Color</label>
            <div className="flex items-center gap-2.5 flex-wrap">
              {FOLDER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Color ${c}`}
                  className={`w-8 h-8 rounded-full transition-transform ${
                    color === c
                      ? 'ring-2 ring-offset-2 ring-primary ring-offset-bg-card scale-110'
                      : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-3 mt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 sm:h-10 px-5 rounded-lg border border-border text-[13px] text-text-secondary hover:bg-bg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="h-11 sm:h-10 px-6 bg-primary rounded-lg text-[13px] font-semibold text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : folder ? 'Save Changes' : 'Create Folder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AddBillsToFolderModal({
  folder,
  folders,
  formatCurrency,
  apiFetch,
  onClose,
  onAdded,
  isMobile,
}: {
  folder: Folder;
  folders: Folder[];
  formatCurrency: (amount: number) => string;
  apiFetch: (path: string, options?: RequestInit) => Promise<Response>;
  onClose: () => void;
  onAdded: () => Promise<void>;
  isMobile: boolean;
}) {
  const [candidates, setCandidates] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  const folderNameMap = useMemo(
    () => new Map(folders.map((f) => [f._id, f.name])),
    [folders]
  );

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch('/api/v1/bills?limit=100&skip=0');
        if (res.ok) {
          const data = await res.json();
          const allBills: Bill[] = data.bills || data || [];
          setCandidates(allBills.filter((b) => (b.folderId || null) !== folder._id));
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [apiFetch, folder._id]);

  const filtered = candidates.filter((b) =>
    b.title.toLowerCase().includes(search.toLowerCase())
    || b.category.toLowerCase().includes(search.toLowerCase())
  );

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = async () => {
    if (selectedIds.size === 0) return;
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/v1/folders/${folder._id}/bills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ billIds: Array.from(selectedIds) }),
      });
      if (res.ok) {
        await onAdded();
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`bg-bg-card rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:w-[520px] max-h-[85vh] flex flex-col ${
          isMobile ? 'mx-0' : ''
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div className="flex items-center gap-2.5 min-w-0">
            <FolderIcon className="w-5 h-5 shrink-0" style={{ color: folder.color }} />
            <h2 className="font-heading text-lg font-semibold text-text-primary truncate">
              Add bills to {folder.name}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center hover:bg-bg shrink-0"
          >
            <X className="w-4 h-4 text-text-muted" />
          </button>
        </div>

        <div className="p-4 border-b border-border">
          <div className="flex items-center gap-2 h-10 px-3 bg-bg rounded-lg border border-border">
            <Search className="w-4 h-4 text-text-muted shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bills by title or category..."
              className="bg-transparent text-sm text-text-primary placeholder:text-text-muted outline-none flex-1"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2 min-h-[180px]">
          {loading ? (
            <div className="py-10 text-center text-sm text-text-muted">Loading bills...</div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-text-muted">
              No other bills available to move into this folder.
            </div>
          ) : (
            filtered.map((bill) => {
              const checked = selectedIds.has(bill._id);
              const currentFolderName = bill.folderId ? folderNameMap.get(bill.folderId) : null;
              return (
                <button
                  key={bill._id}
                  type="button"
                  onClick={() => toggleId(bill._id)}
                  className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${
                    checked
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-bg hover:border-primary/40'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      checked
                        ? 'bg-primary border-primary text-white'
                        : 'border-border bg-bg-card'
                    }`}
                  >
                    {checked && <Check className="w-3.5 h-3.5" />}
                  </div>
                  <div className="flex flex-col flex-1 min-w-0">
                    <span className="text-[13px] font-medium text-text-primary truncate">
                      {bill.title}
                    </span>
                    <span className="text-[11px] text-text-secondary truncate">
                      {bill.category}
                      {currentFolderName ? ` · Currently in ${currentFolderName}` : ' · Unfiled'}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-text-primary shrink-0">
                    {formatCurrency(bill.amount)}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between p-4 border-t border-border gap-3">
          <span className="text-xs text-text-secondary">
            {selectedIds.size} selected
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-lg border border-border text-[13px] text-text-secondary hover:bg-bg"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || selectedIds.size === 0}
              className="h-10 px-5 bg-primary rounded-lg text-[13px] font-semibold text-white disabled:opacity-50"
            >
              {submitting ? 'Adding...' : `Add (${selectedIds.size})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function FilterDropdown({
  selected,
  onSelect,
  onClose,
}: {
  selected: string;
  onSelect: (cat: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute right-0 top-12 w-[200px] bg-bg-card rounded-xl border border-border shadow-lg z-50 p-2">
      {CATEGORIES.map((cat) => (
        <button
          key={cat}
          onClick={() => { onSelect(cat); onClose(); }}
          className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[13px] transition-colors ${
            selected === cat ? 'bg-primary/10 text-primary font-medium' : 'text-text-secondary hover:bg-bg'
          }`}
        >
          {selected === cat && <div className="w-1.5 h-1.5 rounded-full bg-primary" />}
          {cat}
        </button>
      ))}
    </div>
  );
}

export default function BillsPage() {
  const { apiFetch } = useAuth();
  const { toast } = useToast();
  const { format: formatCurrency } = useCurrency();
  const navigate = useNavigate();
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';

  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null);
  const [showFilter, setShowFilter] = useState(false);
  const [filterCategory, setFilterCategory] = useState('All');
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Nested folders state
  const [folders, setFolders] = useState<Folder[]>([]);
  const [unfiledCount, setUnfiledCount] = useState(0);
  // 'all' | 'unfiled' | <folderId>
  const [folderView, setFolderView] = useState<string>('all');
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [newFolderParentId, setNewFolderParentId] = useState<string | null>(null);
  const [deletingFolderId, setDeletingFolderId] = useState<string | null>(null);
  const [showAddBillsModal, setShowAddBillsModal] = useState(false);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(new Set());
  const [mobileTreeOpen, setMobileTreeOpen] = useState(false);
  const hasAutoExpandedRef = useRef(false);

  // Month navigation (used in 'all' view)
  const [months, setMonths] = useState<MonthEntry[]>([]);
  const [monthsLoaded, setMonthsLoaded] = useState(false);
  const [selectedMonthIndex, setSelectedMonthIndex] = useState(0);
  const [showMonthDropdown, setShowMonthDropdown] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const isSpecificFolder = folderView !== 'all' && folderView !== 'unfiled';
  const currentFolder = useMemo(
    () => (isSpecificFolder ? folders.find((f) => f._id === folderView) || null : null),
    [folders, folderView, isSpecificFolder]
  );
  const breadcrumbs = useMemo(
    () => (isSpecificFolder ? getFolderBreadcrumbs(folders, folderView) : []),
    [folders, folderView, isSpecificFolder]
  );
  const visibleSubfolders = useMemo(
    () =>
      folderView === 'unfiled'
        ? []
        : getChildFolders(folders, isSpecificFolder ? folderView : null),
    [folders, folderView, isSpecificFolder]
  );
  const folderMap = useMemo(
    () => new Map(folders.map((f) => [f._id, f])),
    [folders]
  );

  const refreshFolders = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/folders');
      if (res.ok) {
        const data = await res.json();
        const fetched: Folder[] = data.folders || [];
        setFolders(fetched);
        setUnfiledCount(data.unfiledCount ?? 0);
        if (!hasAutoExpandedRef.current && fetched.length > 0) {
          hasAutoExpandedRef.current = true;
          setExpandedFolderIds(
            new Set(fetched.filter((f) => !f.parentId && f.subfolderCount > 0).map((f) => f._id))
          );
        }
      }
    } catch {
      // silent
    }
  }, [apiFetch]);

  useEffect(() => {
    if (breadcrumbs.length === 0) return;
    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const crumb of breadcrumbs) {
        if (!next.has(crumb._id)) {
          next.add(crumb._id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [breadcrumbs]);

  const toggleFolderExpand = useCallback((id: string) => {
    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const refreshMonths = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/bills/months');
      if (res.ok) {
        const data: MonthEntry[] = await res.json();
        setMonths(data);
        if (data.length === 0) {
          if (folderView === 'all') {
            setBills([]);
            setHasMore(false);
            setLoading(false);
          }
          setSelectedMonthIndex(0);
        } else {
          setSelectedMonthIndex((prev) => Math.min(prev, data.length - 1));
        }
      } else if (folderView === 'all') {
        setLoading(false);
      }
    } catch {
      if (folderView === 'all') setLoading(false);
    } finally {
      setMonthsLoaded(true);
    }
  }, [apiFetch, folderView]);

  useEffect(() => {
    refreshFolders();
  }, [refreshFolders]);

  useEffect(() => {
    refreshMonths();
  }, [refreshMonths]);

  const selectedMonth = months[selectedMonthIndex];
  const selectedYear = selectedMonth?.year;
  const selectedMonthNum = selectedMonth?.month;

  // Fetch bills according to active folderView (or selected month in 'all' view)
  useEffect(() => {
    if (folderView === 'all') {
      if (monthsLoaded && months.length === 0) {
        setBills([]);
        setHasMore(false);
        setLoading(false);
        return;
      }
      if (selectedYear === undefined || selectedMonthNum === undefined) return;
      setLoading(true);
      (async () => {
        try {
          const url = `/api/v1/bills?year=${selectedYear}&month=${selectedMonthNum}&limit=20&skip=0`;
          const res = await apiFetch(url);
          if (res.ok) {
            const data = await res.json();
            setBills(data.bills || data || []);
            setHasMore(data.hasMore || false);
          }
        } catch {
          // silently fail
        } finally {
          setLoading(false);
        }
      })();
      return;
    }

    setLoading(true);
    (async () => {
      try {
        const url = `/api/v1/bills?folderId=${encodeURIComponent(folderView)}&limit=50&skip=0`;
        const res = await apiFetch(url);
        if (res.ok) {
          const data = await res.json();
          setBills(data.bills || data || []);
          setHasMore(data.hasMore || false);
        }
      } catch {
        // silently fail
      } finally {
        setLoading(false);
      }
    })();
  }, [folderView, months.length, monthsLoaded, selectedYear, selectedMonthNum, refreshTick, apiFetch]);

  // Re-fetch folders, months, and bills when a new upload completes
  useEffect(() => {
    return onBillUpload(() => {
      refreshFolders();
      refreshMonths();
      setRefreshTick((t) => t + 1);
    });
  }, [refreshFolders, refreshMonths]);

  const goToPrevMonth = () => {
    setSelectedMonthIndex((prev) => Math.min(prev + 1, months.length - 1));
  };

  const goToNextMonth = () => {
    setSelectedMonthIndex((prev) => Math.max(prev - 1, 0));
  };

  const loadMore = async () => {
    if (loadingMore) return;
    if (folderView === 'all' && !selectedMonth) return;
    setLoadingMore(true);
    try {
      const url =
        folderView === 'all'
          ? `/api/v1/bills?year=${selectedMonth!.year}&month=${selectedMonth!.month}&limit=20&skip=${bills.length}`
          : `/api/v1/bills?folderId=${encodeURIComponent(folderView)}&limit=50&skip=${bills.length}`;
      const res = await apiFetch(url);
      if (res.ok) {
        const data = await res.json();
        setBills((prev) => [...prev, ...(data.bills || [])]);
        setHasMore(data.hasMore || false);
      }
    } catch {
      // silently fail
    } finally {
      setLoadingMore(false);
    }
  };

  const totalAmount = bills.reduce((sum, b) => sum + b.amount, 0);
  const paidCount = bills.filter((b) => b.isPaid).length;

  const filteredBills = bills.filter((b) => {
    if (filterCategory === 'All') return true;
    return b.category === filterCategory;
  });

  const togglePaid = useCallback(
    async (id: string) => {
      try {
        const res = await apiFetch(`/api/v1/bills/${id}/payment`, { method: 'PATCH' });
        if (res.ok) {
          const updated = await res.json();
          setBills((prev) =>
            prev.map((b) =>
              b._id === id ? { ...b, isPaid: updated.isPaid, paidAt: updated.paidAt } : b
            )
          );
          toast(updated.isPaid ? 'Bill marked as paid! 🎉' : 'Marked as unpaid', 'success');
        }
      } catch {
        toast('Failed to update payment status', 'error');
      }
    },
    [apiFetch, toast]
  );

  const handleDelete = async (id: string) => {
    try {
      const res = await apiFetch(`/api/v1/bills/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setBills((prev) => prev.filter((b) => b._id !== id));
        refreshMonths();
        refreshFolders();
        toast('Bill deleted successfully', 'success');
      } else {
        toast('Failed to delete bill', 'error');
      }
    } catch {
      toast('Failed to delete bill', 'error');
    }
    setDeleteConfirm(null);
  };

  const handleSaveBill = async (data: BillFormData) => {
    if (editingBill) {
      const res = await apiFetch(`/api/v1/bills/${editingBill._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: data.title,
          amount: Number(data.amount),
          category: data.category,
          dueDate: data.dueDate || undefined,
          folderId: data.folderId || null,
        }),
      });
      if (res.ok) {
        const updated = await res.json();
        setBills((prev) => {
          const mapped = prev.map((b) => (b._id === editingBill._id ? { ...b, ...updated } : b));
          if (isSpecificFolder && (updated.folderId || null) !== folderView) {
            return mapped.filter((b) => b._id !== editingBill._id);
          }
          if (folderView === 'unfiled' && updated.folderId) {
            return mapped.filter((b) => b._id !== editingBill._id);
          }
          return mapped;
        });
        refreshFolders();
        toast('Bill updated successfully', 'success');
      } else {
        toast('Failed to update bill', 'error');
        throw new Error('Failed');
      }
    } else {
      toast('Use Upload page to create bills with AI', 'info');
    }
  };

  const handleSaveBillWithImage = async (data: BillFormData, file: File) => {
    if (!editingBill) return;
    const formData = new FormData();
    formData.append('image', file);
    formData.append('title', data.title);
    formData.append('amount', String(Number(data.amount)));
    formData.append('category', data.category);
    if (data.dueDate) formData.append('dueDate', data.dueDate);
    formData.append('folderId', data.folderId || '');

    const res = await apiFetch(`/api/v1/bills/${editingBill._id}`, {
      method: 'PATCH',
      body: formData,
    });
    if (res.ok) {
      const updated = await res.json();
      setBills((prev) => {
        const mapped = prev.map((b) => (b._id === editingBill._id ? { ...b, ...updated } : b));
        if (isSpecificFolder && (updated.folderId || null) !== folderView) {
          return mapped.filter((b) => b._id !== editingBill._id);
        }
        if (folderView === 'unfiled' && updated.folderId) {
          return mapped.filter((b) => b._id !== editingBill._id);
        }
        return mapped;
      });
      refreshFolders();
      toast('Bill updated successfully', 'success');
    } else {
      toast('Failed to update bill', 'error');
      throw new Error('Failed');
    }
  };

  const handleSaveFolder = async (data: {
    name: string;
    color: string;
    parentId: string | null;
  }) => {
    if (editingFolder) {
      const res = await apiFetch(`/api/v1/folders/${editingFolder._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to update folder', 'error');
        throw new Error(body.error || 'Failed');
      }
      await refreshFolders();
      toast(`Folder "${body.name}" updated`, 'success');
    } else {
      const res = await apiFetch('/api/v1/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to create folder', 'error');
        throw new Error(body.error || 'Failed');
      }
      if (data.parentId) {
        setExpandedFolderIds((prev) => {
          const next = new Set(prev);
          next.add(data.parentId!);
          return next;
        });
      }
      await refreshFolders();
      toast(`Folder "${body.name}" created`, 'success');
    }
  };

  const handleDeleteFolder = async (folder: Folder) => {
    try {
      const res = await apiFetch(`/api/v1/folders/${folder._id}`, { method: 'DELETE' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to delete folder', 'error');
        return;
      }
      const deletedSet = new Set<string>(body.deletedFolderIds || [folder._id]);
      if (isSpecificFolder && deletedSet.has(folderView)) {
        setFolderView(folder.parentId || 'all');
      }
      await refreshFolders();
      setRefreshTick((t) => t + 1);
      toast(
        body.unfiledBillsCount > 0
          ? `Folder deleted — ${body.unfiledBillsCount} bill(s) moved to Unfiled`
          : 'Folder deleted',
        'success'
      );
    } catch {
      toast('Failed to delete folder', 'error');
    } finally {
      setDeletingFolderId(null);
    }
  };

  const renderFolderTree = (parentId: string | null, depth = 0): React.ReactNode => {
    const nodes = getChildFolders(folders, parentId);
    return nodes.map((folder) => {
      const children = getChildFolders(folders, folder._id);
      const hasChildren = children.length > 0;
      const isExpanded = expandedFolderIds.has(folder._id);
      const isSelected = folderView === folder._id;
      const isDeleting = deletingFolderId === folder._id;

      return (
        <div key={folder._id}>
          <div
            className={`group flex items-center gap-1 pr-1.5 rounded-lg transition-colors ${
              isSelected ? 'bg-primary/15 text-primary' : 'hover:bg-bg'
            }`}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
          >
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggleFolderExpand(folder._id)}
                aria-label={isExpanded ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
                className="w-5 h-5 rounded flex items-center justify-center text-text-muted hover:text-text-primary shrink-0"
              >
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="w-5 shrink-0" />
            )}

            <button
              type="button"
              onClick={() => {
                setFolderView(folder._id);
                setMobileTreeOpen(false);
              }}
              className="flex items-center gap-2 flex-1 min-w-0 py-1.5 text-left"
            >
              {isSelected || (isExpanded && hasChildren) ? (
                <FolderOpen className="w-4 h-4 shrink-0" style={{ color: folder.color }} />
              ) : (
                <FolderIcon className="w-4 h-4 shrink-0" style={{ color: folder.color }} />
              )}
              <span
                className={`text-[13px] truncate ${
                  isSelected ? 'font-semibold text-primary' : 'text-text-primary'
                }`}
              >
                {folder.name}
              </span>
            </button>

            {isDeleting ? (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDeleteFolder(folder)}
                  title="Delete folder (bills move to Unfiled)"
                  className="h-6 px-1.5 bg-danger rounded text-[10px] font-semibold text-white"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingFolderId(null)}
                  className="h-6 px-1.5 bg-bg-card border border-border rounded text-[10px] text-text-muted"
                >
                  No
                </button>
              </div>
            ) : (
              <>
                <span className="text-[11px] text-text-muted px-1 shrink-0 group-hover:hidden">
                  {folder.billCount}
                </span>
                <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFolder(null);
                      setNewFolderParentId(folder._id);
                      setShowFolderModal(true);
                    }}
                    aria-label={`Add subfolder in ${folder.name}`}
                    title="New subfolder"
                    className="w-5 h-5 rounded flex items-center justify-center text-text-muted hover:text-primary hover:bg-bg-card"
                  >
                    <FolderPlus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFolder(folder);
                      setShowFolderModal(true);
                    }}
                    aria-label={`Edit folder ${folder.name}`}
                    title="Edit folder"
                    className="w-5 h-5 rounded flex items-center justify-center text-text-muted hover:text-primary hover:bg-bg-card"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingFolderId(folder._id)}
                    aria-label={`Delete folder ${folder.name}`}
                    title="Delete folder"
                    className="w-5 h-5 rounded flex items-center justify-center text-text-muted hover:text-danger hover:bg-bg-card"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </>
            )}
          </div>

          {hasChildren && isExpanded && renderFolderTree(folder._id, depth + 1)}
        </div>
      );
    });
  };

  const handleExportCSV = () => {
    const escapeCell = (value: unknown) => {
      const str = String(value ?? '');
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const headers = ['Title', 'Category', 'Amount', 'Due Date', 'Status'];
    const rows = filteredBills.map((b) => [
      b.title,
      b.category,
      b.amount,
      b.dueDate ? formatBillDueDate(b.dueDate) : 'No due date',
      b.isPaid ? 'Paid' : 'Unpaid',
    ]);
    const csv = [headers, ...rows].map((r) => r.map(escapeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bills-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast('CSV exported successfully', 'success');
  };

  return (
    <div className="flex flex-col p-4 sm:p-5 lg:p-7 gap-5 sm:gap-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <h1 className="font-heading text-xl sm:text-2xl font-bold text-text-primary">Bills</h1>
          <span className="text-[12px] sm:text-[13px] text-text-secondary hidden sm:block">
            Manage, organize in folders, and track your utility bills
          </span>
        </div>
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="relative">
            <button
              onClick={() => setShowFilter(!showFilter)}
              className="flex items-center gap-1.5 h-10 sm:h-[38px] px-3 sm:px-3.5 bg-bg-card rounded-lg border border-border text-text-secondary text-[13px] hover:bg-bg"
            >
              <Filter className="w-[15px] h-[15px]" />
              <span className="hidden sm:inline">{filterCategory === 'All' ? 'Filter' : filterCategory}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {showFilter && (
              <FilterDropdown
                selected={filterCategory}
                onSelect={setFilterCategory}
                onClose={() => setShowFilter(false)}
              />
            )}
          </div>
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 h-10 sm:h-[38px] px-3 sm:px-3.5 bg-bg-card rounded-lg border border-border text-text-secondary text-[13px] hover:bg-bg"
          >
            <Download className="w-[15px] h-[15px]" />
            <span className="hidden sm:inline">Export</span>
          </button>
          <button
            onClick={() =>
              navigate(isSpecificFolder ? `/upload?folderId=${folderView}` : '/upload')
            }
            className="flex items-center gap-1.5 h-10 sm:h-[38px] px-3 sm:px-4 bg-primary rounded-lg text-white text-[13px] font-semibold hover:bg-primary-dark"
          >
            <Plus className="w-[15px] h-[15px]" />
            <span className="hidden sm:inline">{isSpecificFolder ? 'Upload Here' : 'New Bill'}</span>
          </button>
        </div>
      </div>

      {/* 2-Column Layout: Left Folder Tree + Right Bills Pane */}
      <div className="flex flex-col md:flex-row items-stretch md:items-start gap-4 lg:gap-5">
        {/* Left Column: Folder Tree Sidebar */}
        <aside className="w-full md:w-[200px] lg:w-[228px] xl:w-[256px] shrink-0 bg-bg-card rounded-xl border border-border overflow-hidden md:sticky md:top-6">
          {/* Tree Header */}
          <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMobileTreeOpen((open) => !open)}
              className="flex md:hidden items-center gap-2 min-w-0 text-left flex-1"
            >
              <FolderIcon
                className="w-4 h-4 shrink-0"
                style={{ color: currentFolder ? currentFolder.color : undefined }}
              />
              <span className="text-[13px] font-semibold text-text-primary truncate">
                {currentFolder
                  ? currentFolder.name
                  : folderView === 'unfiled'
                    ? `Unfiled (${unfiledCount})`
                    : 'All Bills'}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-text-muted shrink-0 transition-transform ${
                  mobileTreeOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <div className="hidden md:flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Folders
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingFolder(null);
                setNewFolderParentId(isSpecificFolder ? folderView : null);
                setShowFolderModal(true);
              }}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-border bg-bg text-[11px] font-medium text-text-primary hover:border-primary hover:text-primary transition-colors shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>

          {/* Tree Body */}
          <div className={`${mobileTreeOpen ? 'block' : 'hidden'} md:block`}>
            {/* System Views */}
            <div className="p-2 flex flex-col gap-0.5 border-b border-border/70">
              <button
                type="button"
                onClick={() => {
                  setFolderView('all');
                  setMobileTreeOpen(false);
                }}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors ${
                  folderView === 'all'
                    ? 'bg-primary/15 text-primary font-semibold'
                    : 'text-text-secondary hover:bg-bg hover:text-text-primary'
                }`}
              >
                <Receipt className="w-4 h-4 shrink-0" />
                <span className="truncate flex-1 text-left">All Bills</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setFolderView('unfiled');
                  setMobileTreeOpen(false);
                }}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors ${
                  folderView === 'unfiled'
                    ? 'bg-primary/15 text-primary font-semibold'
                    : 'text-text-secondary hover:bg-bg hover:text-text-primary'
                }`}
              >
                <FolderIcon className="w-4 h-4 shrink-0 text-text-muted" />
                <span className="truncate flex-1 text-left">Unfiled</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full shrink-0 ${
                    folderView === 'unfiled'
                      ? 'bg-primary text-white'
                      : 'bg-border/60 text-text-muted'
                  }`}
                >
                  {unfiledCount}
                </span>
              </button>
            </div>

            {/* Recursive Nested Folder Tree */}
            <div className="p-2 flex flex-col gap-0.5 max-h-[60vh] md:max-h-[calc(100vh-240px)] overflow-y-auto">
              {folders.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-6 px-3 text-center">
                  <span className="text-xs text-text-muted">No folders yet</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFolder(null);
                      setNewFolderParentId(null);
                      setShowFolderModal(true);
                    }}
                    className="h-7 px-3 rounded-md bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors"
                  >
                    + Create folder
                  </button>
                </div>
              ) : (
                renderFolderTree(null, 0)
              )}
            </div>
          </div>
        </aside>

        {/* Right Column: Pure Bills Pane */}
        <section className="flex-1 min-w-0 flex flex-col gap-4">
          {/* Context & Summary Bar */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            {/* Left: Month switcher / Unfiled title / Folder breadcrumbs */}
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              {folderView === 'all' ? (
                months.length > 0 ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={goToNextMonth}
                      disabled={selectedMonthIndex <= 0}
                      aria-label="Newer month"
                      className="w-9 h-9 rounded-lg border border-border bg-bg-card flex items-center justify-center hover:bg-bg disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4 text-text-secondary" />
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowMonthDropdown(!showMonthDropdown)}
                        className="flex items-center gap-2 h-9 px-3 bg-bg-card rounded-lg border border-border hover:bg-bg transition-colors"
                      >
                        <Calendar className="w-4 h-4 text-primary" />
                        <span className="text-[13px] font-semibold text-text-primary">
                          {selectedMonth?.label}
                        </span>
                        <span className="text-[11px] text-text-muted">
                          ({selectedMonth?.count})
                        </span>
                        <ChevronDown className="w-3.5 h-3.5 text-text-muted" />
                      </button>
                      {showMonthDropdown && (
                        <div className="absolute left-0 top-11 w-[220px] bg-bg-card rounded-xl border border-border shadow-lg z-50 p-2 max-h-[300px] overflow-y-auto">
                          {months.map((m, i) => (
                            <button
                              key={`${m.year}-${m.month}`}
                              type="button"
                              onClick={() => {
                                setSelectedMonthIndex(i);
                                setShowMonthDropdown(false);
                              }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] transition-colors ${
                                i === selectedMonthIndex
                                  ? 'bg-primary/10 text-primary font-medium'
                                  : 'text-text-secondary hover:bg-bg'
                              }`}
                            >
                              <span>{m.label}</span>
                              <span className="text-[11px] text-text-muted">{m.count}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={goToPrevMonth}
                      disabled={selectedMonthIndex >= months.length - 1}
                      aria-label="Older month"
                      className="w-9 h-9 rounded-lg border border-border bg-bg-card flex items-center justify-center hover:bg-bg disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronRight className="w-4 h-4 text-text-secondary" />
                    </button>
                  </div>
                ) : (
                  <span className="text-sm font-semibold text-text-primary">All Bills</span>
                )
              ) : folderView === 'unfiled' ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-text-primary">Unfiled Bills</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-border/60 text-text-muted">
                    {unfiledCount} unfiled
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                  {breadcrumbs.map((crumb, idx) => {
                    const isLast = idx === breadcrumbs.length - 1;
                    return (
                      <div key={crumb._id} className="flex items-center gap-1.5 min-w-0">
                        {idx > 0 && (
                          <ChevronRight className="w-3.5 h-3.5 text-text-muted shrink-0" />
                        )}
                        <button
                          type="button"
                          onClick={() => setFolderView(crumb._id)}
                          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium transition-colors max-w-[180px] ${
                            isLast
                              ? 'bg-bg-card border border-border text-text-primary font-semibold'
                              : 'text-text-secondary hover:text-text-primary hover:bg-bg-card'
                          }`}
                        >
                          {isLast ? (
                            <FolderOpen
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: crumb.color }}
                            />
                          ) : (
                            <FolderIcon
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: crumb.color }}
                            />
                          )}
                          <span className="truncate">{crumb.name}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Summary stats + Add Bills (folder view only) */}
            <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
              <div className="flex items-center gap-3 sm:gap-4">
                <div className="flex flex-col">
                  <span className="text-[10px] text-text-muted uppercase tracking-wider">
                    Total
                  </span>
                  <span className="text-[14px] sm:text-[15px] font-bold text-text-primary font-mono">
                    {formatCurrency(totalAmount)}
                  </span>
                </div>
                <div className="flex flex-col pl-3 sm:pl-4 border-l border-border">
                  <span className="text-[10px] text-text-muted uppercase tracking-wider">Paid</span>
                  <span
                    className={`text-[14px] sm:text-[15px] font-bold ${
                      bills.length > 0 && paidCount === bills.length
                        ? 'text-success'
                        : paidCount > 0
                          ? 'text-warning'
                          : 'text-text-secondary'
                    }`}
                  >
                    {paidCount}/{bills.length}
                  </span>
                </div>
              </div>

              {currentFolder && (
                <button
                  type="button"
                  onClick={() => setShowAddBillsModal(true)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors shrink-0"
                >
                  <FolderInput className="w-3.5 h-3.5" />
                  <span>Add Bills</span>
                </button>
              )}
            </div>
          </div>

          {/* Bills Table (desktop/tablet) / Card list (mobile) */}
          {loading ? (
            <BillTableSkeleton isMobile={isMobile} />
          ) : isMobile ? (
            <div className="flex flex-col gap-2.5">
              {filteredBills.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-14 text-text-muted bg-bg-card rounded-xl border border-border px-4">
                  <Receipt className="w-10 h-10 mb-3" />
                  <span className="text-sm text-center">
                    {currentFolder
                      ? `No bills in "${currentFolder.name}" yet`
                      : folderView === 'unfiled'
                        ? 'No unfiled bills'
                        : filterCategory === 'All'
                          ? 'No bills yet'
                          : `No ${filterCategory} bills`}
                  </span>
                  {currentFolder && visibleSubfolders.length > 0 && (
                    <span className="text-xs text-text-muted/80 text-center mt-1">
                      Select a subfolder from the folder menu or add bills directly here
                    </span>
                  )}
                  {currentFolder && (
                    <button
                      type="button"
                      onClick={() => setShowAddBillsModal(true)}
                      className="mt-3 h-9 px-4 rounded-lg bg-primary/10 text-primary text-xs font-semibold"
                    >
                      + Add existing bills
                    </button>
                  )}
                </div>
              ) : (
                filteredBills.map((bill) => {
                  const Icon = CATEGORY_ICONS[bill.category] || Receipt;
                  const colorClass = CATEGORY_COLORS[bill.category] || 'bg-cat-other';
                  const overdue = isBillOverdue(bill);
                  const billFolder = bill.folderId ? folderMap.get(bill.folderId) : null;

                  return (
                    <div
                      key={bill._id}
                      className={`flex flex-col gap-3 p-4 bg-bg-card rounded-xl border ${
                        overdue ? 'border-danger/40' : 'border-border'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {bill.imageUrl ? (
                          <img
                            src={bill.imageUrl}
                            alt={bill.title}
                            onClick={() => setLightboxImage({ src: bill.imageUrl, alt: bill.title })}
                            className="w-10 h-10 rounded-lg object-cover shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
                          />
                        ) : (
                          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${colorClass}`}>
                            <Icon className="w-5 h-5 text-white" />
                          </div>
                        )}
                        <div className="flex flex-col min-w-0 flex-1">
                          <span className="text-sm font-medium text-text-primary truncate">{bill.title}</span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs text-text-secondary">{bill.category}</span>
                            {folderView === 'all' && billFolder && (
                              <button
                                type="button"
                                onClick={() => setFolderView(billFolder._id)}
                                className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md font-medium hover:opacity-80 transition-opacity"
                                style={{ backgroundColor: `${billFolder.color}20`, color: billFolder.color }}
                              >
                                <FolderIcon className="w-2.5 h-2.5" />
                                {billFolder.name}
                              </button>
                            )}
                          </div>
                        </div>
                        <span className="font-mono text-sm font-semibold text-text-primary">
                          {formatCurrency(bill.amount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className={
                              !bill.dueDate
                                ? 'text-[11px] text-text-muted'
                                : overdue
                                  ? 'text-xs text-danger font-medium'
                                  : 'text-xs text-text-secondary'
                            }
                          >
                            {bill.dueDate ? formatBillDueDate(bill.dueDate, false) : 'No due date'}
                          </span>
                          <button
                            onClick={() => togglePaid(bill._id)}
                            className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full transition-colors ${
                              bill.isPaid
                                ? 'bg-success/15 text-success'
                                : overdue
                                  ? 'bg-danger/15 text-danger'
                                  : 'bg-warning/15 text-warning'
                            }`}
                          >
                            {bill.isPaid ? 'Paid ✓' : overdue ? 'Overdue' : 'Pay'}
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => { setEditingBill(bill); setShowFormModal(true); }}
                            className="w-8 h-8 rounded-md bg-bg flex items-center justify-center hover:bg-primary/10 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5 text-text-muted" />
                          </button>
                          {deleteConfirm === bill._id ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleDelete(bill._id)}
                                className="h-7 px-2 bg-danger rounded text-[11px] font-medium text-white"
                              >
                                Yes
                              </button>
                              <button
                                onClick={() => setDeleteConfirm(null)}
                                className="h-7 px-2 bg-bg rounded border border-border text-[11px] text-text-muted"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setDeleteConfirm(bill._id)}
                              className="w-8 h-8 rounded-md bg-bg flex items-center justify-center hover:bg-danger/10 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-text-muted" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              {hasMore && filteredBills.length > 0 && (
                <button
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="w-full py-3 mt-2 text-sm font-medium text-primary hover:bg-bg-card rounded-lg border border-border transition-colors disabled:opacity-50"
                >
                  {loadingMore ? 'Loading...' : 'Load More'}
                </button>
              )}
            </div>
          ) : (
            <div className="bg-bg-card rounded-xl border border-border overflow-hidden">
              <div className="overflow-x-auto">
                <div className="min-w-[520px]">
                  <div className="flex items-center h-12 px-3.5 xl:px-5 bg-bg text-text-muted text-xs font-semibold">
                    <div className="flex-1 min-w-[125px] pr-2">Bill</div>
                    <div className="w-[78px] xl:w-[116px] shrink-0 pr-1.5">Category</div>
                    <div className="w-[88px] xl:w-[120px] shrink-0 pr-1.5">Amount</div>
                    <div className="w-[84px] xl:w-[118px] shrink-0 pr-1.5">Due Date</div>
                    <div className="w-[68px] xl:w-[106px] shrink-0 pr-1.5">Status</div>
                    <div className="w-[62px] xl:w-[82px] shrink-0">Actions</div>
                  </div>

                  {filteredBills.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 text-text-muted border-t border-border px-4">
                      <Receipt className="w-10 h-10 mb-3" />
                      <span className="text-sm text-center">
                        {currentFolder
                          ? `No bills in "${currentFolder.name}" yet`
                          : folderView === 'unfiled'
                            ? 'No unfiled bills'
                            : filterCategory === 'All'
                              ? 'No bills yet'
                              : `No ${filterCategory} bills`}
                      </span>
                      {currentFolder && visibleSubfolders.length > 0 && (
                        <span className="text-xs text-text-muted/80 text-center mt-1">
                          Select a subfolder from the left tree or add bills directly here
                        </span>
                      )}
                      {currentFolder && (
                        <button
                          type="button"
                          onClick={() => setShowAddBillsModal(true)}
                          className="mt-3 h-9 px-4 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors"
                        >
                          + Add existing bills
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredBills.map((bill) => {
                      const Icon = CATEGORY_ICONS[bill.category] || Receipt;
                      const colorClass = CATEGORY_COLORS[bill.category] || 'bg-cat-other';
                      const overdue = isBillOverdue(bill);
                      const billFolder = bill.folderId ? folderMap.get(bill.folderId) : null;

                      return (
                        <div
                          key={bill._id}
                          className="flex items-center h-14 px-3.5 xl:px-5 border-t border-border hover:bg-bg/50 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 xl:gap-3 flex-1 min-w-[125px] pr-2">
                            {bill.imageUrl ? (
                              <img
                                src={bill.imageUrl}
                                alt={bill.title}
                                onClick={() => setLightboxImage({ src: bill.imageUrl, alt: bill.title })}
                                className="w-[34px] h-[34px] rounded-lg object-cover shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
                              />
                            ) : (
                              <div className={`w-[34px] h-[34px] rounded-lg flex items-center justify-center shrink-0 ${colorClass}`}>
                                <Icon className="w-4 h-4 text-white" />
                              </div>
                            )}
                            <div className="flex flex-col min-w-0">
                              <span className="text-[13px] font-medium text-text-primary truncate">
                                {bill.title}
                              </span>
                              {folderView === 'all' && billFolder && (
                                <button
                                  type="button"
                                  onClick={() => setFolderView(billFolder._id)}
                                  className="inline-flex items-center gap-1 text-[10px] font-medium truncate hover:underline text-left max-w-full"
                                  style={{ color: billFolder.color }}
                                >
                                  <FolderIcon className="w-2.5 h-2.5 shrink-0" />
                                  <span className="truncate">{billFolder.name}</span>
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="w-[78px] xl:w-[116px] shrink-0 pr-1.5 text-[13px] text-text-secondary truncate">
                            {bill.category}
                          </div>
                          <div className="w-[88px] xl:w-[120px] shrink-0 pr-1.5 font-mono text-[13px] font-medium text-text-primary truncate">
                            {formatCurrency(bill.amount)}
                          </div>
                          <div
                            className={`w-[84px] xl:w-[118px] shrink-0 pr-1.5 truncate ${
                              !bill.dueDate
                                ? 'text-text-muted text-[11px]'
                                : overdue
                                  ? 'text-danger font-medium text-[13px]'
                                  : 'text-text-secondary text-[13px]'
                            }`}
                          >
                            {bill.dueDate ? formatBillDueDate(bill.dueDate) : 'No due date'}
                          </div>
                          <div className="w-[68px] xl:w-[106px] shrink-0 pr-1.5">
                            <button
                              onClick={() => togglePaid(bill._id)}
                              className={`text-[11px] font-medium px-2.5 py-1 rounded-full transition-colors whitespace-nowrap ${
                                bill.isPaid
                                  ? 'bg-success/15 text-success hover:bg-success/25'
                                  : overdue
                                    ? 'bg-danger/15 text-danger hover:bg-danger/25 cursor-pointer'
                                    : 'bg-warning/15 text-warning hover:bg-warning/25 cursor-pointer'
                              }`}
                            >
                              {bill.isPaid ? (
                                'Paid ✓'
                              ) : overdue ? (
                                'Overdue'
                              ) : (
                                <>
                                  <span className="hidden xl:inline">Click to </span>Pay
                                </>
                              )}
                            </button>
                          </div>
                          <div className="flex items-center gap-1 xl:gap-1.5 w-[62px] xl:w-[82px] shrink-0">
                            <button
                              onClick={() => { setEditingBill(bill); setShowFormModal(true); }}
                              className="w-[26px] h-[26px] xl:w-[30px] xl:h-[30px] rounded-md bg-bg flex items-center justify-center hover:bg-primary/10 transition-colors shrink-0"
                            >
                              <Pencil className="w-3.5 h-3.5 text-text-muted" />
                            </button>
                            {deleteConfirm === bill._id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => handleDelete(bill._id)}
                                  className="h-7 px-2 bg-danger rounded text-[11px] font-medium text-white"
                                >
                                  Yes
                                </button>
                                <button
                                  onClick={() => setDeleteConfirm(null)}
                                  className="h-7 px-2 bg-bg rounded border border-border text-[11px] text-text-muted"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => setDeleteConfirm(bill._id)}
                                className="w-[26px] h-[26px] xl:w-[30px] xl:h-[30px] rounded-md bg-bg flex items-center justify-center hover:bg-danger/10 transition-colors shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5 text-text-muted" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {hasMore && filteredBills.length > 0 && (
                <div className="flex justify-center py-4 border-t border-border">
                  <button
                    onClick={loadMore}
                    disabled={loadingMore}
                    className="px-6 py-2 text-sm font-medium text-primary hover:bg-bg rounded-lg border border-border transition-colors disabled:opacity-50"
                  >
                    {loadingMore ? 'Loading...' : 'Load More'}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Modals */}
      {showFormModal && (
        <BillFormModal
          bill={editingBill}
          folders={folders}
          onClose={() => { setShowFormModal(false); setEditingBill(null); }}
          onSave={handleSaveBill}
          onSaveWithImage={handleSaveBillWithImage}
          isMobile={isMobile}
        />
      )}

      {showFolderModal && (
        <FolderFormModal
          folder={editingFolder}
          folders={folders}
          defaultParentId={newFolderParentId}
          onClose={() => { setShowFolderModal(false); setEditingFolder(null); }}
          onSave={handleSaveFolder}
          isMobile={isMobile}
        />
      )}

      {showAddBillsModal && currentFolder && (
        <AddBillsToFolderModal
          folder={currentFolder}
          folders={folders}
          formatCurrency={formatCurrency}
          apiFetch={apiFetch}
          onClose={() => setShowAddBillsModal(false)}
          onAdded={async () => {
            await refreshFolders();
            setRefreshTick((t) => t + 1);
            toast(`Bills added to "${currentFolder.name}"`, 'success');
          }}
          isMobile={isMobile}
        />
      )}

      {lightboxImage && (
        <ImageLightbox
          src={lightboxImage.src}
          alt={lightboxImage.alt}
          onClose={() => setLightboxImage(null)}
        />
      )}
    </div>
  );
}
