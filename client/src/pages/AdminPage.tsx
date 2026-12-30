import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Shield,
  LayoutDashboard,
  Users,
  KeyRound,
  CreditCard,
  Settings,
  LogOut,
  ExternalLink,
  Receipt,
  Ban,
  PauseCircle,
  Folder as FolderIcon,
  Search,
  RefreshCw,
  Unlock,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Activity,
  ChevronLeft,
  ChevronRight,
  Server,
  Plus,
  Copy,
  Check,
  Save,
  Pencil,
  X,
  MessageSquare,
  Send,
  Image as ImageIcon,
} from 'lucide-react';
import { useAdminAuth } from '../components/AdminAuthContext';
import { useToast } from '../components/Toast';
import { formatCurrency } from '../utils/currency';
import type {
  SupportTicketSummary,
  SupportTicketDetail,
  SupportTicketStatus,
  SupportTicketType,
} from '../types';

type AdminTab = 'overview' | 'users' | 'inbox' | 'tokens' | 'pricing' | 'settings';

interface AdminOverview {
  users: {
    total: number;
    new7d: number;
    new30d: number;
    suspended: number;
    banned: number;
    locked: number;
    admins?: number;
    superadmins?: number;
  };
  bills: {
    total: number;
    today: number;
    last7d: number;
    paid: number;
    unpaid: number;
    totalVolumeMMK: number;
  };
  folders: { total: number };
  apiTokens: { active: number };
  support?: {
    open: number;
    pendingUpgrades: number;
    unreadByAdmin: number;
  };
  dailyUploads: Array<{ date: string; count: number }>;
  system: {
    environment: string;
    uptimeSeconds: number;
    dbConnected: boolean;
    dailyUploadLimit: number;
    allowRegistrations: boolean;
    maintenanceMode: boolean;
    visionProviders: { gemini: boolean; groq: boolean; openrouter: boolean };
    cloudinaryConfigured: boolean;
  };
}

interface AdminUserRow {
  _id: string;
  email: string;
  displayName: string;
  createdAt: string;
  role: 'user' | 'admin' | 'superadmin';
  isAdmin: boolean;
  isLocked: boolean;
  lockUntil: string | null;
  loginAttempts: number;
  isSuspended: boolean;
  suspendedReason: string;
  isBanned: boolean;
  banReason: string;
  planId: string;
  planName?: string;
  dailyUploadLimitOverride: number | null;
  effectiveDailyLimit: number;
  billCount: number;
  todayUploadCount: number;
  folderCount: number;
}

interface PlanOption {
  id: string;
  name: string;
  dailyUploadLimit: number;
  maxFolders?: number;
  monthlyPriceMMK?: number;
  active?: boolean;
}

interface ProviderKeyStatus {
  configured: boolean;
  source: 'admin' | 'env' | 'none';
  masked: string;
  model: string;
}

interface ServiceTokenRow {
  _id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdByEmail: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

interface PricingPlan {
  id: string;
  name: string;
  tagline: string;
  monthlyPriceMMK: number;
  monthlyPriceUSD: number;
  dailyUploadLimit: number;
  maxFolders: number;
  features: string[];
  highlighted: boolean;
  active: boolean;
}

interface SiteSettings {
  siteName: string;
  allowRegistrations: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  defaultDailyUploadLimit: number;
  defaultCurrency: 'MMK' | 'USD' | 'EUR' | 'GBP' | 'JPY' | 'THB';
  maxFileSizeMB: number;
  announcement: {
    enabled: boolean;
    message: string;
    type: 'info' | 'warning' | 'success';
  };
}

const NAV_TABS: Array<{ id: AdminTab; label: string; icon: React.ElementType; superAdminOnly?: boolean }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'inbox', label: 'Inbox', icon: MessageSquare },
  { id: 'tokens', label: 'API Tokens', icon: KeyRound, superAdminOnly: true },
  { id: 'pricing', label: 'Pricing', icon: CreditCard },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const USER_STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'suspended', label: 'Suspended' },
  { id: 'banned', label: 'Banned' },
  { id: 'locked', label: 'Locked' },
];

const PAGE_SIZE = 20;
const SCOPE_OPTIONS = ['read', 'upload', 'admin:metrics'];

function formatUptime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function RoleBadge({ role }: { role: 'user' | 'admin' | 'superadmin' }) {
  if (role === 'superadmin') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/20 text-primary whitespace-nowrap">
        Superadmin
      </span>
    );
  }
  if (role === 'admin') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent/20 text-accent whitespace-nowrap">
        Admin
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-bg border border-border text-text-secondary whitespace-nowrap">
      User
    </span>
  );
}

function StatusPill({ user }: { user: AdminUserRow }) {
  if (user.isBanned) {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-danger/15 text-danger whitespace-nowrap"
        title={user.banReason || 'Permanently banned'}
      >
        <Ban className="w-3 h-3" />
        Banned
      </span>
    );
  }
  if (user.isSuspended) {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-warning/15 text-warning whitespace-nowrap"
        title={user.suspendedReason || 'Suspended'}
      >
        <PauseCircle className="w-3 h-3" />
        Suspended
      </span>
    );
  }
  if (user.isLocked) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-warning/15 text-warning whitespace-nowrap">
        <AlertTriangle className="w-3 h-3" />
        Locked
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-success/15 text-success whitespace-nowrap">
      Active
    </span>
  );
}

