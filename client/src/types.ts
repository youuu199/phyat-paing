/**
 * Shared TypeScript interfaces for the Bill Organizer app.
 */

export interface Bill {
  _id: string;
  title: string;
  amount: number;
  category: string;
  imageUrl: string;
  cloudinaryPublicId?: string;
  rawText?: string;
  dueDate?: string;
  isRecurring?: boolean;
  recurringInterval?: 'monthly' | 'quarterly' | 'yearly';
  isPaid?: boolean;
  paidAt?: string;
  folderId?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface Folder {
  _id: string;
  name: string;
  parentId: string | null;
  color: string;
  billCount: number;
  subfolderCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export const FOLDER_COLORS = [
  '#4F46E5',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
  '#EF4444',
  '#64748B',
];

export interface MonthEntry {
  year: number;
  month: number;
  label: string;
  count: number;
}

export interface BillStats {
  _id: string;
  total: number;
  count: number;
}

export interface TrendEntry {
  year: number;
  month: number;
  total: number;
  count: number;
}

export interface BudgetLimits {
  Electricity?: number;
  Water?: number;
  Internet?: number;
  Phone?: number;
  Shopping?: number;
  Other?: number;
}

export interface PaginatedBills {
  bills: Bill[];
  total: number;
  limit: number;
  skip: number;
  hasMore: boolean;
}

export type UserRole = 'user' | 'admin' | 'superadmin';

export interface User {
  email: string;
  createdAt: string;
  role?: UserRole;
  isAdmin?: boolean;
}

export interface UserPlanInfo {
  id: string;
  name: string;
  tagline: string;
  monthlyPriceMMK: number;
  monthlyPriceUSD: number;
  dailyUploadLimit: number;
  maxFolders: number;
  features: string[];
  highlighted: boolean;
  active?: boolean;
}

export interface UserQuotaUsage {
  effectiveDailyLimit: number;
  dailyUploadLimitOverride: number | null;
  quotaSource: 'custom' | 'plan' | 'default';
  todayUploadCount: number;
  remainingUploadsToday: number | null;
  isUnlimitedUploads: boolean;
  resetAtUtc: string;
  folderCount: number;
  maxFolders: number;
  isUnlimitedFolders: boolean;
  totalBills: number;
}

export interface UserPlanResponse {
  role: UserRole;
  isStaff: boolean;
  currentPlan: UserPlanInfo;
  quota: UserQuotaUsage;
  plans: UserPlanInfo[];
  maintenanceMode: boolean;
  maintenanceMessage: string;
}

export type SupportTicketType = 'upgrade' | 'quota' | 'bug' | 'general';
export type SupportTicketStatus = 'open' | 'replied' | 'resolved' | 'rejected';
export type UpgradeDecision = 'none' | 'pending' | 'approved' | 'rejected';

export interface SupportMessage {
  _id: string;
  senderRole: UserRole;
  senderEmail: string;
  body: string;
  attachmentUrl: string;
  createdAt: string;
}

export interface SupportTicketSummary {
  _id: string;
  userId: string;
  userEmail: string;
  userName: string;
  type: SupportTicketType;
  subject: string;
  status: SupportTicketStatus;
  requestedPlanId: string;
  requestedPlanName: string;
  requestedDailyLimit: number | null;
  paymentProofUrl: string;
  upgradeDecision: UpgradeDecision;
  reviewedByEmail: string;
  reviewedAt: string | null;
  unreadByAdmin: boolean;
  unreadByUser: boolean;
  messageCount: number;
  lastMessagePreview: string;
  lastMessageSenderRole: UserRole;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicketDetail extends SupportTicketSummary {
  messages: SupportMessage[];
}

export type Page = 'dashboard' | 'analytics' | 'profile' | 'settings';

export type Category = 'Electricity' | 'Water' | 'Internet' | 'Phone' | 'Shopping' | 'Other';

export const CATEGORIES: Category[] = ['Electricity', 'Water', 'Internet', 'Phone', 'Shopping', 'Other'];

export const CATEGORY_COLORS: Record<Category, string> = {
  Electricity: '#eab308',
  Water: '#0ea5e9',
  Internet: '#8b5cf6',
  Phone: '#10b981',
  Shopping: '#ec4899',
  Other: '#6b7280',
};

export const CATEGORY_ICONS: Record<Category, string> = {
  Electricity: '⚡',
  Water: '💧',
  Internet: '🌐',
  Phone: '📱',
  Shopping: '🛒',
  Other: '📌',
};
