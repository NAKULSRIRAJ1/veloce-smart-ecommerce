import { Link } from 'react-router-dom';
import { ShoppingCart, Sparkles, Star } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { FALLBACK_PRODUCT_IMAGE, formatCurrency } from '../utils/format';
import './ProductCard.css';

export default function ProductCard({ product, badgeLabel, reason, score }) {
  const { addItem } = useCart();
  const { showToast } = useToast();

  const outOfStock = product.stock <= 0;
  const lowStock = product.stock > 0 && product.stock <= 10;

  const handleAdd = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const res = addItem(product, 1);
    showToast(res.message, res.ok ? 'success' : 'warning');
  };

  return (
    <article className="product-card">
      <Link to={`/products/${product.prod_id}`} className="product-card-media">
        <img
          src={product.image_url || FALLBACK_PRODUCT_IMAGE}
          alt={product.name}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
          }}
        />
        <div className="product-card-badges">
          {badgeLabel ? (
            <span className="badge badge-primary" style={{ background: 'rgba(81,70,229,0.92)', color: '#fff' }}>
              <Sparkles size={11} />
              {badgeLabel}
            </span>
          ) : (
            <span />
          )}
          {outOfStock ? (
            <span className="badge badge-danger">Out of Stock</span>
          ) : lowStock ? (
            <span className="badge badge-warning">Only {product.stock} left</span>
          ) : null}
        </div>
      </Link>

      <div className="product-card-body">
        <span className="product-card-cat">{product.category_name}</span>
        <Link to={`/products/${product.prod_id}`} className="product-card-title">
          {product.name}
        </Link>

        {reason && (
          <div className="product-card-reason">
            <Sparkles size={12} style={{ flexShrink: 0 }} />
            <span>{reason}{score ? ` · ${(score * 100).toFixed(0)}% match` : ''}</span>
          </div>
        )}

        <div className="product-card-meta">
          <span className="product-card-rating">
            <Star size={14} fill="#F59E0B" color="#F59E0B" />
            {Number(product.rating || 4.5).toFixed(1)}
          </span>
          <span>{outOfStock ? 'Unavailable' : `${product.stock} in stock`}</span>
        </div>

        <div className="product-card-footer">
          <span className="product-card-price">{formatCurrency(product.price)}</span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={outOfStock}
            onClick={handleAdd}
          >
            <ShoppingCart size={14} />
            {outOfStock ? 'Sold Out' : 'Add'}
          </button>
        </div>
      </div>
    </article>
  );
}
