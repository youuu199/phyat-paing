import { useState, useEffect, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Settings, DollarSign, Bell, Palette, Download, Save, Lock,
  FileSpreadsheet, Shield, CreditCard, Check, RefreshCw, Sparkles,
  AlertTriangle, Folder as FolderIcon, Upload,
} from 'lucide-react';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/Toast';
import { useThemeStore, getTheme } from '../hooks/useTheme';
import { getCachedCurrency, setCachedCurrency } from '../hooks/useCurrency';
import { formatCurrency } from '../utils/currency';
import type { UserPlanResponse } from '../types';

interface SettingsData {
  currency: string;
  theme: string;
  budgetAlerts: {
    enabled: boolean;
    monthlyLimit: number;
    categoryLimits: Record<string, number>;
  };
}

const CURRENCY_OPTIONS = [
  { value: 'USD', label: 'US Dollar', symbol: '$' },
  { value: 'EUR', label: 'Euro', symbol: '€' },
  { value: 'GBP', label: 'British Pound', symbol: '£' },
  { value: 'MMK', label: 'Myanmar Kyat', symbol: 'K' },
  { value: 'JPY', label: 'Japanese Yen', symbol: '¥' },
  { value: 'THB', label: 'Thai Baht', symbol: '฿' },
];

const THEME_OPTIONS = [
  { value: 'system', label: 'System', icon: '💻', description: 'Follow your device settings' },
  { value: 'light', label: 'Light', icon: '☀️', description: 'Always use light mode' },
  { value: 'dark', label: 'Dark', icon: '🌙', description: 'Always use dark mode' },
];

const CATEGORIES = ['Electricity', 'Water', 'Internet', 'Phone', 'Shopping', 'Other'];

const TABS = [
  { id: 'currency', label: 'Currency', icon: DollarSign },
  { id: 'plan', label: 'Plan & Quota', icon: CreditCard },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'budget', label: 'Budget Alerts', icon: Bell },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'export', label: 'Export', icon: Download },
];

const VALID_TAB_IDS = new Set(TABS.map((t) => t.id));

