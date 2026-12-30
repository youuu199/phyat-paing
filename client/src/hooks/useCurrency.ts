import { useState, useEffect } from 'react';
import { useAuth } from '../components/AuthContext';
import { formatCurrency, convertCurrency, getCurrencySymbol, CURRENCY_META, setLiveRates } from '../utils/currency';

export const CURRENCY_STORAGE_KEY = 'phyat_paing_currency';

export function getCachedCurrency(): string {
  try {
    return localStorage.getItem(CURRENCY_STORAGE_KEY) || 'MMK';
  } catch {
    return 'MMK';
  }
}

export function setCachedCurrency(code: string): void {
  try {
    localStorage.setItem(CURRENCY_STORAGE_KEY, code);
  } catch {
    // ignore storage quota/privacy errors
  }
}

/**
 * Hook to get user's selected currency and formatting functions.
 * Initializes immediately from localStorage cache to avoid currency flash,
 * then syncs with backend + live exchange rates on mount.
 */
export function useCurrency() {
  const { user, apiFetch } = useAuth();
  const [currency, setCurrency] = useState<string>(() => getCachedCurrency());
  const [ratesLoaded, setRatesLoaded] = useState(false);

  // Fetch user's currency setting
  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const res = await apiFetch('/api/v1/users/me');
        if (res.ok) {
          const data = await res.json();
          if (data.currency) {
            setCachedCurrency(data.currency);
            setCurrency(data.currency);
          }
        }
      } catch {
        // Keep cached currency or default MMK
      }
    })();
  }, [user, apiFetch]);

  // Fetch live exchange rates
  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const res = await apiFetch('/api/v1/users/rates');
        if (res.ok) {
          const data = await res.json();
          if (data.rates) {
            setLiveRates(data.rates);
          }
        }
      } catch {
        // Use fallback rates
      } finally {
        setRatesLoaded(true);
      }
    })();
  }, [user, apiFetch]);

  return {
    currency,
    setCurrency,
    ratesLoaded,
    format: (amount: number) => formatCurrency(amount, currency),
    convert: (mmkAmount: number) => convertCurrency(mmkAmount, currency),
    symbol: getCurrencySymbol(currency),
    currencies: CURRENCY_META,
  };
}
