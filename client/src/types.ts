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
