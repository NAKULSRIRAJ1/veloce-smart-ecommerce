import { useEffect, useState } from 'react';
import { Edit2, Eye, Search, Trash2, X } from 'lucide-react';
import { customersAPI, extractErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from '../../components/ConfirmDialog';
import { ErrorState, TableSkeleton } from '../../components/StateViews';
import { formatCurrency, formatDate } from '../../utils/format';

export default function AdminCustomersPage() {
  const { showToast } = useToast();
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('');

  const [historyModal, setHistoryModal] = useState(null);
  const [historyOrders, setHistoryOrders] = useState([]);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', phone: '', city: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadCustomers = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await customersAPI.getCustomers({
        page_size: 100,
        search: search.trim() || undefined,
        city: cityFilter.trim() || undefined,
      });
      setCustomers(res.data.results || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load customers.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, []);

  const viewCustomerOrders = async (cust) => {
    setHistoryModal(cust);
    try {
      const res = await customersAPI.getCustomerOrders(cust.cust_id);
      setHistoryOrders(res.data || []);
    } catch {
      setHistoryOrders([]);
    }
  };

  const openEdit = (cust) => {
    setEditTarget(cust);
    setEditForm({ name: cust.name, email: cust.email, phone: cust.phone || '', city: cust.city || '' });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    try {
      await customersAPI.updateCustomer(editTarget.cust_id, editForm);
      showToast('Customer updated.', 'success');
      setEditTarget(null);
      loadCustomers();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to update customer.'), 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await customersAPI.deleteCustomer(deleteTarget.cust_id);
      showToast('Customer deleted.', 'success');
      setDeleteTarget(null);
      loadCustomers();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Cannot delete customer.'), 'error');
      setDeleteTarget(null);
    }
  };

  return (
    <div className="page-enter">
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 26, fontWeight: 800 }}>Customer Management</h1>
        <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>View customer profiles, lifetime spend, and order history</p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadCustomers();
        }}
        className="card card-pad"
        style={{ marginBottom: 20, display: 'flex', flexWrap: 'wrap', gap: 12 }}
      >
        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-muted)' }} />
          <input
            className="form-control"
            style={{ paddingLeft: 36 }}
            placeholder="Search name, email, phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <input
          className="form-control"
          style={{ width: 180 }}
          placeholder="Filter by city..."
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
        />
        <button type="submit" className="btn btn-primary">Filter</button>
      </form>

      {error ? (
        <ErrorState message={error} onRetry={loadCustomers} />
      ) : loading ? (
        <div className="card"><TableSkeleton rows={6} /></div>
      ) : (
        <div className="card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>City</th>
                <th>Orders</th>
                <th>Total Spent</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.cust_id}>
                  <td>#{c.cust_id}</td>
                  <td style={{ fontWeight: 700 }}>{c.name}</td>
                  <td>{c.email}</td>
                  <td>{c.phone || '—'}</td>
                  <td>{c.city || '—'}</td>
                  <td><span className="badge badge-primary">{c.total_orders}</span></td>
                  <td style={{ fontWeight: 700 }}>{formatCurrency(c.total_spent)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => viewCustomerOrders(c)}>
                        <Eye size={14} /> History
                      </button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => openEdit(c)}>
                        <Edit2 size={14} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--color-danger)' }} onClick={() => setDeleteTarget(c)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <div className="modal-header">
              <h3 style={{ fontSize: 18 }}>Edit Customer #{editTarget.cust_id}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditTarget(null)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveEdit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Name</label>
                  <input className="form-control" required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Email</label>
                  <input type="email" className="form-control" required value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Phone</label>
                  <input className="form-control" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">City</label>
                  <input className="form-control" value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setEditTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historyModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel wide">
            <div className="modal-header">
              <h3 style={{ fontSize: 18 }}>{historyModal.name} — Order History</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHistoryModal(null)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              {historyOrders.length === 0 ? (
                <p style={{ color: 'var(--color-muted)' }}>This customer has no orders yet.</p>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Date</th>
                      <th>Items</th>
                      <th>Total</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyOrders.map((o) => (
                      <tr key={o.order_id}>
                        <td style={{ fontWeight: 700 }}>#{o.order_id}</td>
                        <td>{formatDate(o.order_date)}</td>
                        <td>{o.items?.length || 0}</td>
                        <td style={{ fontWeight: 700 }}>{formatCurrency(o.total_amount)}</td>
                        <td><span className="badge badge-neutral">{o.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Customer"
        danger
        message={`Delete customer "${deleteTarget?.name}"? Customers with existing order history cannot be deleted per business audit rules.`}
        confirmLabel="Delete Customer"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
