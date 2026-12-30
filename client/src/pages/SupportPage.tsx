import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Paperclip,
  X,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  Sparkles,
  Image as ImageIcon,
} from 'lucide-react';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/Toast';
import { formatCurrency } from '../utils/currency';
import type {
  SupportTicketType,
  SupportTicketStatus,
  SupportTicketSummary,
  SupportTicketDetail,
  UserPlanResponse,
} from '../types';

const TYPE_LABELS: Record<SupportTicketType, string> = {
  upgrade: 'Upgrade',
  quota: 'Quota',
  bug: 'Bug',
  general: 'General',
};

const TYPE_BADGE_CLASSES: Record<SupportTicketType, string> = {
  upgrade: 'bg-primary/15 text-primary',
  quota: 'bg-accent/15 text-accent',
  bug: 'bg-danger/15 text-danger',
  general: 'bg-bg border border-border text-text-secondary',
};

function StatusBadge({ status }: { status: SupportTicketStatus }) {
  if (status === 'resolved') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-success/15 text-success whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3" />
        Resolved
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-danger/15 text-danger whitespace-nowrap">
        <XCircle className="w-3 h-3" />
        Rejected
      </span>
    );
  }
  if (status === 'replied') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/15 text-primary whitespace-nowrap">
        Replied
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-warning/15 text-warning whitespace-nowrap">
      <Clock className="w-3 h-3" />
      Open
    </span>
  );
}

function notifySupportUnread(unreadCount: number) {
  window.dispatchEvent(
    new CustomEvent('support-unread-changed', { detail: { unreadCount } })
  );
}

