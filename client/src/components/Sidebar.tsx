import { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Settings, LogOut, MessageSquare } from 'lucide-react';
import { NAV_ITEMS, BRAND_NAME } from '../utils/nav';
import { useAuth } from './AuthContext';

interface SidebarProps {
  collapsed?: boolean;
}

export default function Sidebar({ collapsed = false }: SidebarProps) {
  const { user, apiFetch, logout } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [unreadSupport, setUnreadSupport] = useState(0);
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const [meRes, supportRes] = await Promise.all([
          apiFetch('/api/v1/users/me'),
          apiFetch('/api/v1/support/tickets'),
        ]);
        if (meRes.ok) {
          const data = await meRes.json();
          setDisplayName(data.displayName || '');
          setAvatarUrl(data.avatarUrl || '');
        }
        if (supportRes.ok) {
          const sData = await supportRes.json();
          setUnreadSupport(Number(sData.unreadCount) || 0);
        }
      } catch {
        // fallback to email
      }
    })();
  }, [user, apiFetch]);

  useEffect(() => {
    const handler = (event: Event) => {
      const customEvent = event as CustomEvent<{ unreadCount?: number }>;
      setUnreadSupport(Math.max(0, Number(customEvent.detail?.unreadCount) || 0));
    };
    window.addEventListener('support-unread-changed', handler);
    return () => window.removeEventListener('support-unread-changed', handler);
  }, []);

  const name = displayName || user?.email?.split('@')[0] || 'User';
  const initials = name.slice(0, 2).toUpperCase();

  return (
    <aside
      className={`h-screen bg-bg-sidebar flex flex-col py-7 shrink-0 transition-all duration-200 overflow-visible relative z-30 ${
        collapsed ? 'w-[72px] px-2 items-center' : 'w-[260px] px-5'
      }`}
    >
      {/* Brand */}
      <div className={`flex items-center gap-2.5 px-1 mb-8 ${collapsed ? 'justify-center' : ''}`}>
        <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center shrink-0 overflow-hidden">
          <img src="/image-logo.png" alt="Phyat Paing" className="w-6 h-6 object-contain" />
        </div>
        {!collapsed && (
          <span className="font-heading text-lg font-bold text-slate-100 whitespace-nowrap">
            {BRAND_NAME}
          </span>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex flex-col gap-1 flex-1 w-full">
        {NAV_ITEMS.map((item) => (
          <div key={item.id} className="relative">
            <NavLink
              to={item.path}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg text-sm transition-colors ${
                  collapsed ? 'justify-center px-0 py-2.5 w-full' : 'px-3 py-2.5'
                } ${
                  isActive
                    ? 'bg-primary-dark text-white font-semibold'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-300'
                }`
              }
              onMouseEnter={() => collapsed && setHoveredItem(item.id)}
              onMouseLeave={() => setHoveredItem(null)}
            >
              <item.icon className="w-5 h-5 shrink-0" />
              {!collapsed && item.label}
            </NavLink>
            {collapsed && hoveredItem === item.id && (
              <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-slate-800 text-white text-xs rounded-md whitespace-nowrap z-50 shadow-lg pointer-events-none">
                {item.label}
              </div>
            )}
          </div>
        ))}

        <div className={`my-4 h-px bg-slate-700 ${collapsed ? 'w-8' : ''}`} />

        <div className="relative">
          <NavLink
            to="/support"
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg text-sm transition-colors ${
                collapsed ? 'justify-center px-0 py-2.5 w-full' : 'px-3 py-2.5'
              } ${
                isActive
                  ? 'bg-primary-dark text-white font-semibold'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-300'
              }`
            }
            onMouseEnter={() => collapsed && setHoveredItem('support')}
            onMouseLeave={() => setHoveredItem(null)}
          >
            <MessageSquare className="w-5 h-5 shrink-0" />
            {!collapsed && <span className="flex-1">Support</span>}
            {!collapsed && unreadSupport > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-primary text-white">
                {unreadSupport}
              </span>
            )}
            {collapsed && unreadSupport > 0 && (
              <span className="w-2 h-2 rounded-full bg-primary absolute top-2 right-2" />
            )}
          </NavLink>
          {collapsed && hoveredItem === 'support' && (
            <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-slate-800 text-white text-xs rounded-md whitespace-nowrap z-50 shadow-lg pointer-events-none">
              Support{unreadSupport > 0 ? ` (${unreadSupport})` : ''}
            </div>
          )}
        </div>

        <div className="relative">
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg text-sm transition-colors ${
                collapsed ? 'justify-center px-0 py-2.5 w-full' : 'px-3 py-2.5'
              } ${
                isActive
                  ? 'bg-primary-dark text-white font-semibold'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-300'
              }`
            }
            onMouseEnter={() => collapsed && setHoveredItem('settings')}
            onMouseLeave={() => setHoveredItem(null)}
          >
            <Settings className="w-5 h-5 shrink-0" />
            {!collapsed && 'Settings'}
          </NavLink>
          {collapsed && hoveredItem === 'settings' && (
            <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-slate-800 text-white text-xs rounded-md whitespace-nowrap z-50 shadow-lg pointer-events-none">
              Settings
            </div>
          )}
        </div>
      </nav>

      {/* Profile & Logout */}
      <div className={`flex items-center rounded-xl bg-white/5 ${
        collapsed ? 'flex-col gap-2 py-2.5 px-0 justify-center w-12 mt-4' : 'gap-3 py-3 px-1'
      }`}>
        <NavLink
          to="/profile"
          className="w-9 h-9 rounded-full bg-primary flex items-center justify-center shrink-0 hover:ring-2 hover:ring-primary-light transition-all overflow-hidden"
        >
          {avatarUrl ? (
            <img src={avatarUrl} alt={name} className="w-full h-full object-cover" />
          ) : (
            <span className="text-sm font-semibold text-white">{initials}</span>
          )}
        </NavLink>
        {!collapsed && (
          <div className="flex flex-col text-left min-w-0 flex-1">
            <NavLink
              to="/profile"
              className="text-[13px] font-medium text-slate-100 truncate hover:text-white transition-colors"
            >
              {name}
            </NavLink>
            <span className="text-[11px] text-slate-400 truncate">
              {user?.email || ''}
            </span>
          </div>
        )}
        <button
          onClick={async () => {
            await logout();
            navigate('/login', { replace: true });
          }}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-white/10 hover:text-red-400 transition-colors cursor-pointer shrink-0"
          title="Logout"
          aria-label="Logout"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
}
