import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage, ordersAPI } from '../../services/api';
import { formatCurrency, formatDate } from '../../utils/format';

export default function ProfilePage() {
  const { user, updateLocalProfile } = useAuth();
  const { showToast } = useToast();
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [city, setCity] = useState(user?.city || '');
  const [saving, setSaving] = useState(false);
  const [recentOrders, setRecentOrders] = useState([]);

  useEffect(() => {
    setName(user?.name || '');
    setPhone(user?.phone || '');
    setCity(user?.city || '');
  }, [user]);

  useEffect(() => {
    ordersAPI.getOrders({ page_size: 5 }).then((res) => setRecentOrders(res.data.results || [])).catch(() => {});
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateLocalProfile({ name, phone, city });
      showToast('Profile updated successfully.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to update profile.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="container page-enter" style={{ paddingTop: 36 }}>
      <h1 style={{ fontSize: 30, fontWeight: 800, marginBottom: 24 }}>My Profile</h1>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 24 }}>
        <form onSubmit={handleSave} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
            <span
              style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: 'var(--color-primary-soft)',
                color: 'var(--color-primary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <User size={22} />
            </span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 17 }}>{user?.name}</div>
              <div style={{ fontSize: 13, color: 'var(--color-muted)' }}>{user?.email}</div>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input className="form-control" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Email Address</label>
            <input className="form-control" value={user?.email || ''} disabled />
          </div>
          <div className="form-group">
            <label className="form-label">Phone Number</label>
            <input className="form-control" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">City</label>
            <input className="form-control" value={city} onChange={(e) => setCity(e.target.value)} />
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} />
            {saving ? 'Saving Changes...' : 'Save Profile'}
          </button>
        </form>

        <div className="card card-pad">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700 }}>Recent Orders</h2>
            <Link to="/orders" className="btn btn-ghost btn-sm">View all</Link>
          </div>
          {recentOrders.length === 0 ? (
            <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>No orders placed yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {recentOrders.map((order) => (
                <div
                  key={order.order_id}
                  style={{
                    padding: 14,
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>Order #{order.order_id}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--color-muted)' }}>{formatDate(order.order_date)}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 700 }}>{formatCurrency(order.total_amount)}</div>
                    <span className="badge badge-neutral">{order.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
