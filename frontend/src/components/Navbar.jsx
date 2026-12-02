import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bot,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  ShoppingBag,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import './Navbar.css';

export default function Navbar() {
  const { user, isAuthenticated, isAdmin, isManager, isManagement, logout } = useAuth();
  const { itemCount } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const trimmed = searchTerm.trim();
    navigate(trimmed ? `/products?search=${encodeURIComponent(trimmed)}` : '/products');
    setMobileOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    showToast('Signed out successfully.', 'info');
    navigate('/');
    setMobileOpen(false);
  };

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand-logo" onClick={() => setMobileOpen(false)}>
          <span className="brand-mark">
            <Sparkles size={19} />
          </span>
          <span className="brand-text">Veloce</span>
        </Link>

        <form className="nav-search" onSubmit={handleSearchSubmit}>
          <Search size={16} className="nav-search-icon" />
          <input
            type="search"
            placeholder="Search headphones, laptops, cameras, smart home..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            aria-label="Search products"
          />
        </form>

        <nav className="nav-links" aria-label="Primary navigation">
          <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            Home
          </NavLink>
          <NavLink to="/products" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            Catalog
          </NavLink>
          <NavLink to="/assistant" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Bot size={14} style={{ display: 'inline', marginRight: 4, verticalAlign: '-2px' }} />
            AI Assistant
          </NavLink>
          {isAuthenticated && !isManagement && (
            <>
              <NavLink to="/orders" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                My Orders
              </NavLink>
              <NavLink to="/profile" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                Profile
              </NavLink>
            </>
          )}
          {isManager && (
            <NavLink to="/manager/dashboard" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Manager Console
            </NavLink>
          )}
          {isAdmin && (
            <NavLink to="/admin/dashboard" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Admin Console
            </NavLink>
          )}
        </nav>

        <div className="nav-actions">
          <Link to="/cart" className="cart-btn" aria-label="Shopping cart">
            <ShoppingBag size={17} />
            <span className="cart-label-text">Cart</span>
            <span className="cart-count">{itemCount}</span>
          </Link>

          {isAuthenticated ? (
            <div className="nav-auth-desktop" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {isManagement ? (
                <Link to={isAdmin ? '/admin/dashboard' : '/manager/dashboard'} className="btn btn-primary btn-sm">
                  <LayoutDashboard size={15} />
                  Dashboard
                </Link>
              ) : (
                <Link to="/profile" className="btn btn-outline btn-sm">
                  <User size={15} />
                  {user?.name?.split(' ')[0]}
                </Link>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-ghost btn-sm"
                title="Sign out"
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <div className="nav-auth-desktop" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Link to="/login" className="btn btn-ghost btn-sm">
                Sign In
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                Register
              </Link>
            </div>
          )}

          <button
            type="button"
            className="mobile-menu-toggle"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="mobile-drawer">
          <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input
              className="form-control"
              type="search"
              placeholder="Search products..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm">Go</button>
          </form>
          <Link to="/" className="nav-link" onClick={() => setMobileOpen(false)}>Home</Link>
          <Link to="/products" className="nav-link" onClick={() => setMobileOpen(false)}>All Products</Link>
          <Link to="/assistant" className="nav-link" onClick={() => setMobileOpen(false)}>AI Shopping Assistant</Link>
          {isAuthenticated && (
            <>
              <Link to="/orders" className="nav-link" onClick={() => setMobileOpen(false)}>
                <Package size={15} style={{ marginRight: 6, display: 'inline' }} />
                My Orders
              </Link>
              <Link to="/profile" className="nav-link" onClick={() => setMobileOpen(false)}>Profile</Link>
              {isManager && (
                <Link to="/manager/dashboard" className="nav-link" onClick={() => setMobileOpen(false)}>Manager Dashboard</Link>
              )}
              {isAdmin && (
                <Link to="/admin/dashboard" className="nav-link" onClick={() => setMobileOpen(false)}>Admin Dashboard</Link>
              )}
              <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout}>
                Sign Out
              </button>
            </>
          )}
          {!isAuthenticated && (
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <Link to="/login" className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={() => setMobileOpen(false)}>
                Sign In
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => setMobileOpen(false)}>
                Register
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
