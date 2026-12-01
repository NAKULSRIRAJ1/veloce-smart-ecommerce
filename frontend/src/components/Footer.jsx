import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import './Footer.css';

export default function Footer() {
  const [email, setEmail] = useState('');
  const { showToast } = useToast();

  const handleSubscribe = (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    showToast('Subscribed to Veloce Smart Curations!', 'success');
    setEmail('');
  };

  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#FFFFFF', fontWeight: 800, fontSize: 19 }}>
              <span className="brand-mark"><Sparkles size={18} /></span>
              Veloce Smart Store
            </div>
            <p style={{ marginTop: 14, fontSize: 14, lineHeight: 1.65, color: '#9CA3AF' }}>
              A three-tier commercial shopping platform powered by hybrid Content-Based TF-IDF,
              User Collaborative Filtering, and real-time Trend Recommendation intelligence.
            </p>
          </div>

          <div>
            <div className="footer-title">Shop</div>
            <ul className="footer-links">
              <li><Link to="/products">All Products</Link></li>
              <li><Link to="/products?sort=popularity">Best Sellers</Link></li>
              <li><Link to="/products?sort=newest">New Arrivals</Link></li>
              <li><Link to="/cart">Shopping Cart</Link></li>
            </ul>
          </div>

          <div>
            <div className="footer-title">Account</div>
            <ul className="footer-links">
              <li><Link to="/login">Customer Sign In</Link></li>
              <li><Link to="/register">Create Account</Link></li>
              <li><Link to="/orders">Order History</Link></li>
              <li><Link to="/manager/dashboard">Store Manager Console</Link></li>
              <li><Link to="/admin/dashboard">Admin Console</Link></li>
            </ul>
          </div>

          <div>
            <div className="footer-title">Stay Updated</div>
            <p style={{ fontSize: 13.5, color: '#9CA3AF' }}>
              Get curated product launches and personalized picks delivered weekly.
            </p>
            <form className="footer-newsletter-form" onSubmit={handleSubscribe}>
              <input
                type="email"
                placeholder="you@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <button type="submit" className="btn btn-primary btn-sm">Join</button>
            </form>
          </div>
        </div>

        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Veloce Smart E-Commerce Recommendation Engine. Academic Full-Stack Platform.</span>
          <span>React + Vite · Django REST Framework · Supabase PostgreSQL</span>
        </div>
      </div>
    </footer>
  );
}