export default function SettingsPage() {
  const { apiFetch } = useAuth();
  const { toast } = useToast();
  const { theme: globalTheme, setTheme: setGlobalTheme } = useThemeStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab');
  const activeTab = rawTab && VALID_TAB_IDS.has(rawTab) ? rawTab : 'currency';
  const [settings, setSettings] = useState<SettingsData>(() => ({
    currency: getCachedCurrency(),
    theme: globalTheme || 'system',
    budgetAlerts: { enabled: true, monthlyLimit: 0, categoryLimits: {} },
  }));
  const [saving, setSaving] = useState(false);

  // Plan & Quota (read-only)
  const [planData, setPlanData] = useState<UserPlanResponse | null>(null);
  const [planLoading, setPlanLoading] = useState(false);

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  // Export
  const [exporting, setExporting] = useState(false);

  const loadPlan = useCallback(async () => {
    setPlanLoading(true);
    try {
      const res = await apiFetch('/api/v1/users/plan');
      if (res.ok) {
        const data: UserPlanResponse = await res.json();
        setPlanData(data);
      }
    } catch (err) {
      console.error('Failed to load plan:', err);
    } finally {
      setPlanLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadSettings();
    loadPlan();
  }, [apiFetch, loadPlan]);

  async function loadSettings() {
    try {
      const res = await apiFetch('/api/v1/users/me');
      if (res.ok) {
        const data = await res.json();
        const resolvedCurrency = data.currency || 'MMK';
        setCachedCurrency(resolvedCurrency);
        setSettings({
          currency: resolvedCurrency,
          theme: data.theme || 'system',
          budgetAlerts: {
            enabled: data.budgetAlerts?.enabled ?? true,
            monthlyLimit: data.budgetAlerts?.monthlyLimit ?? 0,
            categoryLimits: data.budgetAlerts?.categoryLimits || {},
          },
        });
        // Apply theme globally only when it actually changed
        const nextTheme = data.theme || 'system';
        if (nextTheme !== getTheme()) {
          setGlobalTheme(nextTheme);
        }
      }
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await apiFetch('/api/v1/users/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (res.ok) {
        setCachedCurrency(settings.currency);
        toast('Settings saved', 'success');
      } else {
        const data = await res.json().catch(() => ({}));
        toast(data.error || 'Failed to save', 'error');
      }
    } catch (err: any) {
      toast(err.message || 'Failed to save', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      toast('Fill in all password fields', 'error');
      return;
    }
    if (newPassword.length < 8) {
      toast('New password must be at least 8 characters', 'error');
      return;
    }
    if (!/\d/.test(newPassword)) {
      toast('New password must contain at least one number', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast('Passwords do not match', 'error');
      return;
    }

    setChangingPassword(true);
    try {
      const res = await apiFetch('/api/v1/users/password', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (res.ok) {
        toast('Password changed successfully', 'success');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        const data = await res.json().catch(() => ({}));
        toast(data.error || 'Failed to change password', 'error');
      }
    } catch (err: any) {
      toast(err.message || 'Failed to change password', 'error');
    } finally {
      setChangingPassword(false);
    }
  }

  async function handleExportCSV() {
    setExporting(true);
    try {
      const res = await apiFetch('/api/v1/bills?limit=1000');
      if (!res.ok) {
        toast('Failed to fetch bills', 'error');
        return;
      }
      const data = await res.json();
      const bills = data?.bills || data || [];
      if (!bills || bills.length === 0) {
        toast('No bills to export', 'error');
        return;
      }

      const headers = ['Title', 'Amount', 'Category', 'Due Date', 'Paid', 'Recurring', 'Created At'];
      const rows = bills.map((b: any) => [
        `"${(b.title || '').replace(/"/g, '""')}"`,
        b.amount,
        b.category,
        b.dueDate ? new Date(b.dueDate).toISOString().split('T')[0] : '',
        b.isPaid ? 'Yes' : 'No',
        b.isRecurring ? b.recurringInterval : 'No',
        new Date(b.createdAt).toISOString().split('T')[0],
      ]);

      const csv = [headers.join(','), ...rows.map((r: any[]) => r.join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bills-export-${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      URL.revokeObjectURL(url);

      toast(`Exported ${bills.length} bills`, 'success');
    } catch (err: any) {
      toast(err.message || 'Export failed', 'error');
    } finally {
      setExporting(false);
    }
  }

  const symbol = CURRENCY_OPTIONS.find(c => c.value === settings.currency)?.symbol || '$';

  return (
    <div className="page">
      <div className="page-header">
        <div className="page-header-row">
          <h1 className="page-title">
            <Settings size={24} />
            Settings
          </h1>
          {activeTab !== 'plan' && (
            <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
              <Save size={16} />
              {saving ? 'Saving...' : 'Save All'}
            </button>
          )}
        </div>
        <p className="page-subtitle">Customize your experience</p>
      </div>

      <div className="settings-layout">
        {/* Tabs */}
        <div className="settings-tabs">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setSearchParams({ tab: tab.id }, { replace: true });
              }}
              className={`settings-tab ${activeTab === tab.id ? 'active' : ''}`}
            >
              <tab.icon size={18} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="settings-content">
          {/* Currency */}
          {activeTab === 'currency' && (
            <div className="settings-card">
              <h2 className="section-title">
                <DollarSign size={18} />
                Currency
              </h2>
              <p className="section-desc">Choose your preferred currency for displaying amounts</p>
              <div className="currency-grid">
                {CURRENCY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    className={`currency-option ${settings.currency === opt.value ? 'active' : ''}`}
                    onClick={() => setSettings(prev => ({ ...prev, currency: opt.value }))}
                  >
                    <span className="currency-symbol">{opt.symbol}</span>
                    <span className="currency-label">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Plan & Quota (Read-only) */}
          {activeTab === 'plan' && (
            <div className="flex flex-col gap-5">
              {/* Current Plan & Live Quota */}
              <div className="bg-bg-card border border-border rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <CreditCard className="w-[18px] h-[18px] text-primary shrink-0" />
                      <h2 className="font-heading text-base sm:text-lg font-bold text-text-primary m-0">
                        {planData ? planData.currentPlan.name : 'Current Plan'}
                      </h2>
                      {planData?.isStaff && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/15 text-primary">
                          Staff · Unlimited
                        </span>
                      )}
                      {planData && !planData.isStaff && planData.quota.quotaSource === 'custom' && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-accent/15 text-accent">
                          Custom Quota
                        </span>
                      )}
                      {planData?.currentPlan.active === false && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-warning/15 text-warning">
                          Inactive Tier
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-text-secondary mt-1 m-0">
                      {planData?.currentPlan.tagline || 'View your current subscription tier and daily usage limits'}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    {planData && (
                      <div className="text-right">
                        <div className="font-heading text-lg font-bold text-text-primary font-mono leading-tight">
                          {planData.currentPlan.monthlyPriceMMK > 0
                            ? `${formatCurrency(planData.currentPlan.monthlyPriceMMK, 'MMK')}/mo`
                            : 'Free'}
                        </div>
                        {planData.currentPlan.monthlyPriceUSD > 0 && (
                          <div className="text-[11px] text-text-muted font-mono">
                            ~${planData.currentPlan.monthlyPriceUSD}/mo
                          </div>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={loadPlan}
                      disabled={planLoading}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-bg border border-border text-xs font-medium text-text-primary hover:border-primary/50 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${planLoading ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>
                </div>

                {planLoading && !planData ? (
                  <div className="py-8 text-center text-xs text-text-muted">Loading plan & quota...</div>
                ) : planData ? (
                  <>
                    {planData.maintenanceMode && !planData.isStaff && (
                      <div className="flex items-start gap-2.5 p-3 rounded-xl bg-warning/10 border border-warning/30 text-xs text-text-primary">
                        <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                        <span>{planData.maintenanceMessage || 'Uploads are temporarily paused for maintenance.'}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Daily AI Uploads Usage */}
                      {(() => {
                        const q = planData.quota;
                        const pct = q.isUnlimitedUploads || q.effectiveDailyLimit <= 0
                          ? 0
                          : Math.min(100, Math.round((q.todayUploadCount / q.effectiveDailyLimit) * 100));
                        const barColor = pct >= 100 ? 'bg-danger' : pct >= 75 ? 'bg-warning' : 'bg-primary';
                        return (
                          <div className="p-4 rounded-xl bg-bg border border-border flex flex-col gap-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                                <Upload className="w-3.5 h-3.5 text-primary" />
                                Daily AI Uploads
                              </span>
                              <span className="text-[11px] font-mono text-text-secondary">
                                {q.isUnlimitedUploads
                                  ? `${q.todayUploadCount} used · Unlimited`
                                  : `${q.todayUploadCount} / ${q.effectiveDailyLimit}`}
                              </span>
                            </div>

                            <div className="w-full h-2 rounded-full bg-border overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${q.isUnlimitedUploads ? 'bg-success' : barColor}`}
                                style={{ width: q.isUnlimitedUploads ? '100%' : `${pct}%` }}
                              />
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted">
                              <span>
                                {q.isUnlimitedUploads
                                  ? 'No daily upload limit'
                                  : q.remainingUploadsToday === 0
                                    ? 'Limit reached for today'
                                    : `${q.remainingUploadsToday} left today`}
                              </span>
                              <span>Resets daily at 00:00 UTC</span>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Folders & Bills Usage */}
                      {(() => {
                        const q = planData.quota;
                        const fPct = q.isUnlimitedFolders || q.maxFolders <= 0
                          ? 0
                          : Math.min(100, Math.round((q.folderCount / q.maxFolders) * 100));
                        const fColor = fPct >= 100 ? 'bg-danger' : fPct >= 75 ? 'bg-warning' : 'bg-primary';
                        return (
                          <div className="p-4 rounded-xl bg-bg border border-border flex flex-col gap-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                                <FolderIcon className="w-3.5 h-3.5 text-primary" />
                                Folders & Bills
                              </span>
                              <span className="text-[11px] font-mono text-text-secondary">
                                {q.isUnlimitedFolders
                                  ? `${q.folderCount} · Unlimited`
                                  : `${q.folderCount} / ${q.maxFolders} folders`}
                              </span>
                            </div>

                            <div className="w-full h-2 rounded-full bg-border overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${q.isUnlimitedFolders ? 'bg-success' : fColor}`}
                                style={{ width: q.isUnlimitedFolders ? '100%' : `${fPct}%` }}
                              />
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted">
                              <span>{q.totalBills} total bills tracked</span>
                              <span>{q.isUnlimitedFolders ? 'Unlimited folders' : `${Math.max(0, q.maxFolders - q.folderCount)} folders remaining`}</span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="flex items-center justify-between gap-3 flex-wrap px-3.5 py-2.5 rounded-xl bg-bg border border-border text-xs text-text-secondary">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <AlertTriangle className="w-4 h-4 text-text-muted shrink-0 mt-0.5" />
                        <span>
                          Plans and daily quotas are managed by your administrator. Contact your admin if you need an upgrade or custom limit.
                        </span>
                      </div>
                      <Link
                        to="/support"
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline whitespace-nowrap shrink-0"
                      >
                        Message Admin →
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className="py-6 text-center text-xs text-text-muted">
                    Could not load plan details. Click Refresh to try again.
                  </div>
                )}
              </div>

              {/* Available Plans Comparison */}
              {planData && planData.plans.length > 0 && (
                <div className="bg-bg-card border border-border rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
                  <div>
                    <h2 className="font-heading text-base font-bold text-text-primary m-0 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-primary" />
                      Available Plans
                    </h2>
                    <p className="text-xs text-text-secondary mt-1 m-0">
                      Compare features and limits across all active plans
                    </p>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {planData.plans.map((p) => {
                      const isCurrent = p.id === planData.currentPlan.id;
                      return (
                        <div
                          key={p.id}
                          className={`p-4 rounded-xl bg-bg border flex flex-col gap-3 ${
                            isCurrent
                              ? 'border-primary ring-1 ring-primary/30'
                              : 'border-border'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="font-heading text-sm font-bold text-text-primary m-0">
                                {p.name}
                              </h3>
                              {p.tagline && (
                                <p className="text-[11px] text-text-secondary mt-0.5 m-0">
                                  {p.tagline}
                                </p>
                              )}
                            </div>
                            {isCurrent ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary text-white whitespace-nowrap shrink-0">
                                Current Plan
                              </span>
                            ) : p.highlighted ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/15 text-primary whitespace-nowrap shrink-0">
                                Popular
                              </span>
                            ) : null}
                          </div>

                          <div>
                            <div className="font-heading text-xl font-bold text-text-primary font-mono">
                              {p.monthlyPriceMMK > 0
                                ? `${formatCurrency(p.monthlyPriceMMK, 'MMK')}/mo`
                                : 'Free'}
                            </div>
                            {p.monthlyPriceUSD > 0 && (
                              <div className="text-[11px] text-text-muted font-mono">
                                ~${p.monthlyPriceUSD}/mo
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 text-[11px] font-medium text-text-secondary flex-wrap pt-2 border-t border-border">
                            <span>{p.dailyUploadLimit === 0 ? 'Unlimited/day' : `${p.dailyUploadLimit}/day`}</span>
                            <span>·</span>
                            <span>{p.maxFolders === 0 ? 'Unlimited folders' : `${p.maxFolders} folders`}</span>
                          </div>

                          {p.features.length > 0 && (
                            <ul className="flex flex-col gap-1.5 m-0 p-0 list-none mt-auto">
                              {p.features.map((feat, idx) => (
                                <li key={idx} className="flex items-start gap-2 text-xs text-text-secondary">
                                  <Check className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
                                  <span>{feat}</span>
                                </li>
                              ))}
                            </ul>
                          )}

                          {!isCurrent && (
                            <Link
                              to={`/support?new=upgrade&plan=${encodeURIComponent(p.id)}`}
                              className="mt-2 h-9 px-3 rounded-lg bg-primary/15 text-primary hover:bg-primary hover:text-white transition-colors text-xs font-semibold flex items-center justify-center no-underline"
                            >
                              Request {p.name}
                            </Link>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Appearance */}
          {activeTab === 'appearance' && (
            <div className="settings-card">
              <h2 className="section-title">
                <Palette size={18} />
                Theme
              </h2>
              <p className="section-desc">Select your preferred color theme</p>
              <div className="theme-options">
                {THEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    className={`theme-option ${settings.theme === opt.value ? 'active' : ''}`}
                    onClick={async () => {
                      setSettings(prev => ({ ...prev, theme: opt.value }));
                      setGlobalTheme(opt.value);
                      // Auto-save to backend
                      try {
                        await apiFetch('/api/v1/users/settings', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ theme: opt.value }),
                        });
                      } catch { /* silent */ }
                    }}
                  >
                    <span className="theme-icon">{opt.icon}</span>
                    <span className="theme-label">{opt.label}</span>
                    <span className="theme-desc">{opt.description}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Budget Alerts */}
          {activeTab === 'budget' && (
            <div className="settings-card">
              <h2 className="section-title">
                <Bell size={18} />
                Budget Alerts
              </h2>
              <p className="section-desc">Get notified when spending exceeds your limits</p>

              <div className="form-group">
                <label className="toggle-label">
                  <input
                    type="checkbox"
                    className="toggle-input"
                    checked={settings.budgetAlerts.enabled}
                    onChange={(e) =>
                      setSettings(prev => ({
                        ...prev,
                        budgetAlerts: { ...prev.budgetAlerts, enabled: e.target.checked },
                      }))
                    }
                  />
                  <span className="toggle-switch" />
                  <span>Enable budget alerts</span>
                </label>
              </div>

              {settings.budgetAlerts.enabled && (
                <>
                  <div className="form-group">
                    <label className="form-label">Monthly Budget Limit</label>
                    <div className="input-with-prefix">
                      <span className="input-prefix">{symbol}</span>
                      <input
                        type="number"
                        className="form-input with-prefix"
                        value={settings.budgetAlerts.monthlyLimit || ''}
                        onChange={(e) =>
                          setSettings(prev => ({
                            ...prev,
                            budgetAlerts: {
                              ...prev.budgetAlerts,
                              monthlyLimit: parseFloat(e.target.value) || 0,
                            },
                          }))
                        }
                        placeholder="0 = no limit"
                        min="0"
                        step="10"
                      />
                    </div>
                    <span className="form-hint">Set to 0 for no monthly limit</span>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Category Limits</label>
                    <div className="category-limits">
                      {CATEGORIES.map((cat) => (
                        <div key={cat} className="category-limit-row">
                          <span className="category-name">{cat}</span>
                          <div className="input-with-prefix small">
                            <span className="input-prefix">{symbol}</span>
                            <input
                              type="number"
                              className="form-input with-prefix"
                              value={settings.budgetAlerts.categoryLimits[cat] || ''}
                              onChange={(e) => {
                                const num = parseFloat(e.target.value) || 0;
                                setSettings(prev => ({
                                  ...prev,
                                  budgetAlerts: {
                                    ...prev.budgetAlerts,
                                    categoryLimits: {
                                      ...prev.budgetAlerts.categoryLimits,
                                      [cat]: num,
                                    },
                                  },
                                }));
                              }}
                              placeholder="No limit"
                              min="0"
                              step="5"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                    <span className="form-hint">Set to 0 or leave empty for no category limit</span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Security */}
          {activeTab === 'security' && (
            <div className="settings-card">
              <h2 className="section-title">
                <Lock size={18} />
                Change Password
              </h2>
              <p className="section-desc">Update your password regularly to keep your account secure</p>
              <form onSubmit={handleChangePassword}>
                <div className="form-group">
                  <label className="form-label">Current Password</label>
                  <input
                    type="password"
                    className="form-input"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">New Password</label>
                  <input
                    type="password"
                    className="form-input"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 characters with 1 number"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Confirm New Password</label>
                  <input
                    type="password"
                    className="form-input"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={changingPassword || !currentPassword || !newPassword || !confirmPassword}
                >
                  <Lock size={16} />
                  {changingPassword ? 'Changing...' : 'Update Password'}
                </button>
              </form>
            </div>
          )}

          {/* Export */}
          {activeTab === 'export' && (
            <div className="settings-card">
              <h2 className="section-title">
                <Download size={18} />
                Data Export
              </h2>
              <p className="section-desc">Export your bill data for external use</p>

              <div className="export-options">
                <div className="export-card">
                  <div className="export-icon csv">
                    <FileSpreadsheet size={24} />
                  </div>
                  <div className="export-info">
                    <h3>Export as CSV</h3>
                    <p>Download all your bill data as a CSV spreadsheet file</p>
                  </div>
                  <button
                    className="btn btn-primary"
                    onClick={handleExportCSV}
                    disabled={exporting}
                  >
                    <Download size={16} />
                    {exporting ? 'Exporting...' : 'Download CSV'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
