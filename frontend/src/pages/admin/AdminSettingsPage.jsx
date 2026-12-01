import { useState } from 'react';
import { Database, Save, ShieldCheck, Sliders } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../services/api';

export default function AdminSettingsPage() {
  const { user, updateLocalProfile } = useAuth();
  const { showToast } = useToast();
  const [name, setName] = useState(user?.name || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateLocalProfile({ name });
      showToast('Admin profile updated.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to update profile.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-enter">
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 26, fontWeight: 800 }}>Platform Settings</h1>
        <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>
          Store manager profile, hybrid recommendation engine parameters, and architecture health
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
        <form onSubmit={handleSave} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 17 }}>
            <ShieldCheck size={19} color="var(--color-primary)" />
            Admin Account
          </div>
          <div className="form-group">
            <label className="form-label">Display Name</label>
            <input className="form-control" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Email</label>
            <input className="form-control" value={user?.email || ''} disabled />
          </div>
          <div className="form-group">
            <label className="form-label">Role</label>
            <input className="form-control" value={user?.role || 'ADMIN'} disabled />
          </div>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={15} />
            {saving ? 'Saving...' : 'Save Account'}
          </button>
        </form>

        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 17 }}>
            <Sliders size={19} color="var(--color-primary)" />
            Hybrid Recommendation Weights
          </div>
          <p style={{ fontSize: 13.5, color: 'var(--color-muted)' }}>
            Configured scoring weights for personalized customer recommendations (with automatic cold-start fallback):
          </p>
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: 12, background: 'var(--color-surface-alt)', borderRadius: 8 }}>
              <span>Content-Based (TF-IDF + Cosine)</span>
              <strong>40%</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: 12, background: 'var(--color-surface-alt)', borderRadius: 8 }}>
              <span>Collaborative Filtering (User-Item Matrix)</span>
              <strong>35%</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: 12, background: 'var(--color-surface-alt)', borderRadius: 8 }}>
              <span>Trend Velocity & Popularity</span>
              <strong>25%</strong>
            </div>
          </div>
        </div>

        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 17 }}>
            <Database size={19} color="var(--color-success)" />
            Three-Tier Architecture
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--color-text-secondary)', lineHeight: 1.65 }}>
            <div>• <strong>Presentation Tier:</strong> React + Vite + Normal CSS</div>
            <div>• <strong>Application Tier:</strong> Django + DRF + Scikit-Learn</div>
            <div>• <strong>Data Tier:</strong> Django ORM → PostgreSQL / Supabase</div>
            <div>• <strong>Security:</strong> JWT Bearer auth, PBKDF2 hashing, role-based API permissions</div>
          </div>
        </div>
      </div>
    </div>
  );
}
