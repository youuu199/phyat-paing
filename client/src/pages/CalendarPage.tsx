import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Calendar as CalendarIcon,
  Zap,
  Droplets,
  Wifi,
  Smartphone,
  ShoppingBag,
  Receipt,
  X,
  CircleCheck,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../components/AuthContext';
import { useCurrency } from '../hooks/useCurrency';
import { type Bill } from '../types';
import { isBillOverdue } from '../utils/billStatus';
import { CalendarSkeleton } from '../components/ui/Skeleton';
import useBreakpoint from '../hooks/useBreakpoint';

const CATEGORY_ICONS: Record<string, React.ElementType> = {
  Electricity: Zap,
  Water: Droplets,
  Internet: Wifi,
  Phone: Smartphone,
  Shopping: ShoppingBag,
  Other: Receipt,
};

const CATEGORY_COLORS: Record<string, string> = {
  Electricity: '#F59E0B',
  Water: '#3B82F6',
  Internet: '#8B5CF6',
  Phone: '#10B981',
  Shopping: '#EC4899',
  Other: '#6B7280',
};

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function DayBillsPanel({
  bills,
  date,
  onClose,
  onTogglePaid,
  formatCurrency,
  isMobile,
}: {
  bills: Bill[];
  date: string;
  onClose: () => void;
  onTogglePaid: (id: string) => void;
  formatCurrency: (amount: number) => string;
  isMobile: boolean;
}) {
  const dateObj = new Date(date + 'T00:00:00');
  const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'long' });
  const dayLabel = dateObj.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div
        className={`bg-bg-card rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:w-[420px] max-h-[80vh] overflow-y-auto ${
          isMobile ? 'mx-0' : ''
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-border">
          <div className="flex flex-col">
            <span className="text-[10px] sm:text-[11px] text-text-muted uppercase tracking-wider">{dayName}</span>
            <h2 className="font-heading text-base sm:text-lg font-semibold text-text-primary">{dayLabel}</h2>
          </div>
          <button onClick={onClose} className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center hover:bg-bg">
            <X className="w-4 h-4 text-text-muted" />
          </button>
        </div>
        <div className="p-4 sm:p-5">
          {bills.length === 0 ? (
            <div className="flex flex-col items-center py-6 sm:py-8 text-text-muted">
              <Receipt className="w-8 h-8 mb-2" />
              <span className="text-sm">No bills for this day</span>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sm:gap-2.5">
              {bills.map((bill) => {
                const Icon = CATEGORY_ICONS[bill.category] || Receipt;
                const color = CATEGORY_COLORS[bill.category] || '#6B7280';
                const isOverdue = isBillOverdue(bill);

                return (
                  <div
                    key={bill._id}
                    className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${
                      isOverdue ? 'border-danger/40 bg-danger/10' : 'border-border bg-bg'
                    }`}
                  >
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                      style={{ backgroundColor: color }}
                    >
                      <Icon className="w-4 h-4 text-white" />
                    </div>
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="text-[13px] font-medium text-text-primary truncate">
                        {bill.title}
                      </span>
                      <span className="text-[11px] text-text-secondary">
                        {bill.category}
                        {!bill.dueDate && <span className="text-text-muted"> · created this day</span>}
                      </span>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <span className="font-mono text-sm font-semibold text-text-primary">
                        {formatCurrency(bill.amount)}
                      </span>
                      <button
                        onClick={() => onTogglePaid(bill._id)}
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-full transition-colors ${
                          bill.isPaid
                            ? 'bg-success/15 text-success'
                            : isOverdue
                              ? 'bg-danger/15 text-danger cursor-pointer hover:bg-danger/25'
                              : 'bg-warning/15 text-warning cursor-pointer hover:bg-warning/25'
                        }`}
                      >
                        {bill.isPaid ? 'Paid ✓' : isOverdue ? 'Overdue' : 'Unpaid'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CalendarPage() {
  const { apiFetch } = useAuth();
  const { format: formatCurrency } = useCurrency();
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => new Date().getFullYear());
  const pickerRef = useRef<HTMLDivElement>(null);

  const fetchBills = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/bills?limit=100');
      if (res.ok) {
        const data = await res.json();
        setBills(data.bills || data || []);
      }
    } catch {
      // silently fail
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!showPicker) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setShowPicker(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowPicker(false);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showPicker]);

  useEffect(() => {
    fetchBills();
  }, [fetchBills]);

  const togglePaid = useCallback(async (id: string) => {
    try {
      const res = await apiFetch(`/api/v1/bills/${id}/payment`, { method: 'PATCH' });
      if (res.ok) {
        setBills((prev) =>
          prev.map((b) =>
            b._id === id ? { ...b, isPaid: !b.isPaid, paidAt: !b.isPaid ? new Date().toISOString() : undefined } : b
          )
        );
      }
    } catch {
      // silently fail
    }
  }, [apiFetch]);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const yearMonthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

  const monthName = currentDate.toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const billCountsByYearMonth = useMemo(() => {
    const map = new Map<string, { count: number; hasOverdue: boolean }>();
    for (const b of bills) {
      const refDate = b.dueDate || b.createdAt;
      if (!refDate) continue;
      const key = refDate.slice(0, 7);
      const prev = map.get(key) || { count: 0, hasOverdue: false };
      map.set(key, {
        count: prev.count + 1,
        hasOverdue: prev.hasOverdue || isBillOverdue(b),
      });
    }
    return map;
  }, [bills]);

  const yearOptions = useMemo(() => {
    const thisYear = new Date().getFullYear();
    const set = new Set<number>();
    for (let y = thisYear - 5; y <= thisYear + 5; y++) set.add(y);
    set.add(year);
    set.add(pickerYear);
    for (const b of bills) {
      const refDate = b.dueDate || b.createdAt;
      if (refDate) {
        const y = Number(refDate.slice(0, 4));
        if (Number.isFinite(y) && y >= 1970 && y <= 2100) set.add(y);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [bills, year, pickerYear]);

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();

  const calendarDays = useMemo(() => {
    const days: {
      day: number;
      dateStr: string;
      isCurrentMonth: boolean;
      isToday: boolean;
      bills: Bill[];
      hasOverdue: boolean;
    }[] = [];

    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    // Previous month days
    for (let i = firstDay - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      const m = month === 0 ? 12 : month;
      const y = month === 0 ? year - 1 : year;
      const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      days.push({
        day: d,
        dateStr,
        isCurrentMonth: false,
        isToday: false,
        bills: [],
        hasOverdue: false,
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayBills = bills.filter((b) => {
        // Use dueDate if set, otherwise fall back to createdAt
        const refDate = b.dueDate || b.createdAt;
        if (!refDate) return false;
        return refDate.startsWith(dateStr);
      });
      const hasOverdue = dayBills.some(isBillOverdue);
      days.push({
        day: d,
        dateStr,
        isCurrentMonth: true,
        isToday: dateStr === todayStr,
        bills: dayBills,
        hasOverdue,
      });
    }

    // Fill remaining rows
    const remaining = 42 - days.length;
    for (let i = 1; i <= remaining; i++) {
      const m = month + 2 > 12 ? 1 : month + 2;
      const y = month + 2 > 12 ? year + 1 : year;
      const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      days.push({
        day: i,
        dateStr,
        isCurrentMonth: false,
        isToday: false,
        bills: [],
        hasOverdue: false,
      });
    }

    return days;
  }, [year, month, firstDay, daysInMonth, daysInPrevMonth, bills]);

  // Selected day bills
  const selectedDayBills = useMemo(() => {
    if (!selectedDay) return [];
    return bills.filter((b) => {
      const refDate = b.dueDate || b.createdAt;
      return refDate && refDate.startsWith(selectedDay);
    });
  }, [selectedDay, bills]);

  // Month stats (YYYY-MM prefix match keeps timezone consistent with calendarDays)
  const monthBills = bills.filter((b) => {
    const refDate = b.dueDate || b.createdAt;
    if (!refDate) return false;
    return refDate.startsWith(yearMonthPrefix);
  });

  const monthTotal = monthBills.reduce((sum, b) => sum + b.amount, 0);
  const monthPaid = monthBills.filter((b) => b.isPaid).length;
  const monthUnpaid = monthBills.filter((b) => !b.isPaid).length;
  const monthOverdue = monthBills.filter(isBillOverdue).length;

  // Upcoming unpaid bills (next 30 days)
  const upcomingBills = useMemo(() => {
    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    return bills
      .filter((b) => {
        if (b.isPaid || !b.dueDate) return false;
        const due = new Date(b.dueDate);
        return due >= now && due <= in30Days;
      })
      .sort((a, b) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime())
      .slice(0, 5);
  }, [bills]);

  return (
    <div className="flex flex-col p-4 sm:p-6 lg:p-8 gap-5 sm:gap-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
          <h1 className="font-heading text-xl sm:text-2xl font-bold text-text-primary">
            Calendar
          </h1>

          {/* Interactive Month & Year Picker */}
          <div className="relative" ref={pickerRef}>
            <button
              type="button"
              onClick={() => {
                setPickerYear(year);
                setShowPicker((prev) => !prev);
              }}
              aria-expanded={showPicker}
              aria-haspopup="dialog"
              className="flex items-center gap-2 h-9 px-3 bg-bg-card rounded-lg border border-border hover:bg-bg transition-colors"
            >
              <CalendarIcon className="w-4 h-4 text-primary shrink-0" />
              <span className="font-heading text-sm sm:text-base text-text-primary font-semibold whitespace-nowrap">
                {monthName}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-text-muted transition-transform ${showPicker ? 'rotate-180' : ''}`} />
            </button>

            {showPicker && (
              <div
                role="dialog"
                aria-label="Select month and year"
                className="absolute left-0 top-11 w-[280px] sm:w-[300px] bg-bg-card rounded-xl border border-border shadow-xl p-3.5 z-50 flex flex-col gap-3"
              >
                {/* Year Selector Bar */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPickerYear((y) => y - 1)}
                    aria-label="Previous year"
                    className="w-8 h-8 rounded-lg border border-border flex items-center justify-center hover:bg-bg transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4 text-text-secondary" />
                  </button>
                  <div className="relative flex-1">
                    <select
                      value={pickerYear}
                      onChange={(e) => setPickerYear(Number(e.target.value))}
                      aria-label="Select year"
                      className="w-full h-8 px-3 bg-bg rounded-lg border border-border text-sm font-semibold text-text-primary outline-none focus:border-primary appearance-none text-center cursor-pointer"
                    >
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-text-muted absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickerYear((y) => y + 1)}
                    aria-label="Next year"
                    className="w-8 h-8 rounded-lg border border-border flex items-center justify-center hover:bg-bg transition-colors"
                  >
                    <ChevronRight className="w-4 h-4 text-text-secondary" />
                  </button>
                </div>

                {/* 3x4 Month Grid */}
                <div className="grid grid-cols-3 gap-1.5">
                  {MONTH_SHORT.map((label, mIdx) => {
                    const key = `${pickerYear}-${String(mIdx + 1).padStart(2, '0')}`;
                    const info = billCountsByYearMonth.get(key);
                    const isSelected = pickerYear === year && mIdx === month;
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          setCurrentDate(new Date(pickerYear, mIdx, 1));
                          setSelectedDay(null);
                          setShowPicker(false);
                        }}
                        className={`relative h-10 rounded-lg text-xs font-medium flex flex-col items-center justify-center transition-colors ${
                          isSelected
                            ? 'bg-primary text-white font-semibold'
                            : 'bg-bg text-text-primary hover:bg-primary/10 hover:text-primary'
                        }`}
                      >
                        <span>{label}</span>
                        {info && (
                          <span
                            className={`text-[9px] leading-none mt-0.5 px-1.5 py-0.5 rounded-full font-semibold ${
                              isSelected
                                ? 'bg-white/25 text-white'
                                : info.hasOverdue
                                  ? 'bg-danger/15 text-danger'
                                  : 'bg-primary/15 text-primary'
                            }`}
                          >
                            {info.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Quick Footer */}
                <div className="pt-2 border-t border-border flex justify-between items-center">
                  <span className="text-[11px] text-text-muted">
                    Badges show bill counts
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      setCurrentDate(now);
                      setPickerYear(now.getFullYear());
                      setSelectedDay(null);
                      setShowPicker(false);
                    }}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Jump to Today
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="flex gap-1.5 sm:gap-2">
          <button
            onClick={() => { setCurrentDate(new Date(year, month - 1, 1)); setSelectedDay(null); }}
            aria-label="Previous month"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-md border border-border flex items-center justify-center hover:bg-bg transition-colors"
          >
            <ChevronLeft className="w-4 h-4 text-text-secondary" />
          </button>
          <button
            onClick={() => { setCurrentDate(new Date(year, month + 1, 1)); setSelectedDay(null); }}
            aria-label="Next month"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-md border border-border flex items-center justify-center hover:bg-bg transition-colors"
          >
            <ChevronRight className="w-4 h-4 text-text-secondary" />
          </button>
          <button
            onClick={() => { setCurrentDate(new Date()); setSelectedDay(null); }}
            className="h-9 sm:h-8 px-3 bg-primary rounded-md text-xs font-medium text-white hover:bg-primary-dark transition-colors"
          >
            Today
          </button>
        </div>
      </div>

      {/* Calendar Grid */}
      {loading ? (
        <CalendarSkeleton />
      ) : (
        <div className="bg-bg-card rounded-xl border border-border overflow-hidden">
          {/* Week Header */}
          <div className="flex bg-bg">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
              <div
                key={day}
                className="flex-1 h-8 sm:h-10 flex items-center justify-center text-[10px] sm:text-xs font-semibold text-text-muted"
              >
                {isMobile ? day[0] : day}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7">
            {calendarDays.map((d, i) => (
              <div
                key={i}
                onClick={() => d.isCurrentMonth && setSelectedDay(d.dateStr)}
                className={`min-h-[52px] sm:min-h-[88px] p-0.5 sm:p-1.5 border-b border-r border-border transition-colors ${
                  d.isCurrentMonth
                    ? selectedDay === d.dateStr
                      ? 'bg-primary/5 ring-1 ring-primary/20 cursor-pointer'
                      : 'bg-bg-card hover:bg-bg cursor-pointer'
                    : 'bg-bg'
                }`}
              >
                <div
                  className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-medium ${
                    d.isToday
                      ? 'bg-primary text-white font-semibold'
                      : d.isCurrentMonth
                        ? 'text-text-primary'
                        : 'text-text-muted'
                  }`}
                >
                  {d.day}
                </div>

                {/* Bill chips (desktop) / Dots only (mobile) */}
                {d.bills.length > 0 && d.isCurrentMonth && (
                  <>
                    {isMobile ? (
                      /* Mobile: dots only */
                      <div className="flex gap-0.5 mt-0.5 justify-center">
                        {d.bills.slice(0, 3).map((b, j) => {
                          const isOverdue = isBillOverdue(b);
                          return (
                            <div
                              key={j}
                              className={`w-1.5 h-1.5 rounded-full ${
                                isOverdue ? 'bg-red-500' : b.isPaid ? 'bg-emerald-500' : 'bg-primary'
                              }`}
                            />
                          );
                        })}
                      </div>
                    ) : (
                      /* Desktop: chips */
                      <div className="flex flex-col gap-0.5 mt-1">
                        {d.bills.slice(0, 2).map((b, j) => {
                          const color = CATEGORY_COLORS[b.category] || '#6B7280';
                          const isOverdue = isBillOverdue(b);
                          return (
                            <div
                              key={j}
                              className={`flex items-center gap-1 px-1 py-0.5 rounded text-[9px] font-medium truncate leading-tight ${
                                isOverdue
                                  ? 'bg-danger/15 text-danger'
                                  : b.isPaid
                                    ? 'bg-success/15 text-success'
                                    : 'bg-bg text-text-secondary'
                              }`}
                              style={!isOverdue && !b.isPaid ? { borderLeft: `2px solid ${color}` } : undefined}
                            >
                              {b.title.length > 10 ? b.title.slice(0, 10) + '…' : b.title}
                            </div>
                          );
                        })}
                        {d.bills.length > 2 && (
                          <span className="text-[9px] text-text-muted px-1">
                            +{d.bills.length - 2} more
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}

                {/* Dots for non-current-month days */}
                {d.bills.length > 0 && !d.isCurrentMonth && (
                  <div className="flex gap-0.5 sm:gap-1 mt-0.5 sm:mt-1 justify-center">
                    {d.bills.slice(0, 3).map((b, j) => (
                      <div
                        key={j}
                        className="w-1 sm:w-1.5 h-1 sm:h-1.5 rounded-full"
                        style={{ backgroundColor: CATEGORY_COLORS[b.category] || '#6B7280' }}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Summary & Upcoming — stacked on mobile, 2-column grid on tablet/desktop */}
      <div className="flex flex-col gap-4 lg:gap-6 flex-1">
        <div className="hidden sm:grid sm:grid-cols-2 gap-4 lg:gap-6 w-full">
          {/* Month Summary */}
          <div className="bg-bg-card rounded-xl border border-border p-4 lg:p-[18px] flex flex-col gap-3">
            <h3 className="font-heading text-[14px] sm:text-[15px] font-semibold text-text-primary">
              {monthName}
            </h3>
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] sm:text-[13px] text-text-secondary">Total Amount</span>
                <span className="font-mono text-xs sm:text-sm font-bold text-text-primary">{formatCurrency(monthTotal)}</span>
              </div>
              <div className="h-px bg-border" />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <CircleCheck className="w-3.5 h-3.5 text-success" />
                  <span className="text-[12px] sm:text-[13px] text-text-secondary">Paid</span>
                </div>
                <span className="text-xs sm:text-sm font-semibold text-success">{monthPaid}</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-warning" />
                  <span className="text-[12px] sm:text-[13px] text-text-secondary">Unpaid</span>
                </div>
                <span className="text-xs sm:text-sm font-semibold text-warning">{monthUnpaid}</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-danger" />
                  <span className="text-[12px] sm:text-[13px] text-text-secondary">Overdue</span>
                </div>
                <span className="text-xs sm:text-sm font-semibold text-danger">{monthOverdue}</span>
              </div>
            </div>
          </div>

          {/* Upcoming Bills */}
          <div className="bg-bg-card rounded-xl border border-border p-4 lg:p-[18px] flex flex-col gap-3.5">
            <h3 className="font-heading text-[14px] sm:text-[15px] font-semibold text-text-primary">
              Upcoming Bills
            </h3>
            {upcomingBills.length === 0 ? (
              <span className="text-[11px] sm:text-xs text-text-muted">No upcoming bills</span>
            ) : (
              upcomingBills.map((bill) => {
                const Icon = CATEGORY_ICONS[bill.category] || Receipt;
                const color = CATEGORY_COLORS[bill.category] || '#6B7280';
                const dueDate = new Date(bill.dueDate!);
                const now = new Date();
                const diffDays = Math.ceil(
                  (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
                );
                const dueText =
                  diffDays === 0
                    ? 'Today'
                    : diffDays === 1
                      ? 'Tomorrow'
                      : `In ${diffDays} days`;

                return (
                  <div
                    key={bill._id}
                    className="flex items-center gap-2.5 p-2.5 bg-bg rounded-lg"
                  >
                    <div
                      className="w-[30px] sm:w-[34px] h-[30px] sm:h-[34px] rounded-lg flex items-center justify-center shrink-0"
                      style={{ backgroundColor: color }}
                    >
                      <Icon className="w-3.5 h-4 text-white" />
                    </div>
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="text-[12px] sm:text-[13px] font-medium text-text-primary truncate">
                        {bill.title}
                      </span>
                      <span className="text-[10px] sm:text-[11px] text-text-secondary">
                        {dueText}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] sm:text-xs font-medium text-text-primary">
                      {formatCurrency(bill.amount)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Mobile: month summary + upcoming below calendar */}
        {isMobile && (
          <div className="flex flex-col gap-4">
            {/* Month Summary */}
            <div className="bg-bg-card rounded-xl border border-border p-4 flex flex-col gap-3">
              <h3 className="font-heading text-[14px] font-semibold text-text-primary">
                {monthName}
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center gap-2 p-2.5 bg-bg rounded-lg">
                  <CircleCheck className="w-4 h-4 text-success" />
                  <div className="flex flex-col">
                    <span className="text-[10px] text-text-muted">Paid</span>
                    <span className="text-sm font-bold text-success">{monthPaid}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-2.5 bg-bg rounded-lg">
                  <Clock className="w-4 h-4 text-warning" />
                  <div className="flex flex-col">
                    <span className="text-[10px] text-text-muted">Unpaid</span>
                    <span className="text-sm font-bold text-warning">{monthUnpaid}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-2.5 bg-bg rounded-lg">
                  <AlertTriangle className="w-4 h-4 text-danger" />
                  <div className="flex flex-col">
                    <span className="text-[10px] text-text-muted">Overdue</span>
                    <span className="text-sm font-bold text-danger">{monthOverdue}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-2.5 bg-bg rounded-lg">
                  <Receipt className="w-4 h-4 text-primary" />
                  <div className="flex flex-col">
                    <span className="text-[10px] text-text-muted">Total</span>
                    <span className="text-sm font-bold text-text-primary font-mono">{formatCurrency(monthTotal)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Upcoming Bills */}
            {upcomingBills.length > 0 && (
              <div className="bg-bg-card rounded-xl border border-border p-4 flex flex-col gap-3">
                <h3 className="font-heading text-[14px] font-semibold text-text-primary">
                  Upcoming Bills
                </h3>
                <div className="flex flex-col gap-2">
                  {upcomingBills.map((bill) => {
                    const Icon = CATEGORY_ICONS[bill.category] || Receipt;
                    const color = CATEGORY_COLORS[bill.category] || '#6B7280';
                    const dueDate = new Date(bill.dueDate!);
                    const now = new Date();
                    const diffDays = Math.ceil(
                      (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
                    );
                    const dueText =
                      diffDays === 0
                        ? 'Today'
                        : diffDays === 1
                          ? 'Tomorrow'
                          : `In ${diffDays} days`;

                    return (
                      <div
                        key={bill._id}
                        className="flex items-center gap-2.5 p-2.5 bg-bg rounded-lg"
                      >
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                          style={{ backgroundColor: color }}
                        >
                          <Icon className="w-3.5 h-3.5 text-white" />
                        </div>
                        <div className="flex flex-col flex-1 min-w-0">
                          <span className="text-[12px] font-medium text-text-primary truncate">
                            {bill.title}
                          </span>
                          <span className="text-[10px] text-text-secondary">
                            {dueText}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] font-medium text-text-primary">
                          {formatCurrency(bill.amount)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Day Bills Panel */}
      {selectedDay && (
        <DayBillsPanel
          bills={selectedDayBills}
          date={selectedDay}
          onClose={() => setSelectedDay(null)}
          onTogglePaid={togglePaid}
          formatCurrency={formatCurrency}
          isMobile={isMobile}
        />
      )}
    </div>
  );
}
