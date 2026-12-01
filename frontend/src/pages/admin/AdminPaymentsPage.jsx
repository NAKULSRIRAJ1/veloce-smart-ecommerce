import { useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw, Search } from 'lucide-react';
import { extractErrorMessage, paymentsAPI } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from '../../components/ConfirmDialog';
import { ErrorState, TableSkeleton } from '../../components/StateViews';
import { formatCurrency, formatDateTime } from '../../utils/format';

const PAY_BADGE = {
  PAID: 'badge-success',
  PENDING: 'badge-warning',
  REFUNDED: 'badge-danger',
};

export default function AdminPaymentsPage() {
  const { showToast } = useToast();
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [search, setSearch] = useState('');
  const [refundTarget, setRefundTarget] = useState(null);
  const [processing, setProcessing] = useState(false);

  const loadPayments = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await paymentsAPI.getPayments({
        page_size: 100,
        status: statusFilter || undefined,
        method: methodFilter || undefined,
        search: search.trim() || undefined,
      });
      setPayments(res.data.results || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load payments.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayments();
  }, [statusFilter, methodFilter]);

  const handleMarkPaid = async (payment) => {
    try {
      await paymentsAPI.processPayment({ order_id: payment.order, method: payment.method });
      showToast(`Payment #${payment.payment_id} marked PAID and stock deducted.`, 'success');
      loadPayments();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Could not process payment.'), 'error');
    }
  };

  const handleConfirmRefund = async () => {
    if (!refundTarget) return;
    setProcessing(true);
    try {
      await paymentsAPI.refundPayment(refundTarget.payment_id);
      showToast(`Refund completed for Payment #${refundTarget.payment_id} and stock restored.`, 'success');
      setRefundTarget(null);
      loadPayments();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Refund failed.'), 'error');
      setRefundTarget(null);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="page-enter">
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 26, fontWeight: 800 }}>Payment & Refund Management</h1>
        <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>
          Track simulated Cash, UPI, and Card transactions and process eligible refunds safely
        </p>
      </div>

      <div className="card card-pad" style={{ marginBottom: 20, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadPayments();
          }}
          style={{ display: 'flex', gap: 8, flex: 1, minWidth: 220 }}
        >
          <div style={{ position: 'relative', flex: 1 }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-muted)' }} />
            <input
              className="form-control"
              style={{ paddingLeft: 36 }}
              placeholder="Search reference, customer, order ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary">Search</button>
        </form>

        <select className="form-control" style={{ width: 160 }} value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}>
          <option value="">All Methods</option>
          <option value="CARD">Card</option>
          <option value="UPI">UPI</option>
          <option value="CASH">Cash</option>
        </select>

        <select className="form-control" style={{ width: 160 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="PAID">Paid</option>
          <option value="PENDING">Pending</option>
          <option value="REFUNDED">Refunded</option>
        </select>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={loadPayments} />
      ) : loading ? (
        <div className="card"><TableSkeleton rows={6} /></div>
      ) : (
        <div className="card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Payment ID</th>
                <th>Order</th>
                <th>Customer</th>
                <th>Method</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Reference</th>
                <th>Date</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((pay) => (
                <tr key={pay.payment_id}>
                  <td style={{ fontWeight: 700 }}>
                    #{pay.payment_id}{' '}
                    {pay.is_sample && <span className="badge badge-neutral" style={{ fontSize: 10 }}>Sample</span>}
                  </td>
                  <td>Order #{pay.order}</td>
                  <td>{pay.customer_name}</td>
                  <td><span className="badge badge-primary">{pay.method}</span></td>
                  <td style={{ fontWeight: 700 }}>{formatCurrency(pay.amount)}</td>
                  <td><span className={`badge ${PAY_BADGE[pay.status] || 'badge-neutral'}`}>{pay.status}</span></td>
                  <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{pay.transaction_ref || '—'}</td>
                  <td>{formatDateTime(pay.created_at)}</td>
                  <td style={{ textAlign: 'right' }}>
                    {pay.status === 'PENDING' && pay.order_status !== 'CANCELLED' && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handleMarkPaid(pay)}>
                        <CheckCircle2 size={14} /> Mark Paid
                      </button>
                    )}
                    {pay.status === 'PAID' && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ color: 'var(--color-danger)' }}
                        onClick={() => setRefundTarget(pay)}
                      >
                        <RotateCcw size={14} /> Refund
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(refundTarget)}
        title="Initiate Refund"
        danger
        loading={processing}
        message={`Refund ${formatCurrency(refundTarget?.amount)} for Payment #${refundTarget?.payment_id} (Order #${refundTarget?.order})? This cancels the order and restores deducted stock once.`}
        confirmLabel="Confirm Refund"
        onConfirm={handleConfirmRefund}
        onCancel={() => setRefundTarget(null)}
      />
    </div>
  );
}
