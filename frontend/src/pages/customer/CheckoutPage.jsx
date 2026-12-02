import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Banknote, CheckCircle2, CreditCard, Lock, Smartphone } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage, ordersAPI, paymentsAPI } from '../../services/api';
import { EmptyState } from '../../components/StateViews';
import TextToSpeechButton from '../../components/voice/TextToSpeechButton';
import { formatCurrency } from '../../utils/format';

export default function CheckoutPage() {
  const { user } = useAuth();
  const { items, subtotal, clearCart } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [shippingName, setShippingName] = useState(user?.name || '');
  const [shippingPhone, setShippingPhone] = useState(user?.phone || '');
  const [shippingCity, setShippingCity] = useState(user?.city || '');
  const [shippingAddress, setShippingAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CARD');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  if (confirmedOrder) {
    return (
      <div className="container page-enter" style={{ paddingTop: 48, maxWidth: 640 }}>
        <div className="card card-pad" style={{ textAlign: 'center', padding: 40 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'var(--color-success-soft)',
              color: 'var(--color-success)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
            }}
          >
            <CheckCircle2 size={34} />
          </div>
          <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 8 }}>Order Confirmed!</h1>
          <p style={{ color: 'var(--color-text-secondary)', marginBottom: 24 }}>
            Order <strong>#{confirmedOrder.order_id}</strong> has been placed successfully for{' '}
            <strong>{formatCurrency(confirmedOrder.total_amount)}</strong>.
          </p>

          <div
            style={{
              background: 'var(--color-surface-alt)',
              borderRadius: 'var(--radius-md)',
              padding: 16,
              textAlign: 'left',
              fontSize: 14,
              marginBottom: 24,
              display: 'grid',
              gap: 8,
            }}
          >
            <div><strong>Order Status:</strong> {confirmedOrder.status}</div>
            <div><strong>Payment Method:</strong> {confirmedOrder.payment?.method}</div>
            <div><strong>Payment Status:</strong> {confirmedOrder.payment?.status}</div>
            <div><strong>Reference:</strong> {confirmedOrder.payment?.transaction_ref}</div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
            <Link to="/orders" className="btn btn-primary">View My Orders</Link>
            <Link to="/products" className="btn btn-outline">Continue Shopping</Link>
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="container page-enter" style={{ paddingTop: 48 }}>
        <EmptyState
          title="No items to check out"
          description="Add products to your cart before proceeding to checkout."
          action={<Link to="/products" className="btn btn-primary">Browse Catalog</Link>}
        />
      </div>
    );
  }

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const orderRes = await ordersAPI.createOrder({
        items: items.map((i) => ({ prod_id: i.prod_id, quantity: i.quantity })),
        shipping_name: shippingName,
        shipping_address: shippingAddress,
        shipping_city: shippingCity,
        shipping_phone: shippingPhone,
        payment_method: paymentMethod,
      });
      let finalOrder = orderRes.data;

      // For Card and UPI, complete the simulated demo payment immediately
      if (paymentMethod === 'CARD' || paymentMethod === 'UPI') {
        const payRes = await paymentsAPI.processPayment({
          order_id: finalOrder.order_id,
          method: paymentMethod,
        });
        finalOrder = { ...finalOrder, payment: payRes.data };
      }

      clearCart();
      setConfirmedOrder(finalOrder);
      showToast(`Order #${finalOrder.order_id} placed successfully!`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Checkout failed. Please review stock and try again.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container page-enter" style={{ paddingTop: 36 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
        <h1 style={{ fontSize: 30, fontWeight: 800 }}>Secure Checkout</h1>
        <TextToSpeechButton pageMode="checkout" label="Checkout Voice Guide" />
      </div>

      <form onSubmit={handlePlaceOrder} className="split-aside-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card card-pad">
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>1. Customer & Delivery Details</h2>
            <div className="form-grid-2">
              <div className="form-group">
                <label className="form-label">Recipient Full Name</label>
                <input
                  className="form-control"
                  required
                  value={shippingName}
                  onChange={(e) => setShippingName(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Phone Number</label>
                <input
                  className="form-control"
                  required
                  value={shippingPhone}
                  onChange={(e) => setShippingPhone(e.target.value)}
                />
              </div>
              <div className="form-group form-span-full">
                <label className="form-label">Street Address</label>
                <textarea
                  className="form-control"
                  required
                  placeholder="House/Flat no., Street, Landmark"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">City</label>
                <input
                  className="form-control"
                  required
                  value={shippingCity}
                  onChange={(e) => setShippingCity(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Account Email</label>
                <input className="form-control" value={user?.email || ''} disabled />
              </div>
            </div>
          </div>

          <div className="card card-pad">
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 12 }}>2. Demo Payment Method</h2>
            <div
              style={{
                background: 'var(--color-primary-soft)',
                color: 'var(--color-primary-hover)',
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                fontSize: 13,
                marginBottom: 16,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Lock size={15} style={{ flexShrink: 0 }} />
              <span>
                Safe Academic Demo Payment: No card numbers, CVVs, or UPI PINs are requested or stored.
              </span>
            </div>

            <div className="payment-method-grid">
              {[
                { id: 'CARD', label: 'Demo Card', desc: 'Instant simulated authorization', Icon: CreditCard },
                { id: 'UPI', label: 'Demo UPI', desc: 'Instant simulated UPI transfer', Icon: Smartphone },
                { id: 'CASH', label: 'Cash on Delivery', desc: 'Pay upon delivery (Pending)', Icon: Banknote },
              ].map(({ id, label, desc, Icon }) => {
                const selected = paymentMethod === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPaymentMethod(id)}
                    style={{
                      textAlign: 'left',
                      padding: 16,
                      borderRadius: 'var(--radius-md)',
                      border: `2px solid ${selected ? 'var(--color-primary)' : 'var(--color-border)'}`,
                      background: selected ? 'var(--color-primary-soft)' : 'var(--color-surface)',
                      cursor: 'pointer',
                    }}
                  >
                    <Icon size={20} color={selected ? 'var(--color-primary)' : 'var(--color-muted)'} />
                    <div style={{ fontWeight: 700, fontSize: 14, marginTop: 8 }}>{label}</div>
                    <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 3 }}>{desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <aside className="card card-pad split-aside-sticky">
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>Order Summary</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {items.map((item) => (
              <div key={item.prod_id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>
                  {item.name} × {item.quantity}
                </span>
                <span style={{ fontWeight: 600 }}>{formatCurrency(item.price * item.quantity)}</span>
              </div>
            ))}
          </div>

          <div
            style={{
              borderTop: '1px solid var(--color-border)',
              marginTop: 16,
              paddingTop: 16,
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 18,
              fontWeight: 800,
            }}
          >
            <span>Total Payable</span>
            <span>{formatCurrency(subtotal)}</span>
          </div>

          <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: 20 }} disabled={submitting}>
            {submitting
              ? 'Processing Order...'
              : paymentMethod === 'CASH'
                ? 'Place Order (Cash on Delivery)'
                : `Confirm & Pay ${formatCurrency(subtotal)}`}
          </button>
        </aside>
      </form>
    </div>
  );
}
