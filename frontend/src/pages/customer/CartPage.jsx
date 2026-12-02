import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { EmptyState } from '../../components/StateViews';
import TextToSpeechButton from '../../components/voice/TextToSpeechButton';
import { FALLBACK_PRODUCT_IMAGE, formatCurrency } from '../../utils/format';

export default function CartPage() {
  const { items, subtotal, itemCount, updateQuantity, removeItem } = useCart();
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const handleQuantityChange = (item, delta) => {
    const res = updateQuantity(item.prod_id, item.quantity + delta);
    if (!res.ok) {
      showToast(res.message, 'warning');
    }
  };

  if (items.length === 0) {
    return (
      <div className="container page-enter" style={{ paddingTop: 48 }}>
        <EmptyState
          title="Your shopping cart is empty"
          description="Explore our smart recommendations and add products to begin checkout."
          action={
            <Link to="/products" className="btn btn-primary">
              Browse Products
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="container page-enter" style={{ paddingTop: 36 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 30, fontWeight: 800, marginBottom: 6 }}>Shopping Cart</h1>
          <p style={{ color: 'var(--color-muted)' }}>
            {itemCount} {itemCount === 1 ? 'item' : 'items'} reserved for checkout
          </p>
        </div>
        <TextToSpeechButton pageMode="cart" label="Read My Cart" />
      </div>

      <div className="split-aside-layout">
        <div className="card">
          {items.map((item, idx) => (
            <div
              key={item.prod_id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 18,
                padding: 20,
                borderBottom: idx < items.length - 1 ? '1px solid var(--color-border)' : 'none',
                flexWrap: 'wrap',
              }}
            >
              <img
                src={item.image_url || FALLBACK_PRODUCT_IMAGE}
                alt={item.name}
                style={{ width: 88, height: 72, objectFit: 'cover', borderRadius: 'var(--radius-md)' }}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                }}
              />
              <div style={{ flex: 1, minWidth: 180 }}>
                <span style={{ fontSize: 12, color: 'var(--color-primary)', fontWeight: 600 }}>
                  {item.category_name}
                </span>
                <Link to={`/products/${item.prod_id}`} style={{ display: 'block', fontWeight: 700, fontSize: 15.5 }}>
                  {item.name}
                </Link>
                <div style={{ fontSize: 13, color: 'var(--color-muted)', marginTop: 2 }}>
                  {formatCurrency(item.price)} each · {item.stock} in stock
                </div>
              </div>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  border: '1px solid var(--color-border-strong)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => handleQuantityChange(item, -1)}
                  aria-label="Decrease quantity"
                >
                  <Minus size={14} />
                </button>
                <span style={{ padding: '0 12px', fontWeight: 700 }}>{item.quantity}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => handleQuantityChange(item, 1)}
                  aria-label="Increase quantity"
                >
                  <Plus size={14} />
                </button>
              </div>

              <div style={{ minWidth: 96, textAlign: 'right', fontWeight: 800, fontSize: 16 }}>
                {formatCurrency(item.price * item.quantity)}
              </div>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => removeItem(item.prod_id)}
                title="Remove item"
                style={{ color: 'var(--color-danger)' }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>

        <aside className="card card-pad split-aside-sticky">
          <h2 style={{ fontSize: 19, fontWeight: 800, marginBottom: 16 }}>Order Summary</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14.5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-text-secondary)' }}>
              <span>Subtotal ({itemCount} items)</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-text-secondary)' }}>
              <span>Shipping</span>
              <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>Free</span>
            </div>
            <div
              style={{
                borderTop: '1px solid var(--color-border)',
                paddingTop: 14,
                marginTop: 4,
                display: 'flex',
                justifyContent: 'space-between',
                fontWeight: 800,
                fontSize: 18,
              }}
            >
              <span>Total</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-lg"
            style={{ width: '100%', marginTop: 22 }}
            onClick={() => navigate(isAuthenticated ? '/checkout' : '/login?redirect=/checkout')}
          >
            <ShoppingBag size={17} />
            {isAuthenticated ? 'Proceed to Checkout' : 'Sign In to Checkout'}
            <ArrowRight size={16} />
          </button>
        </aside>
      </div>
    </div>
  );
}
