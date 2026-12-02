import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Boxes,
  BrainCircuit,
  CreditCard,
  ExternalLink,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Package,
  Search,
  Settings,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { analyticsAPI } from '../services/api';
import './AdminLayout.css';

export default function AdminLayout({ portalType = 'admin' }) {
  const { user, isAdmin, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const basePath = portalType === 'manager' ? '/manager' : '/admin';
  const portalTitle = portalType === 'manager' ? 'Veloce Manager' : 'Veloce Admin';
  const roleLabel = user?.role === 'ADMIN' ? 'Administrator' : 'Store Manager';

  const menuItems = [
    { to: `${basePath}/dashboard`, label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: `${basePath}/products`, label: 'Products', icon: Package },
    { to: `${basePath}/categories`, label: 'Categories', icon: FolderTree },
    { to: `${basePath}/orders`, label: 'Orders', icon: ShoppingCart },
    { to: `${basePath}/customers`, label: 'Customers', icon: Users },
    { to: `${basePath}/inventory`, label: 'Inventory', icon: Boxes },
    { to: `${basePath}/payments`, label: 'Payments', icon: CreditCard },
    { to: `${basePath}/ai-analytics`, label: 'AI Analytics Hub', icon: BrainCircuit },
    { to: `${basePath}/forecasting`, label: 'Demand Forecasting', icon: TrendingUp },
    { to: `${basePath}/sentiment`, label: 'Review Sentiment', icon: MessageSquareText },
    { to: `${basePath}/recommendations`, label: 'Recommendations', icon: Sparkles },
    { to: `${basePath}/analytics`, label: 'Sales Reports', icon: BarChart3 },
    ...(isAdmin ? [{ to: `${basePath}/settings`, label: 'Admin Settings', icon: Settings }] : []),
  ];

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [alerts, setAlerts] = useState({ low_stock_products: 0, pending_orders: 0, out_of_stock_products: 0 });
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    analyticsAPI
      .getOverview()
      .then((res) => setAlerts(res.data))
      .catch(() => {});
  }, []);

  const handleLogout = async () => {
    await logout();
    showToast(`Signed out of ${portalTitle} Console.`, 'info');
    navigate(`${basePath}/login`);
  };

  const handleGlobalSearch = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`${basePath}/products?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const alertCount =
    (alerts.low_stock_products || 0) + (alerts.out_of_stock_products || 0) + (alerts.pending_orders || 0);

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="admin-sidebar-brand">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="brand-mark"><Sparkles size={18} /></span>
            <span>{portalTitle}</span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm admin-mobile-btn"
            style={{ color: '#fff' }}
            onClick={() => setSidebarOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <nav className="admin-sidebar-nav" aria-label="Management sidebar">
          {menuItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `admin-nav-item ${isActive ? 'active' : ''}`}
              onClick={() => setSidebarOpen(false)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          {isAdmin && portalType === 'manager' && (
            <Link to="/admin/dashboard" className="admin-nav-item">
              <LayoutDashboard size={17} />
              <span>Switch to Admin</span>
            </Link>
          )}
          <Link to="/" className="admin-nav-item">
            <ExternalLink size={17} />
            <span>View Storefront</span>
          </Link>
          <button type="button" className="admin-nav-item" onClick={handleLogout}>
            <LogOut size={17} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm admin-mobile-btn"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={18} />
            </button>
            <form className="admin-topbar-search" onSubmit={handleGlobalSearch}>
              <Search size={15} style={{ position: 'absolute', left: 12, top: 10, color: 'var(--color-muted)' }} />
              <input
                type="search"
                placeholder="Quick search products..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </form>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, position: 'relative' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setNotifOpen((p) => !p)}
              style={{ position: 'relative' }}
              aria-label="Notifications"
            >
              <Bell size={16} />
              {alertCount > 0 && (
                <span className="badge badge-danger" style={{ padding: '1px 6px', fontSize: 11 }}>
                  {alertCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div
                className="card"
                style={{
                  position: 'absolute',
                  top: 46,
                  right: 0,
                  width: 300,
                  padding: 16,
                  boxShadow: 'var(--shadow-lg)',
                  zIndex: 900,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14 }}>Operational Alerts</div>
                <Link to={`${basePath}/inventory`} onClick={() => setNotifOpen(false)} style={{ fontSize: 13 }}>
                  • <strong>{alerts.low_stock_products}</strong> low-stock & <strong>{alerts.out_of_stock_products}</strong> out-of-stock products
                </Link>
                <Link to={`${basePath}/orders`} onClick={() => setNotifOpen(false)} style={{ fontSize: 13 }}>
                  • <strong>{alerts.pending_orders}</strong> pending orders awaiting action
                </Link>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  background: 'var(--color-primary)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: 13,
                }}
              >
                {user?.name?.slice(0, 2).toUpperCase() || 'MG'}
              </div>
              <div className="admin-user-meta" style={{ lineHeight: 1.2 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>{user?.name || roleLabel}</div>
                <div style={{ fontSize: 11.5, color: 'var(--color-muted)' }}>{roleLabel}</div>
              </div>
            </div>
          </div>
        </header>

        <div className="admin-content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