function HealthRow({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-bg border border-border">
      <span className="text-xs font-medium text-text-primary">{label}</span>
      {ok ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Active
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-muted">
          <XCircle className="w-3.5 h-3.5" />
          Off
        </span>
      )}
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-border last:border-b-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-text-primary">{label}</div>
        <div className="text-xs text-text-secondary">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
          checked ? 'bg-primary' : 'bg-border'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export default function AdminPage() {
  const { admin, logout, adminFetch } = useAdminAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const isSuperAdmin = admin?.role === 'superadmin';
  const visibleTabs = NAV_TABS.filter((t) => !t.superAdminOnly || isSuperAdmin);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [busy, setBusy] = useState(false);

  // Overview state
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);

  // Users state
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [planOptions, setPlanOptions] = useState<PlanOption[]>([]);
  const [globalLimit, setGlobalLimit] = useState(20);
  const [usersLoading, setUsersLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [skip, setSkip] = useState(0);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [moderationModal, setModerationModal] = useState<{
    user: AdminUserRow;
    action: 'ban' | 'suspend';
    reason: string;
  } | null>(null);
  const [quotaModal, setQuotaModal] = useState<{
    user: AdminUserRow;
    planId: string;
    useCustomQuota: boolean;
    customQuota: string;
  } | null>(null);

  // API Tokens & Provider Keys state
  const [providerKeys, setProviderKeys] = useState<Record<'gemini' | 'groq' | 'openrouter', ProviderKeyStatus> | null>(null);
  const [providerDraft, setProviderDraft] = useState({
    geminiApiKey: '',
    geminiModel: '',
    groqApiKey: '',
    groqModel: '',
    openrouterApiKey: '',
    openrouterModel: '',
  });
  const [serviceTokens, setServiceTokens] = useState<ServiceTokenRow[]>([]);
  const [newTokenName, setNewTokenName] = useState('');
  const [newTokenScopes, setNewTokenScopes] = useState<string[]>(['read']);
  const [newTokenExpiry, setNewTokenExpiry] = useState('90');
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  // Pricing state
  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [pricingLoaded, setPricingLoaded] = useState(false);

  // Site Settings state
  const [siteSettings, setSiteSettings] = useState<SiteSettings | null>(null);

  // Inbox (Support Tickets & Upgrade Requests) state
  const [inboxTickets, setInboxTickets] = useState<SupportTicketSummary[]>([]);
  const [inboxTotal, setInboxTotal] = useState(0);
  const [inboxCounts, setInboxCounts] = useState({ unreadCount: 0, pendingUpgrades: 0, openCount: 0 });
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxStatusFilter, setInboxStatusFilter] = useState('all');
  const [inboxTypeFilter, setInboxTypeFilter] = useState('all');
  const [inboxSearch, setInboxSearch] = useState('');
  const [debouncedInboxSearch, setDebouncedInboxSearch] = useState('');
  const [inboxSkip, setInboxSkip] = useState(0);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketDetail | null>(null);
  const [selectedTicketUser, setSelectedTicketUser] = useState<{
    _id: string;
    email: string;
    displayName: string;
    role: 'user' | 'admin' | 'superadmin';
    planId: string;
    planName: string;
    dailyUploadLimitOverride: number | null;
    effectiveDailyLimit: number;
  } | null>(null);
  const [inboxReply, setInboxReply] = useState('');
  const [decisionNote, setDecisionNote] = useState('');
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedInboxSearch(inboxSearch.trim());
      setInboxSkip(0);
    }, 250);
    return () => clearTimeout(t);
  }, [inboxSearch]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setSkip(0);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const res = await adminFetch('/api/v1/admin/overview');
      if (res.ok) {
        const data: AdminOverview = await res.json();
        setOverview(data);
        setGlobalLimit(data.system.dailyUploadLimit);
        if (data.support) {
          setInboxCounts({
            unreadCount: data.support.unreadByAdmin,
            pendingUpgrades: data.support.pendingUpgrades,
            openCount: data.support.open,
          });
        }
      }
    } finally {
      setOverviewLoading(false);
    }
  }, [adminFetch]);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        role: roleFilter,
        limit: String(PAGE_SIZE),
        skip: String(skip),
      });
      if (debouncedSearch) params.set('search', debouncedSearch);
      const res = await adminFetch(`/api/v1/admin/users?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
        setTotalUsers(data.total || 0);
        if (typeof data.globalDailyUploadLimit === 'number') {
          setGlobalLimit(data.globalDailyUploadLimit);
        }
        if (Array.isArray(data.plans)) setPlanOptions(data.plans);
      }
    } finally {
      setUsersLoading(false);
    }
  }, [adminFetch, statusFilter, roleFilter, debouncedSearch, skip]);

  const loadTokens = useCallback(async () => {
    const res = await adminFetch('/api/v1/admin/tokens');
    if (res.ok) {
      const data = await res.json();
      setProviderKeys(data.providerKeys);
      setProviderDraft({
        geminiApiKey: '',
        geminiModel: data.providerKeys?.gemini?.model || '',
        groqApiKey: '',
        groqModel: data.providerKeys?.groq?.model || '',
        openrouterApiKey: '',
        openrouterModel: data.providerKeys?.openrouter?.model || '',
      });
      setServiceTokens(data.apiTokens || []);
    }
  }, [adminFetch]);

  const loadPricing = useCallback(async () => {
    const res = await adminFetch('/api/v1/admin/pricing');
    if (res.ok) {
      const data = await res.json();
      setPlans(data.plans || []);
      setPricingLoaded(true);
    }
  }, [adminFetch]);

  const loadSettings = useCallback(async () => {
    const res = await adminFetch('/api/v1/admin/settings');
    if (res.ok) {
      const data = await res.json();
      setSiteSettings(data.siteSettings);
    }
  }, [adminFetch]);

  const loadInbox = useCallback(async () => {
    setInboxLoading(true);
    try {
      const params = new URLSearchParams({
        status: inboxStatusFilter,
        type: inboxTypeFilter,
        limit: String(PAGE_SIZE),
        skip: String(inboxSkip),
      });
      if (debouncedInboxSearch) params.set('search', debouncedInboxSearch);
      const res = await adminFetch(`/api/v1/admin/tickets?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setInboxTickets(data.tickets || []);
        setInboxTotal(data.total || 0);
        if (data.counts) setInboxCounts(data.counts);
      }
    } finally {
      setInboxLoading(false);
    }
  }, [adminFetch, inboxStatusFilter, inboxTypeFilter, debouncedInboxSearch, inboxSkip]);

  const loadInboxThread = useCallback(
    async (id: string) => {
      const res = await adminFetch(`/api/v1/admin/tickets/${id}`);
      if (res.ok) {
        const data = await res.json();
        setSelectedTicket(data.ticket);
        setSelectedTicketUser(data.userSummary || null);
        setInboxTickets((prev) => {
          const wasUnread = prev.some((t) => t._id === id && t.unreadByAdmin);
          if (wasUnread) {
            setInboxCounts((c) => ({ ...c, unreadCount: Math.max(0, c.unreadCount - 1) }));
          }
          return prev.map((t) => (t._id === id ? { ...t, unreadByAdmin: false } : t));
        });
        loadOverview();
      } else {
        toast('Failed to load ticket details', 'error');
      }
    },
    [adminFetch, toast, loadOverview]
  );

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === 'users') loadUsers();
    else if (activeTab === 'inbox') loadInbox();
    else if (activeTab === 'tokens' && isSuperAdmin) loadTokens();
    else if (activeTab === 'pricing' && !pricingLoaded) loadPricing();
    else if (activeTab === 'settings' && !siteSettings) loadSettings();
  }, [activeTab, isSuperAdmin, loadUsers, loadInbox, loadTokens, loadPricing, loadSettings, pricingLoaded, siteSettings]);

  const handleInboxReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !inboxReply.trim()) return;
    setBusy(true);
    try {
      const res = await adminFetch(`/api/v1/admin/tickets/${selectedTicket._id}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: inboxReply.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to send reply', 'error');
        return;
      }
      setSelectedTicket(body.ticket);
      setInboxReply('');
      toast('Reply sent', 'success');
      await Promise.all([loadInbox(), loadOverview()]);
    } finally {
      setBusy(false);
    }
  };

  const handleInboxStatus = async (status: SupportTicketStatus) => {
    if (!selectedTicket) return;
    setBusy(true);
    try {
      const res = await adminFetch(`/api/v1/admin/tickets/${selectedTicket._id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to update status', 'error');
        return;
      }
      setSelectedTicket(body.ticket);
      toast(`Ticket marked ${status}`, 'success');
      await Promise.all([loadInbox(), loadOverview()]);
    } finally {
      setBusy(false);
    }
  };

  const handleInboxDecision = async (decision: 'approved' | 'rejected') => {
    if (!selectedTicket) return;
    setBusy(true);
    try {
      const res = await adminFetch(`/api/v1/admin/tickets/${selectedTicket._id}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, note: decisionNote.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Decision failed', 'error');
        return;
      }
      setSelectedTicket(body.ticket);
      setDecisionNote('');
      if (body.updatedUser && selectedTicketUser) {
        setSelectedTicketUser({
          ...selectedTicketUser,
          planId: body.updatedUser.planId,
          planName:
            decision === 'approved' && selectedTicket.requestedPlanName
              ? selectedTicket.requestedPlanName
              : selectedTicketUser.planName,
          dailyUploadLimitOverride: body.updatedUser.dailyUploadLimitOverride,
        });
      }
      toast(
        decision === 'approved' ? 'Request approved & applied' : 'Request declined',
        'success'
      );
      await Promise.all([loadInbox(), loadOverview()]);
    } finally {
      setBusy(false);
    }
  };

  const handleChangeRole = async (row: AdminUserRow, nextRole: 'user' | 'admin') => {
    setBusy(true);
    try {
      const res = await adminFetch(`/api/v1/admin/users/${row._id}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to update role', 'error');
        return;
      }
      toast(`${row.email} is now ${nextRole}`, 'success');
      await Promise.all([loadUsers(), loadOverview()]);
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  // --- User Actions ---
  const handleModerationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moderationModal) return;
    const { user, action, reason } = moderationModal;
    setBusy(true);
    try {
      const isEnabling = action === 'ban' ? !user.isBanned : !user.isSuspended;
      const endpoint =
        action === 'ban'
          ? `/api/v1/admin/users/${user._id}/ban`
          : `/api/v1/admin/users/${user._id}/suspend`;
      const payload =
        action === 'ban'
          ? { banned: isEnabling, reason }
          : { suspended: isEnabling, reason };

      const res = await adminFetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Action failed', 'error');
        return;
      }
      toast(
        action === 'ban'
          ? isEnabling ? `Banned ${user.email}` : `Unbanned ${user.email}`
          : isEnabling ? `Suspended ${user.email}` : `Unsuspended ${user.email}`,
        'success'
      );
      setModerationModal(null);
      await Promise.all([loadUsers(), loadOverview()]);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickRestore = async (user: AdminUserRow, action: 'ban' | 'suspend') => {
    setBusy(true);
    try {
      const endpoint =
        action === 'ban'
          ? `/api/v1/admin/users/${user._id}/ban`
          : `/api/v1/admin/users/${user._id}/suspend`;
      const res = await adminFetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'ban' ? { banned: false } : { suspended: false }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to restore user', 'error');
        return;
      }
      toast(
        action === 'ban' ? `Unbanned ${user.email}` : `Unsuspended ${user.email}`,
        'success'
      );
      await Promise.all([loadUsers(), loadOverview()]);
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (user: AdminUserRow) => {
    setBusy(true);
    try {
      const res = await adminFetch(`/api/v1/admin/users/${user._id}/unlock`, { method: 'POST' });
      if (!res.ok) {
        toast('Failed to unlock account', 'error');
        return;
      }
      toast(`Unlocked ${user.email}`, 'success');
      await Promise.all([loadUsers(), loadOverview()]);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveQuotaAndPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotaModal) return;

    let dailyUploadLimit: number | null = null;
    if (quotaModal.useCustomQuota) {
      const trimmed = quotaModal.customQuota.trim();
      const parsed = Number(trimmed);
      if (trimmed === '' || !Number.isInteger(parsed) || parsed < 0 || parsed > 1000) {
        toast('Custom quota must be an integer between 0 (unlimited) and 1000', 'error');
        return;
      }
      dailyUploadLimit = parsed;
    }

    setBusy(true);
    try {
      const res = await adminFetch(`/api/v1/admin/users/${quotaModal.user._id}/quota`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: quotaModal.planId, dailyUploadLimit }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to update plan & quota', 'error');
        return;
      }
      toast(`Updated plan & quota for ${quotaModal.user.email}`, 'success');
      setQuotaModal(null);
      await loadUsers();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async (user: AdminUserRow) => {
    setBusy(true);
    try {
      const res = await adminFetch(`/api/v1/admin/users/${user._id}`, { method: 'DELETE' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to delete user', 'error');
        return;
      }
      toast(`Deleted ${user.email} (${body.deletedBills} bills, ${body.deletedFolders} folders)`, 'success');
      setDeletingUserId(null);
      await Promise.all([loadUsers(), loadOverview()]);
    } finally {
      setBusy(false);
    }
  };

  // --- API Tokens & Provider Keys Actions ---
  const handleSaveProvider = async (provider: 'gemini' | 'groq' | 'openrouter', clearKey = false) => {
    const keyField = `${provider}ApiKey` as const;
    const modelField = `${provider}Model` as const;
    const payload: Record<string, string> = {
      [modelField]: providerDraft[modelField],
    };
    if (clearKey) payload[keyField] = '';
    else if (providerDraft[keyField].trim()) payload[keyField] = providerDraft[keyField].trim();

    setBusy(true);
    try {
      const res = await adminFetch('/api/v1/admin/provider-keys', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to save provider key', 'error');
        return;
      }
      setProviderKeys(body.providerKeys);
      setProviderDraft((prev) => ({ ...prev, [keyField]: '' }));
      toast(clearKey ? `Cleared custom ${provider} key` : `Saved ${provider} configuration`, 'success');
      loadOverview();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTokenName.trim()) {
      toast('Enter a token name', 'error');
      return;
    }
    setBusy(true);
    try {
      const expiresInDays = newTokenExpiry.trim() === '' ? null : Number(newTokenExpiry);
      const res = await adminFetch('/api/v1/admin/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newTokenName.trim(),
          scopes: newTokenScopes,
          expiresInDays: expiresInDays || null,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to create API token', 'error');
        return;
      }
      setRevealedToken(body.rawToken);
      setCopiedToken(false);
      setNewTokenName('');
      toast('API token generated — copy it now!', 'success');
      await Promise.all([loadTokens(), loadOverview()]);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteToken = async (id: string) => {
    setBusy(true);
    try {
      const res = await adminFetch(`/api/v1/admin/tokens/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        toast('Failed to delete API token', 'error');
        return;
      }
      toast('API token revoked', 'success');
      await Promise.all([loadTokens(), loadOverview()]);
    } finally {
      setBusy(false);
    }
  };

  // --- Pricing Actions ---
  const updatePlanField = <K extends keyof PricingPlan>(
    idx: number,
    field: K,
    value: PricingPlan[K]
  ) => {
    setPlans((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));
  };

  const handleAddPlan = () => {
    const suffix = Date.now().toString().slice(-4);
    setPlans((prev) => [
      ...prev,
      {
        id: `plan_${suffix}`,
        name: 'New Plan',
        tagline: 'Describe this plan',
        monthlyPriceMMK: 0,
        monthlyPriceUSD: 0,
        dailyUploadLimit: 50,
        maxFolders: 50,
        features: ['AI bill extraction'],
        highlighted: false,
        active: true,
      },
    ]);
  };

  const handleSavePricing = async () => {
    setBusy(true);
    try {
      const res = await adminFetch('/api/v1/admin/pricing', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plans }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to save pricing plans', 'error');
        return;
      }
      const nextPlans: PricingPlan[] = body.plans || plans;
      setPlans(nextPlans);
      setPlanOptions(
        nextPlans.map((p) => ({
          id: p.id,
          name: p.name,
          dailyUploadLimit: p.dailyUploadLimit,
          maxFolders: p.maxFolders,
          monthlyPriceMMK: p.monthlyPriceMMK,
          active: p.active !== false,
        }))
      );
      toast('Pricing plans saved', 'success');
    } finally {
      setBusy(false);
    }
  };

  // --- Settings Actions ---
  const handleSaveSettings = async () => {
    if (!siteSettings) return;
    setBusy(true);
    try {
      const res = await adminFetch('/api/v1/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(siteSettings),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to save site settings', 'error');
        return;
      }
      setSiteSettings(body.siteSettings);
      toast('Site settings saved', 'success');
      loadOverview();
    } finally {
      setBusy(false);
    }
  };

  const maxDaily = overview ? Math.max(...overview.dailyUploads.map((d) => d.count), 1) : 1;

  return (
    <div className="flex flex-col md:flex-row h-screen bg-bg overflow-hidden">
      {/* Desktop / Tablet Dedicated Admin Sidebar */}
      <aside className="hidden md:flex w-[240px] shrink-0 bg-bg-sidebar flex-col py-6 px-4 border-r border-white/5">
        <div className="flex items-center gap-2.5 px-2 mb-8">
          <div className="w-8 h-8 rounded-lg bg-primary/20 border border-primary-light/30 flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4 text-primary-light" />
          </div>
          <div className="min-w-0">
            <div className="font-heading text-sm font-bold text-slate-100 leading-tight">
              Phyat Paing
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-primary-light">
              Admin Portal
            </div>
          </div>
        </div>

        <nav className="flex flex-col gap-1 flex-1">
          {visibleTabs.map((tab) => {
            const inboxUnread = tab.id === 'inbox' ? inboxCounts.unreadCount : 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                  activeTab === tab.id
                    ? 'bg-primary-dark text-white font-semibold'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`}
              >
                <tab.icon className="w-4 h-4 shrink-0" />
                <span className="flex-1">{tab.label}</span>
                {inboxUnread > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-primary text-white">
                    {inboxUnread}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-white/10 flex flex-col gap-2">
          <div className="px-2">
            <div className="text-[11px] font-medium text-slate-200 truncate">{admin?.email}</div>
            <div className="mt-1">
              <RoleBadge role={admin?.role || 'admin'} />
            </div>
          </div>
          <Link
            to="/"
            className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-slate-300 hover:bg-white/5 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open User App
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-slate-400 hover:bg-white/5 hover:text-red-400 transition-colors text-left"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Header + Horizontal Tabs */}
      <div className="md:hidden bg-bg-sidebar px-4 pt-3 pb-2 border-b border-white/10 shrink-0">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-primary-light" />
            <span className="font-heading text-sm font-bold text-white">Admin Portal</span>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/" className="text-xs text-slate-300 px-2 py-1 rounded bg-white/10">
              App
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="text-xs text-red-300 px-2 py-1 rounded bg-white/10"
            >
              Sign Out
            </button>
          </div>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                activeTab === tab.id ? 'bg-primary text-white' : 'bg-white/5 text-slate-300'
              }`}
            >
              <tab.icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 lg:p-7">
        {/* === OVERVIEW === */}
        {activeTab === 'overview' && (
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h1 className="font-heading text-xl sm:text-2xl font-bold text-text-primary">
                  Overview
                </h1>
                <p className="text-xs sm:text-sm text-text-secondary">
                  System usage, provider health, and moderation summary
                </p>
              </div>
              <button
                type="button"
                onClick={loadOverview}
                disabled={overviewLoading}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-bg-card border border-border text-xs font-medium text-text-primary hover:bg-bg disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${overviewLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="p-4 bg-bg-card rounded-xl border border-border flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-lg bg-primary/15 flex items-center justify-center">
                    <Users className="w-[18px] h-[18px] text-primary" />
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-success/15 text-success font-medium">
                    +{overview?.users.new7d ?? 0} / 7d
                  </span>
                </div>
                <span className="font-heading text-2xl font-bold text-text-primary">
                  {overview?.users.total ?? '—'}
                </span>
                <span className="text-xs text-text-secondary">Total Users</span>
              </div>

              <div className="p-4 bg-bg-card rounded-xl border border-border flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-lg bg-success/15 flex items-center justify-center">
                    <Receipt className="w-[18px] h-[18px] text-success" />
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary/15 text-primary font-medium">
                    +{overview?.bills.today ?? 0} today
                  </span>
                </div>
                <span className="font-heading text-2xl font-bold text-text-primary">
                  {overview?.bills.total ?? '—'}
                </span>
                <span className="text-xs text-text-secondary">Total Bills</span>
              </div>

              <div className="p-4 bg-bg-card rounded-xl border border-border flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-lg bg-danger/15 flex items-center justify-center">
                    <Ban className="w-[18px] h-[18px] text-danger" />
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-warning/15 text-warning font-medium">
                    {overview?.users.suspended ?? 0} susp · {overview?.users.locked ?? 0} lock
                  </span>
                </div>
                <span className="font-heading text-2xl font-bold text-text-primary">
                  {overview?.users.banned ?? '—'}
                </span>
                <span className="text-xs text-text-secondary">Banned Users</span>
              </div>

              <div className="p-4 bg-bg-card rounded-xl border border-border flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-lg bg-warning/15 flex items-center justify-center">
                    <FolderIcon className="w-[18px] h-[18px] text-warning" />
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-bg border border-border text-text-secondary font-medium">
                    {overview?.folders.total ?? 0} folders
                  </span>
                </div>
                <span className="font-heading text-lg font-bold text-text-primary font-mono truncate">
                  {overview ? formatCurrency(overview.bills.totalVolumeMMK, 'MMK') : '—'}
                </span>
                <span className="text-xs text-text-secondary">Tracked Volume</span>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row gap-4 lg:gap-5">
              <div className="bg-bg-card rounded-xl border border-border p-5 flex flex-col gap-4 flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-primary" />
                    <h2 className="font-heading text-[15px] font-semibold text-text-primary">
                      7-Day Upload Activity
                    </h2>
                  </div>
                  <span className="text-xs text-text-muted">
                    {overview?.bills.last7d ?? 0} bills (7d)
                  </span>
                </div>
                <div className="flex items-end gap-2 sm:gap-3 h-[170px]">
                  {(overview?.dailyUploads || []).map((day) => {
                    const pct = maxDaily > 0 ? (day.count / maxDaily) * 100 : 0;
                    return (
                      <div key={day.date} className="flex flex-col items-center gap-1.5 flex-1 h-full justify-end">
                        <span className="text-[10px] font-mono text-text-muted">{day.count}</span>
                        <div className="w-full flex-1 flex items-end">
                          <div
                            className={`w-full rounded-t-md transition-all ${
                              day.count > 0 ? 'bg-primary hover:bg-primary-dark' : 'bg-border/60'
                            }`}
                            style={{ height: `${day.count > 0 ? Math.max(pct, 8) : 4}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-text-muted">{day.date.slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-bg-card rounded-xl border border-border p-5 flex flex-col gap-3 w-full lg:w-[320px] shrink-0">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Server className="w-4 h-4 text-primary" />
                    <h2 className="font-heading text-[15px] font-semibold text-text-primary">
                      System Health
                    </h2>
                  </div>
                  <span className="text-[11px] font-mono text-text-muted">
                    {overview ? formatUptime(overview.system.uptimeSeconds) : '—'}
                  </span>
                </div>
                <div className="flex flex-col gap-2">
                  <HealthRow label="MongoDB" ok={Boolean(overview?.system.dbConnected)} />
                  <HealthRow label="Cloudinary" ok={Boolean(overview?.system.cloudinaryConfigured)} />
                  <HealthRow label="Gemini Vision" ok={Boolean(overview?.system.visionProviders.gemini)} />
                  <HealthRow label="Groq Vision" ok={Boolean(overview?.system.visionProviders.groq)} />
                  <HealthRow label="OpenRouter Vision" ok={Boolean(overview?.system.visionProviders.openrouter)} />
                  <button
                    type="button"
                    onClick={() => setActiveTab('inbox')}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-bg border border-border hover:border-primary/60 transition-colors text-left"
                  >
                    <span className="text-xs font-medium text-text-primary inline-flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-primary" />
                      Support Inbox
                    </span>
                    <span className="text-[11px] font-semibold text-primary">
                      {overview?.support?.pendingUpgrades ?? 0} pending · {overview?.support?.unreadByAdmin ?? 0} unread
                    </span>
                  </button>
                </div>
                <div className="pt-1 text-[11px] text-text-muted flex items-center justify-between">
                  <span>
                    {overview?.users.superadmins ?? 0} super · {overview?.users.admins ?? 0} admin
                  </span>
                  <span>Quota: {overview?.system.dailyUploadLimit || '∞'}/d</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* === USERS === */}
        {activeTab === 'users' && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h1 className="font-heading text-xl sm:text-2xl font-bold text-text-primary">
                  Users ({totalUsers})
                </h1>
                <p className="text-xs sm:text-sm text-text-secondary">
                  Ban, suspend, unlock, adjust quotas & plans, or remove spam accounts
                </p>
              </div>
              <button
                type="button"
                onClick={loadUsers}
                disabled={usersLoading}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-bg-card border border-border text-xs font-medium text-text-primary hover:bg-bg disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <div className="bg-bg-card rounded-xl border border-border overflow-hidden">
              <div className="p-4 border-b border-border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center p-0.5 bg-bg rounded-lg border border-border overflow-x-auto max-w-full">
                    {USER_STATUS_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => { setStatusFilter(f.id); setSkip(0); }}
                        className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                          statusFilter === f.id ? 'bg-primary text-white' : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <select
                    value={roleFilter}
                    onChange={(e) => { setRoleFilter(e.target.value); setSkip(0); }}
                    aria-label="Filter by role"
                    className="h-8 px-2.5 bg-bg border border-border rounded-lg text-xs text-text-primary outline-none focus:border-primary"
                  >
                    <option value="all">All Roles</option>
                    <option value="user">User</option>
                    <option value="admin">Admin</option>
                    <option value="superadmin">Superadmin</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 h-9 px-3 bg-bg rounded-lg border border-border w-full lg:w-[260px]">
                  <Search className="w-3.5 h-3.5 text-text-muted shrink-0" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name or email..."
                    className="bg-transparent text-xs text-text-primary placeholder:text-text-muted outline-none flex-1 min-w-0"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <div className="min-w-[840px]">
                  <div className="flex items-center h-11 px-4 bg-bg text-text-muted text-xs font-semibold">
                    <div className="flex-1 min-w-[180px] pr-2">User</div>
                    <div className="w-[105px] shrink-0 pr-2">Role</div>
                    <div className="w-[95px] shrink-0 pr-2">Activity</div>
                    <div className="w-[175px] shrink-0 pr-2">Plan & Quota</div>
                    <div className="w-[100px] shrink-0 pr-2">Status</div>
                    <div className="w-[170px] shrink-0 text-right">Actions</div>
                  </div>

                  {usersLoading && users.length === 0 ? (
                    <div className="py-10 text-center text-xs text-text-muted border-t border-border">
                      Loading users...
                    </div>
                  ) : users.length === 0 ? (
                    <div className="py-10 text-center text-xs text-text-muted border-t border-border">
                      No matching users
                    </div>
                  ) : (
                    users.map((row) => {
                      const isSelf = row.email === admin?.email;
                      const isProtected =
                        row.role === 'superadmin' || isSelf || (!isSuperAdmin && row.role === 'admin');
                      const canEditQuota = isSuperAdmin || row.role === 'user';
                      const canEditRole = isSuperAdmin && row.role !== 'superadmin' && !isSelf;
                      const displayPlanName =
                        planOptions.find((p) => p.id === (row.planId || 'free'))?.name ||
                        row.planName ||
                        row.planId ||
                        'Free';
                      return (
                        <div
                          key={row._id}
                          className="flex items-center min-h-14 py-2.5 px-4 border-t border-border hover:bg-bg/40 transition-colors"
                        >
                          <div className="flex-1 min-w-[180px] pr-2">
                            <span className="text-[13px] font-medium text-text-primary truncate block">
                              {row.displayName || row.email.split('@')[0]}
                            </span>
                            <span className="text-[11px] text-text-muted truncate block">
                              {row.email}
                            </span>
                          </div>

                          <div className="w-[105px] shrink-0 pr-2">
                            {canEditRole ? (
                              <select
                                value={row.role}
                                disabled={busy}
                                onChange={(e) =>
                                  handleChangeRole(row, e.target.value as 'user' | 'admin')
                                }
                                aria-label={`Role for ${row.email}`}
                                className="h-7 px-1.5 bg-bg border border-border rounded-md text-[11px] font-medium text-text-primary outline-none focus:border-primary"
                              >
                                <option value="user">User</option>
                                <option value="admin">Admin</option>
                              </select>
                            ) : (
                              <RoleBadge role={row.role} />
                            )}
                          </div>

                          <div className="w-[95px] shrink-0 pr-2 text-[11px]">
                            <div className="text-text-primary font-medium">{row.billCount} bills</div>
                            <div className="text-text-muted">{row.todayUploadCount} today · {row.folderCount}f</div>
                          </div>

                          <div className="w-[175px] shrink-0 pr-2">
                            {canEditQuota ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setQuotaModal({
                                    user: row,
                                    planId: row.planId || 'free',
                                    useCustomQuota: row.dailyUploadLimitOverride !== null,
                                    customQuota:
                                      row.dailyUploadLimitOverride !== null
                                        ? String(row.dailyUploadLimitOverride)
                                        : '',
                                  })
                                }
                                title="Edit plan & daily quota"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-bg/60 border border-border hover:border-primary/60 hover:bg-primary/5 transition-colors flex items-center justify-between gap-2 text-left group"
                              >
                                <div className="min-w-0">
                                  <span className="block text-xs font-semibold text-text-primary truncate">
                                    {displayPlanName}
                                  </span>
                                  <span className="block text-[11px] text-text-muted truncate">
                                    {row.effectiveDailyLimit === 0
                                      ? 'Unlimited/day'
                                      : `${row.effectiveDailyLimit}/day`}
                                    {row.dailyUploadLimitOverride !== null ? (
                                      <span className="text-primary"> · custom</span>
                                    ) : (
                                      <span> · plan</span>
                                    )}
                                  </span>
                                </div>
                                <Pencil className="w-3.5 h-3.5 text-text-muted group-hover:text-primary shrink-0" />
                              </button>
                            ) : (
                              <div className="px-2.5 py-1.5 text-left">
                                <span className="block text-xs font-semibold text-text-primary truncate">
                                  {displayPlanName}
                                </span>
                                <span className="block text-[11px] text-text-muted truncate">
                                  {row.effectiveDailyLimit === 0
                                    ? 'Unlimited/day'
                                    : `${row.effectiveDailyLimit}/day`}
                                  {row.dailyUploadLimitOverride !== null ? (
                                    <span className="text-primary"> · custom</span>
                                  ) : (
                                    <span> · plan</span>
                                  )}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="w-[100px] shrink-0 pr-2">
                            <StatusPill user={row} />
                          </div>

                          <div className="w-[170px] shrink-0 flex items-center justify-end gap-1">
                            {isProtected ? (
                              <span className="text-[11px] text-text-muted">Protected</span>
                            ) : deletingUserId === row._id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleDeleteUser(row)}
                                  className="h-7 px-2 rounded bg-danger text-white text-[11px] font-semibold"
                                >
                                  Yes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingUserId(null)}
                                  className="h-7 px-2 rounded bg-bg border border-border text-text-muted text-[11px]"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <>
                                {row.isLocked && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleUnlock(row)}
                                    title="Unlock"
                                    className="h-7 px-2 rounded bg-warning/15 text-warning text-[11px] font-medium hover:bg-warning/25"
                                  >
                                    <Unlock className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    row.isSuspended
                                      ? handleQuickRestore(row, 'suspend')
                                      : setModerationModal({ user: row, action: 'suspend', reason: '' })
                                  }
                                  title={row.isSuspended ? 'Unsuspend' : 'Suspend'}
                                  className={`h-7 px-2 rounded text-[11px] font-medium transition-colors ${
                                    row.isSuspended
                                      ? 'bg-success/15 text-success hover:bg-success/25'
                                      : 'bg-warning/10 text-warning hover:bg-warning/20'
                                  }`}
                                >
                                  {row.isSuspended ? 'Unsusp' : 'Susp'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    row.isBanned
                                      ? handleQuickRestore(row, 'ban')
                                      : setModerationModal({ user: row, action: 'ban', reason: '' })
                                  }
                                  title={row.isBanned ? 'Unban' : 'Ban'}
                                  className={`h-7 px-2 rounded text-[11px] font-medium transition-colors ${
                                    row.isBanned
                                      ? 'bg-success/15 text-success hover:bg-success/25'
                                      : 'bg-danger/10 text-danger hover:bg-danger/20'
                                  }`}
                                >
                                  {row.isBanned ? 'Unban' : 'Ban'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setDeletingUserId(row._id)}
                                  title="Delete user & all data"
                                  className="w-7 h-7 rounded bg-bg text-text-muted flex items-center justify-center hover:text-danger hover:bg-danger/15"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {totalUsers > PAGE_SIZE && (
                <div className="px-4 py-3 border-t border-border flex items-center justify-between text-xs text-text-secondary">
                  <span>
                    Showing {skip + 1}–{Math.min(skip + users.length, totalUsers)} of {totalUsers}
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={skip === 0}
                      onClick={() => setSkip((s) => Math.max(0, s - PAGE_SIZE))}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-border bg-bg disabled:opacity-40"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={skip + PAGE_SIZE >= totalUsers}
                      onClick={() => setSkip((s) => s + PAGE_SIZE)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-border bg-bg disabled:opacity-40"
                    >
                      Next <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* === INBOX (SUPPORT TICKETS & UPGRADE REQUESTS) === */}
        {activeTab === 'inbox' && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h1 className="font-heading text-xl sm:text-2xl font-bold text-text-primary">
                  Inbox ({inboxTotal})
                </h1>
                <p className="text-xs sm:text-sm text-text-secondary">
                  {inboxCounts.pendingUpgrades} pending upgrade/quota requests · {inboxCounts.unreadCount} unread messages
                </p>
              </div>
              <button
                type="button"
                onClick={loadInbox}
                disabled={inboxLoading}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-bg-card border border-border text-xs font-medium text-text-primary hover:bg-bg disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${inboxLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <div className="bg-bg-card border border-border rounded-xl overflow-hidden flex flex-col lg:flex-row min-h-[540px]">
              {/* Left Pane */}
              <div className="w-full lg:w-[340px] shrink-0 border-b lg:border-b-0 lg:border-r border-border flex flex-col">
                <div className="p-3 border-b border-border flex flex-col gap-2">
                  <div className="flex items-center gap-2 h-8 px-2.5 bg-bg rounded-lg border border-border">
                    <Search className="w-3.5 h-3.5 text-text-muted shrink-0" />
                    <input
                      type="text"
                      value={inboxSearch}
                      onChange={(e) => setInboxSearch(e.target.value)}
                      placeholder="Search email or subject..."
                      className="bg-transparent text-xs text-text-primary outline-none flex-1 min-w-0"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={inboxStatusFilter}
                      onChange={(e) => { setInboxStatusFilter(e.target.value); setInboxSkip(0); }}
                      aria-label="Filter tickets by status"
                      className="h-8 px-2 bg-bg border border-border rounded-lg text-xs text-text-primary outline-none"
                    >
                      <option value="all">All Status</option>
                      <option value="open">Open</option>
                      <option value="replied">Replied</option>
                      <option value="resolved">Resolved</option>
                      <option value="rejected">Rejected</option>
                    </select>
                    <select
                      value={inboxTypeFilter}
                      onChange={(e) => { setInboxTypeFilter(e.target.value); setInboxSkip(0); }}
                      aria-label="Filter tickets by type"
                      className="h-8 px-2 bg-bg border border-border rounded-lg text-xs text-text-primary outline-none"
                    >
                      <option value="all">All Types</option>
                      <option value="upgrade">Upgrade</option>
                      <option value="quota">Quota</option>
                      <option value="bug">Bug</option>
                      <option value="general">General</option>
                    </select>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto max-h-[340px] lg:max-h-[520px] divide-y divide-border">
                  {inboxLoading && inboxTickets.length === 0 ? (
                    <div className="py-10 text-center text-xs text-text-muted">Loading inbox...</div>
                  ) : inboxTickets.length === 0 ? (
                    <div className="py-10 text-center text-xs text-text-muted">No matching tickets</div>
                  ) : (
                    inboxTickets.map((t) => {
                      const active = selectedTicketId === t._id;
                      const typeLabel: Record<SupportTicketType, string> = {
                        upgrade: 'Upgrade',
                        quota: 'Quota',
                        bug: 'Bug',
                        general: 'General',
                      };
                      return (
                        <button
                          key={t._id}
                          type="button"
                          onClick={() => {
                            setSelectedTicketId(t._id);
                            setInboxReply('');
                            setDecisionNote('');
                            loadInboxThread(t._id);
                          }}
                          className={`w-full p-3.5 text-left transition-colors flex flex-col gap-1 ${
                            active ? 'bg-primary/10' : 'hover:bg-bg/50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {t.unreadByAdmin && (
                                <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
                              )}
                              <span className="text-xs font-semibold text-text-primary truncate">
                                {t.subject}
                              </span>
                            </div>
                            <span className="text-[10px] text-text-muted shrink-0">
                              {new Date(t.lastMessageAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                            </span>
                          </div>
                          <div className="text-[11px] text-text-muted truncate">{t.userEmail}</div>
                          <div className="text-[11px] text-text-secondary truncate">
                            {t.lastMessagePreview}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-bg border border-border text-text-secondary">
                              {typeLabel[t.type]}
                            </span>
                            {t.upgradeDecision === 'pending' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-warning/15 text-warning">
                                Pending {t.type === 'upgrade' ? 'Upgrade' : 'Quota'}
                              </span>
                            )}
                            {t.upgradeDecision === 'approved' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-success/15 text-success">
                                Approved
                              </span>
                            )}
                            {t.status === 'resolved' && t.upgradeDecision !== 'approved' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-success/15 text-success">
                                Resolved
                              </span>
                            )}
                            {t.status === 'rejected' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-danger/15 text-danger">
                                Rejected
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {inboxTotal > PAGE_SIZE && (
                  <div className="p-2.5 border-t border-border flex items-center justify-between text-[11px] text-text-muted">
                    <span>
                      {inboxSkip + 1}–{Math.min(inboxSkip + inboxTickets.length, inboxTotal)} / {inboxTotal}
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        disabled={inboxSkip === 0}
                        onClick={() => setInboxSkip((s) => Math.max(0, s - PAGE_SIZE))}
                        className="h-7 px-2 rounded border border-border bg-bg disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={inboxSkip + PAGE_SIZE >= inboxTotal}
                        onClick={() => setInboxSkip((s) => s + PAGE_SIZE)}
                        className="h-7 px-2 rounded border border-border bg-bg disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Pane — Ticket Detail */}
              <div className="flex-1 min-w-0 flex flex-col">
                {!selectedTicket ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-2 text-text-muted">
                    <MessageSquare className="w-10 h-10 opacity-40" />
                    <span className="text-sm font-medium text-text-primary">Select a ticket</span>
                    <span className="text-xs">View messages, payment proofs, and approve upgrades</span>
                  </div>
                ) : (
                  <>
                    <div className="p-4 border-b border-border flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0">
                        <h2 className="font-heading text-base font-bold text-text-primary m-0">
                          {selectedTicket.subject}
                        </h2>
                        <div className="text-xs text-text-secondary mt-0.5 flex items-center gap-2 flex-wrap">
                          <span>{selectedTicket.userName || selectedTicket.userEmail}</span>
                          <span className="text-text-muted">({selectedTicket.userEmail})</span>
                          {selectedTicketUser && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/15 text-primary">
                              Plan: {selectedTicketUser.planName}
                            </span>
                          )}
                        </div>
                      </div>

                      <select
                        value={selectedTicket.status}
                        disabled={busy}
                        onChange={(e) => handleInboxStatus(e.target.value as SupportTicketStatus)}
                        aria-label="Ticket status"
                        className="h-8 px-2.5 bg-bg border border-border rounded-lg text-xs font-medium text-text-primary outline-none"
                      >
                        <option value="open">Open</option>
                        <option value="replied">Replied</option>
                        <option value="resolved">Resolved</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </div>

                    {/* Pending Upgrade / Quota Decision Box */}
                    {selectedTicket.upgradeDecision === 'pending' && (
                      <div className="p-4 bg-warning/10 border-b border-warning/30 flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div className="text-xs">
                            <div className="font-bold text-text-primary">
                              Pending {selectedTicket.type === 'upgrade' ? 'Plan Upgrade' : 'Quota Increase'} Request
                            </div>
                            <div className="text-text-secondary mt-0.5">
                              {selectedTicket.type === 'upgrade'
                                ? `${selectedTicketUser?.planName || selectedTicketUser?.planId || 'Current'} → ${selectedTicket.requestedPlanName}`
                                : selectedTicket.requestedDailyLimit !== null
                                  ? `Requested daily limit: ${
                                      selectedTicket.requestedDailyLimit === 0
                                        ? 'Unlimited'
                                        : `${selectedTicket.requestedDailyLimit}/day`
                                    }`
                                  : 'Custom daily quota increase requested'}
                            </div>
                          </div>

                          {selectedTicket.paymentProofUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewImg(selectedTicket.paymentProofUrl)}
                              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-bg-card border border-border text-xs font-medium text-primary hover:border-primary"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              View Payment Proof
                            </button>
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <input
                            type="text"
                            maxLength={500}
                            value={decisionNote}
                            onChange={(e) => setDecisionNote(e.target.value)}
                            placeholder="Optional note to user (e.g. Payment verified)"
                            className="flex-1 h-9 px-3 bg-bg-card border border-border rounded-lg text-xs text-text-primary outline-none focus:border-primary"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleInboxDecision('approved')}
                              className="h-9 px-3.5 rounded-lg bg-success text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                            >
                              Approve & Apply
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleInboxDecision('rejected')}
                              className="h-9 px-3.5 rounded-lg bg-danger text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Messages */}
                    <div className="flex-1 overflow-y-auto max-h-[380px] p-4 flex flex-col gap-3">
                      {selectedTicket.messages.map((msg) => {
                        const isStaff = msg.senderRole !== 'user';
                        return (
                          <div
                            key={msg._id}
                            className={`flex flex-col max-w-[85%] ${
                              isStaff ? 'self-end items-end' : 'self-start items-start'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 mb-1 px-1 text-[10px] text-text-muted">
                              <span className="font-semibold">
                                {isStaff
                                  ? msg.senderRole === 'superadmin'
                                    ? 'Superadmin'
                                    : 'Admin'
                                  : msg.senderEmail}
                              </span>
                              <span>
                                {new Date(msg.createdAt).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                            <div
                              className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                                isStaff
                                  ? 'bg-primary text-white rounded-br-sm'
                                  : 'bg-bg border border-border text-text-primary rounded-bl-sm'
                              }`}
                            >
                              {msg.body}
                              {msg.attachmentUrl && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewImg(msg.attachmentUrl)}
                                  className="block mt-2 rounded-lg overflow-hidden border border-white/20 max-w-[200px]"
                                >
                                  <img
                                    src={msg.attachmentUrl}
                                    alt="Attachment"
                                    className="max-h-[160px] w-auto object-cover"
                                  />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Reply Box */}
                    <form
                      onSubmit={handleInboxReply}
                      className="p-3 border-t border-border bg-bg/40 flex items-end gap-2"
                    >
                      <textarea
                        rows={1}
                        maxLength={2000}
                        value={inboxReply}
                        onChange={(e) => setInboxReply(e.target.value)}
                        placeholder="Reply to user..."
                        className="flex-1 min-h-9 max-h-28 py-2 px-3 rounded-lg border border-border bg-bg-card text-xs text-text-primary outline-none focus:border-primary resize-none"
                      />
                      <button
                        type="submit"
                        disabled={busy || !inboxReply.trim()}
                        className="h-9 px-3.5 rounded-lg bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-primary-dark disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Reply
                      </button>
                    </form>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* === API TOKENS & PROVIDER KEYS (SUPERADMIN ONLY) === */}
        {activeTab === 'tokens' && isSuperAdmin && (
          <div className="flex flex-col gap-5">
            <div>
              <h1 className="font-heading text-xl sm:text-2xl font-bold text-text-primary">
                API Tokens & Provider Keys
              </h1>
              <p className="text-xs sm:text-sm text-text-secondary">
                Manage encrypted Vision AI keys and issue hashed service API tokens
              </p>
            </div>

            {/* Vision AI Provider Keys */}
            <div className="bg-bg-card rounded-xl border border-border p-5 flex flex-col gap-4">
              <div>
                <h2 className="font-heading text-[15px] font-semibold text-text-primary">
                  Vision AI Provider Keys (AES-256-GCM Encrypted)
                </h2>
                <p className="text-xs text-text-secondary">
                  Keys saved here override server/.env at runtime without restarting. Blank input leaves existing key unchanged.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {(['gemini', 'groq', 'openrouter'] as const).map((provider) => {
                  const status = providerKeys?.[provider];
                  const label = provider === 'gemini' ? 'Google Gemini' : provider === 'groq' ? 'Groq Vision' : 'OpenRouter Free';
                  const keyField = `${provider}ApiKey` as const;
                  const modelField = `${provider}Model` as const;

                  return (
                    <div key={provider} className="p-4 rounded-xl bg-bg border border-border flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-text-primary">{label}</span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase ${
                            status?.source === 'admin'
                              ? 'bg-primary/15 text-primary'
                              : status?.source === 'env'
                                ? 'bg-success/15 text-success'
                                : 'bg-border text-text-muted'
                          }`}
                        >
                          {status?.source || 'none'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-text-muted">
                        Current: {status?.configured ? status.masked : 'Not configured'}
                      </div>
                      <input
                        type="password"
                        value={providerDraft[keyField]}
                        onChange={(e) => setProviderDraft((p) => ({ ...p, [keyField]: e.target.value }))}
                        placeholder="Paste new API key..."
                        className="h-9 px-3 bg-bg-card border border-border rounded-lg text-xs text-text-primary placeholder:text-text-muted outline-none focus:border-primary"
                      />
                      <input
                        type="text"
                        value={providerDraft[modelField]}
                        onChange={(e) => setProviderDraft((p) => ({ ...p, [modelField]: e.target.value }))}
                        placeholder="Optional model override"
                        className="h-9 px-3 bg-bg-card border border-border rounded-lg text-xs text-text-primary placeholder:text-text-muted outline-none focus:border-primary font-mono"
                      />
                      <div className="flex gap-2 mt-auto">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSaveProvider(provider, false)}
                          className="flex-1 h-8 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark disabled:opacity-50"
                        >
                          Save
                        </button>
                        {status?.source === 'admin' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSaveProvider(provider, true)}
                            className="h-8 px-3 rounded-lg border border-border bg-bg-card text-xs text-danger hover:bg-danger/10 disabled:opacity-50"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Service API Tokens */}
            <div className="bg-bg-card rounded-xl border border-border p-5 flex flex-col gap-4">
              <h2 className="font-heading text-[15px] font-semibold text-text-primary">
                Service API Tokens
              </h2>

              {revealedToken && (
                <div className="p-3.5 rounded-xl bg-success/10 border border-success/30 flex flex-col gap-2">
                  <div className="text-xs font-semibold text-success">
                    Copy this token now — it will NOT be shown again!
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-2 rounded-lg bg-bg border border-border text-xs font-mono text-text-primary break-all">
                      {revealedToken}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(revealedToken);
                        setCopiedToken(true);
                      }}
                      className="h-9 px-3 rounded-lg bg-success text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedToken ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedToken ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}

              <form onSubmit={handleCreateToken} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-4 flex flex-col gap-1">
                  <label className="text-xs font-medium text-text-secondary">Token Name</label>
                  <input
                    type="text"
                    value={newTokenName}
                    onChange={(e) => setNewTokenName(e.target.value)}
                    placeholder="e.g. Mobile App Sync"
                    className="h-9 px-3 bg-bg border border-border rounded-lg text-xs text-text-primary outline-none focus:border-primary"
                  />
                </div>
                <div className="md:col-span-4 flex flex-col gap-1">
                  <label className="text-xs font-medium text-text-secondary">Scopes</label>
                  <div className="flex items-center gap-2 h-9 flex-wrap">
                    {SCOPE_OPTIONS.map((scope) => {
                      const active = newTokenScopes.includes(scope);
                      return (
                        <button
                          key={scope}
                          type="button"
                          onClick={() =>
                            setNewTokenScopes((prev) =>
                              prev.includes(scope)
                                ? prev.filter((s) => s !== scope)
                                : [...prev, scope]
                            )
                          }
                          className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                            active
                              ? 'bg-primary/15 border-primary text-primary font-semibold'
                              : 'bg-bg border-border text-text-muted'
                          }`}
                        >
                          {scope}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="md:col-span-2 flex flex-col gap-1">
                  <label className="text-xs font-medium text-text-secondary">Expires (days)</label>
                  <input
                    type="number"
                    min="0"
                    max="3650"
                    value={newTokenExpiry}
                    onChange={(e) => setNewTokenExpiry(e.target.value)}
                    placeholder="Never"
                    className="h-9 px-3 bg-bg border border-border rounded-lg text-xs text-text-primary outline-none focus:border-primary"
                  />
                </div>
                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-9 rounded-lg bg-primary text-white text-xs font-semibold inline-flex items-center justify-center gap-1 hover:bg-primary-dark disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Generate
                  </button>
                </div>
              </form>

              <div className="flex flex-col divide-y divide-border border-t border-border pt-2">
                {serviceTokens.length === 0 ? (
                  <div className="py-6 text-center text-xs text-text-muted">No API tokens issued yet</div>
                ) : (
                  serviceTokens.map((t) => (
                    <div key={t._id} className="py-3 flex items-center justify-between gap-3 flex-wrap">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-text-primary">{t.name}</span>
                          <code className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-bg border border-border text-text-secondary">
                            {t.prefix}•••
                          </code>
                        </div>
                        <div className="text-[11px] text-text-muted mt-0.5 flex items-center gap-2 flex-wrap">
                          <span>Scopes: {t.scopes.join(', ')}</span>
                          <span>· Expires: {t.expiresAt ? new Date(t.expiresAt).toLocaleDateString() : 'Never'}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeleteToken(t._id)}
                        className="h-8 px-3 rounded-lg bg-danger/10 text-danger text-xs font-medium hover:bg-danger/20"
                      >
                        Revoke
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* === PRICING === */}
        {activeTab === 'pricing' && (
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h1 className="font-heading text-xl sm:text-2xl font-bold text-text-primary">
                  Pricing Plans
                </h1>
                <p className="text-xs sm:text-sm text-text-secondary">
                  Configure public pricing tiers and per-plan daily upload limits
                </p>
              </div>
              {isSuperAdmin && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddPlan}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-bg-card border border-border text-xs font-medium text-text-primary hover:bg-bg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Plan
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSavePricing}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save Pricing
                  </button>
                </div>
              )}
            </div>

            {!isSuperAdmin && (
              <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-warning/10 border border-warning/30 text-xs text-text-primary">
                <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
                <span>Read-only view — only a Superadmin can edit pricing plans.</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {plans.map((plan, idx) => (
                <div
                  key={idx}
                  className={`p-5 rounded-xl bg-bg-card border flex flex-col gap-3 ${
                    plan.highlighted ? 'border-primary ring-1 ring-primary/30' : 'border-border'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={plan.name}
                      onChange={(e) => updatePlanField(idx, 'name', e.target.value)}
                      className="font-heading text-base font-bold bg-transparent text-text-primary border-b border-transparent focus:border-primary outline-none flex-1 min-w-0"
                    />
                    {plans.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setPlans((prev) => prev.filter((_, i) => i !== idx))}
                        className="w-7 h-7 rounded-md bg-bg text-text-muted hover:text-danger hover:bg-danger/10 flex items-center justify-center"
                        title="Remove plan"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={plan.id}
                    onChange={(e) => updatePlanField(idx, 'id', e.target.value)}
                    placeholder="plan id"
                    className="h-8 px-2.5 bg-bg border border-border rounded-lg text-[11px] font-mono text-text-secondary outline-none"
                  />

                  <input
                    type="text"
                    value={plan.tagline}
                    onChange={(e) => updatePlanField(idx, 'tagline', e.target.value)}
                    placeholder="Short tagline"
                    className="h-9 px-3 bg-bg border border-border rounded-lg text-xs text-text-primary outline-none"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1 text-[11px] text-text-secondary">
                      Price (MMK/mo)
                      <input
                        type="number"
                        min="0"
                        value={plan.monthlyPriceMMK}
                        onChange={(e) => updatePlanField(idx, 'monthlyPriceMMK', Number(e.target.value))}
                        className="h-9 px-2.5 bg-bg border border-border rounded-lg text-xs font-mono text-text-primary outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-text-secondary">
                      Price (USD/mo)
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={plan.monthlyPriceUSD}
                        onChange={(e) => updatePlanField(idx, 'monthlyPriceUSD', Number(e.target.value))}
                        className="h-9 px-2.5 bg-bg border border-border rounded-lg text-xs font-mono text-text-primary outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-text-secondary">
                      Daily Limit (0=∞)
                      <input
                        type="number"
                        min="0"
                        value={plan.dailyUploadLimit}
                        onChange={(e) => updatePlanField(idx, 'dailyUploadLimit', Number(e.target.value))}
                        className="h-9 px-2.5 bg-bg border border-border rounded-lg text-xs font-mono text-text-primary outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-text-secondary">
                      Max Folders (0=∞)
                      <input
                        type="number"
                        min="0"
                        value={plan.maxFolders}
                        onChange={(e) => updatePlanField(idx, 'maxFolders', Number(e.target.value))}
                        className="h-9 px-2.5 bg-bg border border-border rounded-lg text-xs font-mono text-text-primary outline-none"
                      />
                    </label>
                  </div>

                  <label className="flex flex-col gap-1 text-[11px] text-text-secondary">
                    Features (one per line)
                    <textarea
                      rows={4}
                      value={(plan.features || []).join('\n')}
                      onChange={(e) =>
                        updatePlanField(
                          idx,
                          'features',
                          e.target.value.split('\n')
                        )
                      }
                      className="p-2.5 bg-bg border border-border rounded-lg text-xs text-text-primary outline-none resize-y"
                    />
                  </label>

                  <div className="flex items-center gap-4 text-xs text-text-secondary pt-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={plan.highlighted}
                        onChange={(e) => updatePlanField(idx, 'highlighted', e.target.checked)}
                      />
                      Highlighted
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={plan.active}
                        onChange={(e) => updatePlanField(idx, 'active', e.target.checked)}
                      />
                      Active
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* === SETTINGS === */}
        {activeTab === 'settings' && (
          <div className="flex flex-col gap-5 max-w-[760px]">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h1 className="font-heading text-xl sm:text-2xl font-bold text-text-primary">
                  Site Settings
                </h1>
                <p className="text-xs sm:text-sm text-text-secondary">
                  Control registrations, maintenance mode, defaults, and announcements
                </p>
              </div>
              {isSuperAdmin && (
                <button
                  type="button"
                  disabled={busy || !siteSettings}
                  onClick={handleSaveSettings}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Settings
                </button>
              )}
            </div>

            {!isSuperAdmin && (
              <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-warning/10 border border-warning/30 text-xs text-text-primary">
                <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
                <span>Read-only view — only a Superadmin can edit site settings.</span>
              </div>
            )}

            {!siteSettings ? (
              <div className="py-12 text-center text-xs text-text-muted">Loading settings...</div>
            ) : (
              <>
                <div className="bg-bg-card rounded-xl border border-border p-5 flex flex-col gap-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="flex flex-col gap-1.5 text-xs font-medium text-text-primary">
                      Site Name
                      <input
                        type="text"
                        value={siteSettings.siteName}
                        onChange={(e) => setSiteSettings({ ...siteSettings, siteName: e.target.value })}
                        className="h-10 px-3 bg-bg border border-border rounded-lg text-sm outline-none focus:border-primary"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 text-xs font-medium text-text-primary">
                      Default Currency
                      <select
                        value={siteSettings.defaultCurrency}
                        onChange={(e) =>
                          setSiteSettings({
                            ...siteSettings,
                            defaultCurrency: e.target.value as SiteSettings['defaultCurrency'],
                          })
                        }
                        className="h-10 px-3 bg-bg border border-border rounded-lg text-sm outline-none focus:border-primary"
                      >
                        {['MMK', 'USD', 'EUR', 'GBP', 'JPY', 'THB'].map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1.5 text-xs font-medium text-text-primary">
                      Default Daily Upload Limit (0 = unlimited)
                      <input
                        type="number"
                        min="0"
                        max="1000"
                        value={siteSettings.defaultDailyUploadLimit}
                        onChange={(e) =>
                          setSiteSettings({
                            ...siteSettings,
                            defaultDailyUploadLimit: Number(e.target.value),
                          })
                        }
                        className="h-10 px-3 bg-bg border border-border rounded-lg text-sm font-mono outline-none focus:border-primary"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 text-xs font-medium text-text-primary">
                      Max File Size (MB)
                      <input
                        type="number"
                        min="1"
                        max="50"
                        value={siteSettings.maxFileSizeMB}
                        onChange={(e) =>
                          setSiteSettings({
                            ...siteSettings,
                            maxFileSizeMB: Number(e.target.value),
                          })
                        }
                        className="h-10 px-3 bg-bg border border-border rounded-lg text-sm font-mono outline-none focus:border-primary"
                      />
                    </label>
                  </div>

                  <div className="pt-2">
                    <ToggleRow
                      label="Allow New Registrations"
                      description="When disabled, POST /api/v1/auth/register returns 403."
                      checked={siteSettings.allowRegistrations}
                      onChange={(val) => setSiteSettings({ ...siteSettings, allowRegistrations: val })}
                    />
                    <ToggleRow
                      label="Maintenance Mode"
                      description="Temporarily blocks bill uploads for non-admin users."
                      checked={siteSettings.maintenanceMode}
                      onChange={(val) => setSiteSettings({ ...siteSettings, maintenanceMode: val })}
                    />
                  </div>

                  <label className="flex flex-col gap-1.5 text-xs font-medium text-text-primary">
                    Maintenance Message
                    <input
                      type="text"
                      value={siteSettings.maintenanceMessage}
                      onChange={(e) =>
                        setSiteSettings({ ...siteSettings, maintenanceMessage: e.target.value })
                      }
                      className="h-10 px-3 bg-bg border border-border rounded-lg text-sm outline-none focus:border-primary"
                    />
                  </label>
                </div>

                <div className="bg-bg-card rounded-xl border border-border p-5 flex flex-col gap-4">
                  <ToggleRow
                    label="Announcement Banner"
                    description="Public announcement exposed via /api/v1/config/public."
                    checked={siteSettings.announcement.enabled}
                    onChange={(val) =>
                      setSiteSettings({
                        ...siteSettings,
                        announcement: { ...siteSettings.announcement, enabled: val },
                      })
                    }
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      value={siteSettings.announcement.type}
                      onChange={(e) =>
                        setSiteSettings({
                          ...siteSettings,
                          announcement: {
                            ...siteSettings.announcement,
                            type: e.target.value as 'info' | 'warning' | 'success',
                          },
                        })
                      }
                      className="h-10 px-3 bg-bg border border-border rounded-lg text-sm outline-none"
                    >
                      <option value="info">Info</option>
                      <option value="warning">Warning</option>
                      <option value="success">Success</option>
                    </select>
                    <input
                      type="text"
                      value={siteSettings.announcement.message}
                      onChange={(e) =>
                        setSiteSettings({
                          ...siteSettings,
                          announcement: { ...siteSettings.announcement, message: e.target.value },
                        })
                      }
                      placeholder="Announcement text..."
                      className="sm:col-span-2 h-10 px-3 bg-bg border border-border rounded-lg text-sm outline-none focus:border-primary"
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* Edit Plan & Quota Modal */}
      {quotaModal && (() => {
        const availablePlans: PlanOption[] = planOptions.length
          ? planOptions
          : [{ id: 'free', name: 'Free', dailyUploadLimit: globalLimit, maxFolders: 10, monthlyPriceMMK: 0, active: true }];
        const selectedPlan = availablePlans.find((p) => p.id === quotaModal.planId);
        const parsedCustom = Number(quotaModal.customQuota.trim());
        const hasValidCustom =
          quotaModal.useCustomQuota &&
          quotaModal.customQuota.trim() !== '' &&
          Number.isInteger(parsedCustom) &&
          parsedCustom >= 0 &&
          parsedCustom <= 1000;
        const effectiveLimit = quotaModal.useCustomQuota
          ? hasValidCustom
            ? parsedCustom
            : null
          : selectedPlan?.dailyUploadLimit ?? globalLimit;

        return (
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setQuotaModal(null)}
          >
            <form
              onSubmit={handleSaveQuotaAndPlan}
              onClick={(e) => e.stopPropagation()}
              className="bg-bg-card border border-border rounded-2xl shadow-2xl w-full max-w-[460px] max-h-[90vh] overflow-y-auto p-5 flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-heading text-lg font-bold text-text-primary">
                    Edit Plan & Quota
                  </h3>
                  <p className="text-xs text-text-secondary truncate mt-0.5">
                    {quotaModal.user.displayName || quotaModal.user.email.split('@')[0]} · {quotaModal.user.email}
                  </p>
                  <p className="text-[11px] text-text-muted mt-0.5">
                    {quotaModal.user.todayUploadCount} uploads today · {quotaModal.user.folderCount} folders
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuotaModal(null)}
                  aria-label="Close modal"
                  className="w-8 h-8 rounded-lg bg-bg border border-border flex items-center justify-center text-text-muted hover:text-text-primary shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Subscription Plan */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-text-primary">Subscription Plan</span>
                <div className="flex flex-col gap-2">
                  {availablePlans.map((p) => {
                    const selected = quotaModal.planId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setQuotaModal({ ...quotaModal, planId: p.id })}
                        className={`w-full p-3 rounded-xl border text-left transition-colors flex items-center justify-between gap-3 ${
                          selected
                            ? 'border-primary bg-primary/10'
                            : 'border-border bg-bg hover:border-primary/40'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                              selected ? 'border-primary bg-primary' : 'border-text-muted'
                            }`}
                          >
                            {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-semibold text-text-primary">{p.name}</span>
                              {p.active === false && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-warning/15 text-warning font-medium">
                                  Inactive
                                </span>
                              )}
                            </div>
                            <span className="block text-[11px] text-text-muted">
                              {p.dailyUploadLimit === 0 ? 'Unlimited' : p.dailyUploadLimit}/day ·{' '}
                              {!p.maxFolders ? 'Unlimited' : p.maxFolders} folders
                            </span>
                          </div>
                        </div>
                        <span className="text-xs font-mono font-semibold text-text-primary shrink-0">
                          {p.monthlyPriceMMK
                            ? `${formatCurrency(p.monthlyPriceMMK, 'MMK')}/mo`
                            : 'Free'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Daily Upload Limit */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-text-primary">Daily Upload Limit</span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-bg border border-border">
                  <button
                    type="button"
                    onClick={() => setQuotaModal({ ...quotaModal, useCustomQuota: false })}
                    className={`h-8 rounded-md text-xs font-medium transition-colors ${
                      !quotaModal.useCustomQuota
                        ? 'bg-primary text-white'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    Plan Default
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQuotaModal({
                        ...quotaModal,
                        useCustomQuota: true,
                        customQuota:
                          quotaModal.customQuota !== ''
                            ? quotaModal.customQuota
                            : String(selectedPlan?.dailyUploadLimit ?? globalLimit),
                      })
                    }
                    className={`h-8 rounded-md text-xs font-medium transition-colors ${
                      quotaModal.useCustomQuota
                        ? 'bg-primary text-white'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    Custom Override
                  </button>
                </div>

                {quotaModal.useCustomQuota && (
                  <div className="flex flex-col gap-2 pt-1">
                    <input
                      type="number"
                      min="0"
                      max="1000"
                      value={quotaModal.customQuota}
                      onChange={(e) => setQuotaModal({ ...quotaModal, customQuota: e.target.value })}
                      placeholder="0 = unlimited, 1–1000"
                      autoFocus
                      className="h-10 px-3 bg-bg border border-border rounded-lg text-sm font-mono text-text-primary outline-none focus:border-primary"
                    />
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[
                        { label: 'Unlimited (0)', value: '0' },
                        { label: '10', value: '10' },
                        { label: '50', value: '50' },
                        { label: '100', value: '100' },
                      ].map((preset) => (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() => setQuotaModal({ ...quotaModal, customQuota: preset.value })}
                          className={`h-7 px-2.5 rounded-md text-[11px] font-medium border transition-colors ${
                            quotaModal.customQuota === preset.value
                              ? 'border-primary bg-primary/15 text-primary'
                              : 'border-border bg-bg text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Effective Summary Box */}
              <div className="p-3 rounded-xl bg-bg border border-border flex flex-col gap-1">
                <div className="text-xs text-text-primary">
                  <span className="text-text-secondary">Effective quota: </span>
                  <span className="font-semibold">
                    {selectedPlan?.name || quotaModal.planId}
                  </span>
                  {' · '}
                  <span className="font-mono font-semibold text-primary">
                    {effectiveLimit === null
                      ? 'Invalid value'
                      : effectiveLimit === 0
                        ? 'Unlimited/day'
                        : `${effectiveLimit} uploads/day`}
                  </span>
                  <span className="text-text-muted">
                    {' '}({quotaModal.useCustomQuota ? 'custom override' : 'plan default'})
                  </span>
                </div>
                {quotaModal.user.role !== 'user' && (
                  <p className="text-[11px] text-text-muted">
                    Staff accounts (Admin / Superadmin) bypass daily upload limits.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setQuotaModal(null)}
                  className="h-9 px-4 rounded-lg border border-border bg-bg text-xs text-text-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 px-4 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark disabled:opacity-50"
                >
                  Save Plan & Quota
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Full-size Image Preview Modal */}
      {previewImg && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImg(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewImg}
            alt="Full preview"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[90vh] rounded-xl object-contain"
          />
        </div>
      )}

      {/* Ban / Suspend Reason Modal */}
      {moderationModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setModerationModal(null)}
        >
          <form
            onSubmit={handleModerationSubmit}
            onClick={(e) => e.stopPropagation()}
            className="bg-bg-card border border-border rounded-2xl shadow-2xl w-full max-w-[420px] p-5 flex flex-col gap-4"
          >
            <h3 className="font-heading text-lg font-bold text-text-primary">
              {moderationModal.action === 'ban' ? 'Ban User' : 'Suspend User'}
            </h3>
            <p className="text-xs text-text-secondary">
              {moderationModal.action === 'ban'
                ? `Permanently block ${moderationModal.user.email} and revoke active sessions immediately.`
                : `Temporarily suspend ${moderationModal.user.email} and block access until unsuspended.`}
            </p>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-text-primary">
              Reason (optional)
              <input
                type="text"
                maxLength={200}
                value={moderationModal.reason}
                onChange={(e) =>
                  setModerationModal({ ...moderationModal, reason: e.target.value })
                }
                placeholder="e.g. Repeated spam uploads"
                autoFocus
                className="h-10 px-3 bg-bg border border-border rounded-lg text-sm outline-none focus:border-primary"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModerationModal(null)}
                className="h-9 px-4 rounded-lg border border-border bg-bg text-xs text-text-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`h-9 px-4 rounded-lg text-white text-xs font-semibold disabled:opacity-50 ${
                  moderationModal.action === 'ban' ? 'bg-danger' : 'bg-warning'
                }`}
              >
                {moderationModal.action === 'ban' ? 'Confirm Ban' : 'Confirm Suspend'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