function formatShortDate(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function SupportPage() {
  const { apiFetch } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tickets, setTickets] = useState<SupportTicketSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketDetail | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);

  const [planData, setPlanData] = useState<UserPlanResponse | null>(null);

  // Reply state
  const [replyText, setReplyText] = useState('');
  const [replyFile, setReplyFile] = useState<File | null>(null);
  const [replying, setReplying] = useState(false);
  const replyFileRef = useRef<HTMLInputElement>(null);

  // New Ticket Modal state
  const [showNewModal, setShowNewModal] = useState(false);
  const [newType, setNewType] = useState<SupportTicketType>('general');
  const [newPlanId, setNewPlanId] = useState('');
  const [newDailyLimit, setNewDailyLimit] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [newFile, setNewFile] = useState<File | null>(null);
  const [newFilePreview, setNewFilePreview] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const newFileRef = useRef<HTMLInputElement>(null);

  // Lightbox preview
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/v1/support/tickets');
      if (res.ok) {
        const data = await res.json();
        setTickets(data.tickets || []);
        notifySupportUnread(Number(data.unreadCount) || 0);
      }
    } catch (err) {
      console.error('Failed to load tickets:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  const loadPlan = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/users/plan');
      if (res.ok) {
        const data: UserPlanResponse = await res.json();
        setPlanData(data);
      }
    } catch {
      // non-fatal
    }
  }, [apiFetch]);

  const loadThread = useCallback(
    async (id: string) => {
      setThreadLoading(true);
      try {
        const res = await apiFetch(`/api/v1/support/tickets/${id}`);
        if (res.ok) {
          const data = await res.json();
          setSelectedTicket(data.ticket);
          setTickets((prev) => {
            const next = prev.map((t) => (t._id === id ? { ...t, unreadByUser: false } : t));
            notifySupportUnread(next.filter((t) => t.unreadByUser).length);
            return next;
          });
        } else {
          toast('Failed to load conversation', 'error');
        }
      } finally {
        setThreadLoading(false);
      }
    },
    [apiFetch, toast]
  );

  useEffect(() => {
    loadTickets();
    loadPlan();
  }, [loadTickets, loadPlan]);

  // Pre-fill modal from URL query params (?new=upgrade&plan=pro)
  useEffect(() => {
    const newParam = searchParams.get('new');
    if (!newParam) return;
    if (['upgrade', 'quota', 'bug', 'general'].includes(newParam)) {
      const t = newParam as SupportTicketType;
      const planParam = searchParams.get('plan') || '';
      setNewType(t);
      setNewPlanId(planParam);
      if (t === 'upgrade' && planParam) {
        const matched = planData?.plans.find((p) => p.id === planParam);
        setNewSubject(`Upgrade request: ${matched?.name || planParam}`);
      } else if (t === 'quota') {
        setNewSubject('Quota increase request');
      } else {
        setNewSubject('');
      }
      setShowNewModal(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, planData]);

  // Cleanup preview blob URL
  useEffect(() => {
    if (!newFile) {
      setNewFilePreview(null);
      return;
    }
    const url = URL.createObjectURL(newFile);
    setNewFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [newFile]);

  const handleSelectTicket = (id: string) => {
    setSelectedId(id);
    setReplyText('');
    setReplyFile(null);
    loadThread(id);
  };

  const handleOpenNewModal = (presetType: SupportTicketType = 'general') => {
    setNewType(presetType);
    const firstOtherPlan = planData?.plans.find((p) => p.id !== planData.currentPlan.id);
    setNewPlanId(presetType === 'upgrade' ? firstOtherPlan?.id || '' : '');
    setNewDailyLimit('');
    setNewSubject(
      presetType === 'upgrade' && firstOtherPlan
        ? `Upgrade request: ${firstOtherPlan.name}`
        : presetType === 'quota'
          ? 'Quota increase request'
          : ''
    );
    setNewMessage('');
    setNewFile(null);
    setShowNewModal(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim()) {
      toast('Please enter a message', 'error');
      return;
    }
    if (newType === 'upgrade' && !newPlanId) {
      toast('Please choose a plan to upgrade to', 'error');
      return;
    }
    if (newType !== 'upgrade' && newType !== 'quota' && !newSubject.trim()) {
      toast('Please enter a subject', 'error');
      return;
    }

    setCreating(true);
    try {
      const formData = new FormData();
      formData.append('type', newType);
      formData.append('subject', newSubject.trim());
      formData.append('message', newMessage.trim());
      if (newType === 'upgrade') {
        formData.append('requestedPlanId', newPlanId);
      } else if (newType === 'quota' && newDailyLimit.trim() !== '') {
        formData.append('requestedDailyLimit', newDailyLimit.trim());
      }
      if (newFile) {
        formData.append('attachment', newFile);
      }

      const res = await apiFetch('/api/v1/support/tickets', {
        method: 'POST',
        body: formData,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to submit request', 'error');
        return;
      }

      toast('Request sent to admin team', 'success');
      setShowNewModal(false);
      setNewFile(null);
      setNewMessage('');
      setNewSubject('');
      await loadTickets();
      if (body.ticket?._id) {
        setSelectedId(body.ticket._id);
        setSelectedTicket(body.ticket);
      }
    } finally {
      setCreating(false);
    }
  };

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;

    setReplying(true);
    try {
      const formData = new FormData();
      formData.append('message', replyText.trim());
      if (replyFile) formData.append('attachment', replyFile);

      const res = await apiFetch(`/api/v1/support/tickets/${selectedTicket._id}/reply`, {
        method: 'POST',
        body: formData,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(body.error || 'Failed to send reply', 'error');
        return;
      }

      setSelectedTicket(body.ticket);
      setReplyText('');
      setReplyFile(null);
      await loadTickets();
    } finally {
      setReplying(false);
    }
  };

  const filteredTickets = tickets.filter((t) => {
    if (filter === 'open') return t.status === 'open' || t.status === 'replied';
    if (filter === 'resolved') return t.status === 'resolved' || t.status === 'rejected';
    return true;
  });

  return (
    <div className="flex flex-col h-full p-4 sm:p-6 gap-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="font-heading text-xl sm:text-2xl font-bold text-text-primary flex items-center gap-2 m-0">
            <MessageSquare className="w-6 h-6 text-primary" />
            Support & Requests
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-0.5 m-0">
            Request plan upgrades, ask for quota increases, or message the admin team
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadTickets}
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-bg-card border border-border text-xs font-medium text-text-primary hover:border-primary/50 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => handleOpenNewModal('general')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark"
          >
            <Plus className="w-4 h-4" />
            New Request
          </button>
        </div>
      </div>

      {/* 2-Pane Inbox */}
      <div className="flex-1 min-h-[460px] bg-bg-card border border-border rounded-2xl overflow-hidden flex">
        {/* Left Pane — Ticket List */}
        <div
          className={`w-full md:w-[320px] lg:w-[350px] shrink-0 border-r border-border flex flex-col ${
            selectedId ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="p-3 border-b border-border flex items-center gap-1">
            {(['all', 'open', 'resolved'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`flex-1 h-8 rounded-lg text-xs font-medium capitalize transition-colors ${
                  filter === f
                    ? 'bg-primary text-white'
                    : 'bg-bg text-text-secondary hover:text-text-primary'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-border">
            {loading && tickets.length === 0 ? (
              <div className="py-12 text-center text-xs text-text-muted">Loading requests...</div>
            ) : filteredTickets.length === 0 ? (
              <div className="py-12 px-4 text-center flex flex-col items-center gap-3">
                <MessageSquare className="w-8 h-8 text-text-muted/50" />
                <div className="text-xs text-text-muted">No messages or requests yet</div>
                <button
                  type="button"
                  onClick={() => handleOpenNewModal('upgrade')}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-primary/15 text-primary text-xs font-semibold hover:bg-primary/25"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Request Plan Upgrade
                </button>
              </div>
            ) : (
              filteredTickets.map((t) => {
                const isSelected = selectedId === t._id;
                return (
                  <button
                    key={t._id}
                    type="button"
                    onClick={() => handleSelectTicket(t._id)}
                    className={`w-full p-3.5 text-left transition-colors flex flex-col gap-1.5 ${
                      isSelected ? 'bg-primary/10' : 'hover:bg-bg/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {t.unreadByUser && (
                          <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-text-primary truncate">
                          {t.subject}
                        </span>
                      </div>
                      <span className="text-[10px] text-text-muted whitespace-nowrap shrink-0">
                        {formatShortDate(t.lastMessageAt)}
                      </span>
                    </div>

                    <p className="text-[11px] text-text-secondary truncate m-0">
                      {t.lastMessagePreview || 'No messages'}
                    </p>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${TYPE_BADGE_CLASSES[t.type]}`}
                      >
                        {TYPE_LABELS[t.type]}
                      </span>
                      <StatusBadge status={t.status} />
                      {t.upgradeDecision === 'pending' && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-warning/15 text-warning">
                          Pending
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane — Conversation Thread */}
        <div className={`flex-1 min-w-0 flex flex-col ${selectedId ? 'flex' : 'hidden md:flex'}`}>
          {!selectedId ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2">
              <MessageSquare className="w-10 h-10 text-text-muted/40" />
              <p className="text-sm font-medium text-text-primary m-0">
                Select a conversation
              </p>
              <p className="text-xs text-text-muted m-0">
                Choose a request on the left or start a new message with the admin team
              </p>
            </div>
          ) : threadLoading && !selectedTicket ? (
            <div className="flex-1 flex items-center justify-center text-xs text-text-muted">
              Loading conversation...
            </div>
          ) : selectedTicket ? (
            <>
              {/* Thread Header */}
              <div className="p-4 border-b border-border flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-start gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="md:hidden w-8 h-8 rounded-lg bg-bg border border-border flex items-center justify-center text-text-secondary shrink-0"
                    aria-label="Back to list"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="font-heading text-sm sm:text-base font-bold text-text-primary m-0 break-words">
                      {selectedTicket.subject}
                    </h2>
                    <div className="flex items-center gap-1.5 flex-wrap mt-1">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${TYPE_BADGE_CLASSES[selectedTicket.type]}`}
                      >
                        {TYPE_LABELS[selectedTicket.type]}
                      </span>
                      <StatusBadge status={selectedTicket.status} />
                      {selectedTicket.upgradeDecision === 'approved' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-success/15 text-success">
                          Approved
                        </span>
                      )}
                      {selectedTicket.upgradeDecision === 'pending' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-warning/15 text-warning">
                          Awaiting Admin Review
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {selectedTicket.requestedPlanName && (
                  <div className="text-right text-xs">
                    <div className="text-text-muted text-[10px] uppercase font-semibold">
                      Requested Plan
                    </div>
                    <div className="font-semibold text-primary">
                      {selectedTicket.requestedPlanName}
                    </div>
                  </div>
                )}
              </div>

              {/* Payment Proof Banner */}
              {selectedTicket.paymentProofUrl && (
                <div className="px-4 py-2.5 bg-bg border-b border-border flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPreviewImg(selectedTicket.paymentProofUrl)}
                    className="w-12 h-12 rounded-lg overflow-hidden border border-border shrink-0 hover:opacity-90"
                  >
                    <img
                      src={selectedTicket.paymentProofUrl}
                      alt="Payment proof"
                      className="w-full h-full object-cover"
                    />
                  </button>
                  <div className="text-xs min-w-0">
                    <div className="font-semibold text-text-primary flex items-center gap-1">
                      <ImageIcon className="w-3.5 h-3.5 text-primary" />
                      Payment Receipt Attached
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewImg(selectedTicket.paymentProofUrl)}
                      className="text-[11px] text-primary hover:underline"
                    >
                      Click to view full image
                    </button>
                  </div>
                </div>
              )}

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
                {selectedTicket.messages.map((msg) => {
                  const isUser = msg.senderRole === 'user';
                  return (
                    <div
                      key={msg._id}
                      className={`flex flex-col max-w-[82%] ${
                        isUser ? 'self-end items-end' : 'self-start items-start'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 px-1">
                        <span className="text-[10px] font-semibold text-text-muted">
                          {isUser
                            ? 'You'
                            : msg.senderRole === 'superadmin'
                              ? 'Superadmin'
                              : 'Admin'}
                        </span>
                        <span className="text-[10px] text-text-muted">
                          {formatShortDate(msg.createdAt)}
                        </span>
                      </div>
                      <div
                        className={`rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                          isUser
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

              {/* Reply Composer */}
              {selectedTicket.status === 'rejected' ? (
                <div className="p-3.5 border-t border-border bg-bg text-xs text-text-muted text-center">
                  This request was declined and closed. Open a new request if you need further help.
                </div>
              ) : (
                <form
                  onSubmit={handleReplySubmit}
                  className="p-3 border-t border-border bg-bg/50 flex flex-col gap-2"
                >
                  {replyFile && (
                    <div className="flex items-center gap-2 text-[11px] text-text-secondary bg-bg-card border border-border rounded-lg px-2.5 py-1.5 self-start">
                      <Paperclip className="w-3 h-3 text-primary" />
                      <span className="truncate max-w-[200px]">{replyFile.name}</span>
                      <button
                        type="button"
                        onClick={() => setReplyFile(null)}
                        className="text-text-muted hover:text-danger"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-end gap-2">
                    <input
                      ref={replyFileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setReplyFile(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => replyFileRef.current?.click()}
                      title="Attach image"
                      className="w-10 h-10 rounded-xl border border-border bg-bg-card flex items-center justify-center text-text-secondary hover:text-primary shrink-0"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                    <textarea
                      rows={1}
                      maxLength={2000}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply..."
                      className="flex-1 min-h-10 max-h-28 py-2.5 px-3 rounded-xl border border-border bg-bg-card text-xs sm:text-[13px] text-text-primary outline-none focus:border-primary resize-none"
                    />
                    <button
                      type="submit"
                      disabled={replying || !replyText.trim()}
                      className="h-10 px-4 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-primary-dark disabled:opacity-50 shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* New Request Modal */}
      {showNewModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowNewModal(false)}
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            className="bg-bg-card border border-border rounded-2xl shadow-2xl w-full max-w-[480px] max-h-[90vh] overflow-y-auto p-5 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-heading text-lg font-bold text-text-primary m-0">
                  New Request / Message
                </h3>
                <p className="text-xs text-text-secondary mt-0.5 m-0">
                  Send a message directly to the Phyat Paing admin team
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="w-8 h-8 rounded-lg bg-bg border border-border flex items-center justify-center text-text-muted hover:text-text-primary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-text-primary">
              Request Type
              <select
                value={newType}
                onChange={(e) => {
                  const t = e.target.value as SupportTicketType;
                  setNewType(t);
                  if (t === 'upgrade') {
                    const p = planData?.plans.find((x) => x.id === newPlanId) ||
                      planData?.plans.find((x) => x.id !== planData.currentPlan.id);
                    if (p) {
                      setNewPlanId(p.id);
                      setNewSubject(`Upgrade request: ${p.name}`);
                    }
                  } else if (t === 'quota') {
                    setNewSubject('Quota increase request');
                  } else if (
                    newSubject.startsWith('Upgrade request:') ||
                    newSubject === 'Quota increase request'
                  ) {
                    setNewSubject('');
                  }
                }}
                className="h-10 px-3 bg-bg border border-border rounded-lg text-sm font-normal text-text-primary outline-none focus:border-primary"
              >
                <option value="upgrade">Plan Upgrade</option>
                <option value="quota">Quota Increase</option>
                <option value="bug">Bug Report</option>
                <option value="general">General Question</option>
              </select>
            </label>

            {newType === 'upgrade' && (
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-text-primary">
                Target Plan
                <select
                  value={newPlanId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setNewPlanId(pid);
                    const p = planData?.plans.find((x) => x.id === pid);
                    if (p) setNewSubject(`Upgrade request: ${p.name}`);
                  }}
                  required
                  className="h-10 px-3 bg-bg border border-border rounded-lg text-sm font-normal text-text-primary outline-none focus:border-primary"
                >
                  <option value="">Select a plan...</option>
                  {(planData?.plans || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} —{' '}
                      {p.monthlyPriceMMK > 0
                        ? `${formatCurrency(p.monthlyPriceMMK, 'MMK')}/mo`
                        : 'Free'}{' '}
                      ({p.dailyUploadLimit === 0 ? 'Unlimited' : `${p.dailyUploadLimit}/day`})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {newType === 'quota' && (
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-text-primary">
                Desired Daily Upload Limit (optional)
                <input
                  type="number"
                  min="0"
                  max="1000"
                  value={newDailyLimit}
                  onChange={(e) => setNewDailyLimit(e.target.value)}
                  placeholder="0 = unlimited, or 1–1000"
                  className="h-10 px-3 bg-bg border border-border rounded-lg text-sm font-mono font-normal text-text-primary outline-none focus:border-primary"
                />
              </label>
            )}

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-text-primary">
              Subject
              <input
                type="text"
                maxLength={120}
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="Brief summary..."
                required={newType !== 'upgrade' && newType !== 'quota'}
                className="h-10 px-3 bg-bg border border-border rounded-lg text-sm font-normal text-text-primary outline-none focus:border-primary"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-text-primary">
              Message
              <textarea
                rows={4}
                maxLength={2000}
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                placeholder={
                  newType === 'upgrade'
                    ? 'Include KBZPay / WavePay transfer reference or any notes...'
                    : 'How can we help?'
                }
                required
                className="p-3 bg-bg border border-border rounded-lg text-sm font-normal text-text-primary outline-none focus:border-primary resize-y"
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-text-primary">
                {newType === 'upgrade'
                  ? 'Payment Receipt / Slip (optional — KBZPay / WavePay)'
                  : 'Screenshot Attachment (optional)'}
              </span>
              <input
                ref={newFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setNewFile(f);
                  e.target.value = '';
                }}
              />
              {newFile && newFilePreview ? (
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-bg border border-border">
                  <img
                    src={newFilePreview}
                    alt="Preview"
                    className="w-14 h-14 rounded-lg object-cover border border-border shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium text-text-primary truncate">
                      {newFile.name}
                    </div>
                    <div className="text-[11px] text-text-muted">
                      {(newFile.size / 1024).toFixed(0)} KB
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewFile(null)}
                    className="w-8 h-8 rounded-lg bg-bg-card border border-border flex items-center justify-center text-text-muted hover:text-danger"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => newFileRef.current?.click()}
                  className="h-10 px-3 rounded-lg border border-dashed border-border bg-bg text-xs text-text-secondary hover:border-primary hover:text-primary inline-flex items-center justify-center gap-2"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  Attach Image (JPEG, PNG, WebP)
                </button>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="h-9 px-4 rounded-lg border border-border bg-bg text-xs text-text-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="h-9 px-4 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {creating ? 'Sending...' : 'Submit Request'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Lightbox */}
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
    </div>
  );
}
