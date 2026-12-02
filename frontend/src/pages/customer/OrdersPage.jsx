import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, Eye, X, XCircle } from 'lucide-react';
import { extractErrorMessage, ordersAPI, paymentsAPI } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from '../../components/ConfirmDialog';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/StateViews';
import TextToSpeechButton from '../../components/voice/TextToSpeechButton';
import { formatCurrency, formatDateTime } from '../../utils/format';

const STATUS_BADGE = {
  COMPLETED: 'badge-success',
  PENDING: 'badge-warning',
  CANCELLED: 'badge-danger',
  PAID: 'badge-success',
  REFUNDED: 'badge-neutral',
};

export default function OrdersPage() {
  const { showToast } = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const loadOrders = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await ordersAPI.getOrders({ page_size: 50 });
      setOrders(res.data.results || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load your orders.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setActionLoading(true);
    try {
      await ordersAPI.cancelOrder(cancelTarget.order_id);
      showToast(`Order #${cancelTarget.order_id} cancelled.`, 'success');
      setCancelTarget(null);
      loadOrders();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Could not cancel order.'), 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDemoPay = async (order) => {
    try {
      await paymentsAPI.processPayment({
        order_id: order.order_id,
        method: order.payment?.method || 'CARD',
      });
      showToast(`Demo payment completed for Order #${order.order_id}.`, 'success');
      loadOrders();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Payment processing failed.'), 'error');
    }
  };

  return (
    <div className="container page-enter" style={{ paddingTop: 36 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 30, fontWeight: 800 }}>My Orders</h1>
          <p style={{ color: 'var(--color-muted)', fontSize: 14.5 }}>
            Track order fulfillment, payment status, and eligible cancellations
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <TextToSpeechButton pageMode="orders" label="Listen to Order Status" />
          <Link to="/products" className="btn btn-outline btn-sm">Continue Shopping</Link>
        </div>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={loadOrders} />
      ) : loading ? (
        <div className="card"><TableSkeleton rows={5} /></div>
      ) : orders.length === 0 ? (
        <EmptyState
          title="No orders yet"
          description="You have not placed any orders yet. Discover personalized products in the store."
          action={<Link to="/products" className="btn btn-primary">Explore Products</Link>}
        />
      ) : (
        <div className="card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Date</th>
                <th>Products</th>
                <th>Total</th>
                <th>Order Status</th>
                <th>Payment</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const canCancel = order.status === 'PENDING';
                const canPay = order.status === 'PENDING' && order.payment?.status === 'PENDING';
                return (
                  <tr key={order.order_id}>
                    <td style={{ fontWeight: 700 }}>#{order.order_id}</td>
                    <td>{formatDateTime(order.order_date)}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {order.items?.[0]?.product_name}
                        {order.items?.length > 1 ? ` +${order.items.length - 1} more` : ''}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>
                        {order.items?.reduce((acc, i) => acc + i.quantity, 0)} items
                      </div>
                    </td>
                    <td style={{ fontWeight: 700 }}>{formatCurrency(order.total_amount)}</td>
                    <td>
                      <span className={`badge ${STATUS_BADGE[order.status] || 'badge-neutral'}`}>
                        {order.status}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${STATUS_BADGE[order.payment?.status] || 'badge-neutral'}`}>
                        {order.payment?.method} · {order.payment?.status || 'N/A'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => setSelectedOrder(order)}
                        >
                          <Eye size={14} /> Details
                        </button>
                        {canPay && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleDemoPay(order)}
                          >
                            <CreditCard size={14} /> Pay Now
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--color-danger)' }}
                            onClick={() => setCancelTarget(order)}
                          >
                            <XCircle size={14} /> Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedOrder && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel wide">
            <div className="modal-header">
              <h3 style={{ fontSize: 18 }}>Order #{selectedOrder.order_id} Details</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedOrder(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div className="form-grid-2" style={{ fontSize: 14 }}>
                <div><strong>Status:</strong> {selectedOrder.status}</div>
                <div><strong>Order Date:</strong> {formatDateTime(selectedOrder.order_date)}</div>
                <div><strong>Payment:</strong> {selectedOrder.payment?.method} ({selectedOrder.payment?.status})</div>
                <div><strong>Ref:</strong> {selectedOrder.payment?.transaction_ref || '—'}</div>
                <div className="form-span-full">
                  <strong>Delivery:</strong> {selectedOrder.shipping_name}, {selectedOrder.shipping_address},{' '}
                  {selectedOrder.shipping_city} ({selectedOrder.shipping_phone})
                </div>
              </div>

              <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Unit Price</th>
                    <th style={{ textAlign: 'right' }}>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedOrder.items?.map((item) => (
                    <tr key={item.item_id}>
                      <td>{item.product_name} <span style={{ color: 'var(--color-muted)', fontSize: 12 }}>({item.product_sku})</span></td>
                      <td>{item.quantity}</td>
                      <td>{formatCurrency(item.price)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrency(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>

              <div style={{ textAlign: 'right', fontSize: 18, fontWeight: 800 }}>
                Total: {formatCurrency(selectedOrder.total_amount)}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Order"
        danger
        loading={actionLoading}
        message={`Are you sure you want to cancel Order #${cancelTarget?.order_id}? Any deducted inventory will be restored automatically.`}
        confirmLabel="Yes, Cancel Order"
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
