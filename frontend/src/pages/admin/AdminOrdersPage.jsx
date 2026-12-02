import { useEffect, useState } from 'react';
import { Eye, Search, X } from 'lucide-react';
import { extractErrorMessage, ordersAPI } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { ErrorState, TableSkeleton } from '../../components/StateViews';
import { formatCurrency, formatDateTime } from '../../utils/format';

const STATUS_BADGE = {
  COMPLETED: 'badge-success',
  PENDING: 'badge-warning',
  CANCELLED: 'badge-danger',
  PAID: 'badge-success',
  REFUNDED: 'badge-neutral',
};

export default function AdminOrdersPage() {
  const { showToast } = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);

  const loadOrders = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await ordersAPI.getOrders({
        page_size: 100,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
      });
      setOrders(res.data.results || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load orders.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, [statusFilter]);

  const handleStatusChange = async (orderId, newStatus) => {
    try {
      await ordersAPI.updateOrderStatus(orderId, newStatus);
      showToast(`Order #${orderId} updated to ${newStatus}.`, 'success');
      loadOrders();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Could not update order status.'), 'error');
    }
  };

  return (
    <div className="page-enter">
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 26, fontWeight: 800 }}>Order Management</h1>
        <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>
          Track orders, inspect line items, and manage status transitions with transactional stock integrity
        </p>
      </div>

      <div className="card card-pad" style={{ marginBottom: 20, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadOrders();
          }}
          style={{ display: 'flex', gap: 8, flex: 1, minWidth: 220 }}
        >
          <div style={{ position: 'relative', flex: 1 }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-muted)' }} />
            <input
              className="form-control"
              style={{ paddingLeft: 36 }}
              placeholder="Search by Order ID or Customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary">Search</button>
        </form>

        <select className="form-control" style={{ width: 180 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="PENDING">Pending</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={loadOrders} />
      ) : loading ? (
        <div className="card"><TableSkeleton rows={6} /></div>
      ) : (
        <div className="card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Order Date</th>
                <th>Total</th>
                <th>Order Status</th>
                <th>Payment Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.order_id}>
                  <td style={{ fontWeight: 700 }}>
                    #{order.order_id}{' '}
                    {order.is_sample && <span className="badge badge-neutral" style={{ fontSize: 10 }}>Sample</span>}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{order.customer_name}</div>
                    <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{order.customer_email}</div>
                  </td>
                  <td>{formatDateTime(order.order_date)}</td>
                  <td style={{ fontWeight: 700 }}>{formatCurrency(order.total_amount)}</td>
                  <td>
                    <select
                      className="form-control"
                      style={{ width: 140, padding: '5px 8px', fontSize: 12.5 }}
                      value={order.status}
                      disabled={order.status === 'CANCELLED'}
                      onChange={(e) => handleStatusChange(order.order_id, e.target.value)}
                    >
                      <option value="PENDING">PENDING</option>
                      <option value="COMPLETED">COMPLETED</option>
                      <option value="CANCELLED">CANCELLED</option>
                    </select>
                  </td>
                  <td>
                    <span className={`badge ${STATUS_BADGE[order.payment?.status] || 'badge-neutral'}`}>
                      {order.payment?.method} · {order.payment?.status || 'N/A'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setSelectedOrder(order)}>
                      <Eye size={14} /> View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedOrder && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel wide">
            <div className="modal-header">
              <h3 style={{ fontSize: 18 }}>Order #{selectedOrder.order_id} Breakdown</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedOrder(null)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="form-grid-2" style={{ fontSize: 14 }}>
                <div><strong>Customer:</strong> {selectedOrder.customer_name}</div>
                <div><strong>Status:</strong> {selectedOrder.status}</div>
                <div><strong>Stock Deducted:</strong> {selectedOrder.stock_deducted ? 'Yes' : 'No'}</div>
                <div><strong>Stock Restored:</strong> {selectedOrder.stock_restored ? 'Yes' : 'No'}</div>
              </div>
              <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Price (at purchase)</th>
                    <th style={{ textAlign: 'right' }}>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedOrder.items?.map((item) => (
                    <tr key={item.item_id}>
                      <td>{item.product_name}</td>
                      <td>{item.quantity}</td>
                      <td>{formatCurrency(item.price)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrency(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
