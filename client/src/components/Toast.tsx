import { useState, useCallback, createContext, useContext, useEffect } from 'react';
import { CheckCircle, XCircle, Info, X } from 'lucide-react';

interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface ToastContextValue {
  toast: (message: string, type?: ToastItem['type']) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

let nextId = 0;

function ToastItemComponent({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), 4000);
    return () => clearTimeout(timer);
  }, [onDismiss, toast.id]);

  const icons = {
    success: <CheckCircle className="w-4 h-4 text-success" />,
    error: <XCircle className="w-4 h-4 text-danger" />,
    info: <Info className="w-4 h-4 text-primary" />,
  };

  const iconBgs = {
    success: 'bg-success/15',
    error: 'bg-danger/15',
    info: 'bg-primary/15',
  };

  const borderColors = {
    success: 'border-success/40',
    error: 'border-danger/40',
    info: 'border-primary/40',
  };

  return (
    <div
      className={`flex items-center gap-3 px-4 py-3 rounded-xl border bg-bg-card shadow-lg min-w-[300px] max-w-[400px] animate-slide-in ${borderColors[toast.type]}`}
    >
      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${iconBgs[toast.type]}`}>
        {icons[toast.type]}
      </div>
      <span className="text-sm font-medium text-text-primary flex-1 min-w-0 break-words">
        {toast.message}
      </span>
      <button
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-bg transition-colors shrink-0"
      >
        <X className="w-3.5 h-3.5 text-text-muted" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = nextId++;
    setToasts((prev) => [...prev, { id, message, type }]);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ toast: addToast }}>
      {children}

      <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2" role="status" aria-live="polite">
        {toasts.map((t) => (
          <ToastItemComponent
            key={t.id}
            toast={t}
            onDismiss={dismiss}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
