import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, MessageSquareText, Minus, Plus, ShieldCheck, ShoppingCart, Sparkles, Star, Truck } from 'lucide-react';
import { aiAPI, catalogAPI, extractErrorMessage, recommendationsAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import ProductCard from '../../components/ProductCard';
import { ErrorState, ProductGridSkeleton } from '../../components/StateViews';
import TextToSpeechButton from '../../components/voice/TextToSpeechButton';
import { FALLBACK_PRODUCT_IMAGE, formatCurrency, formatDate } from '../../utils/format';

export default function ProductDetailPage() {
  const { id } = useParams();
  const { isAuthenticated, isManagement } = useAuth();
  const { addItem } = useCart();
  const { showToast } = useToast();

  const [product, setProduct] = useState(null);
  const [similar, setSimilar] = useState([]);
  const [related, setRelated] = useState([]);
  const [reviewsData, setReviewsData] = useState({ summary: { total: 0, positive: 0, neutral: 0, negative: 0 }, results: [] });
  const [reviewForm, setReviewForm] = useState({ rating: 5, title: '', comment: '' });
  const [submittingReview, setSubmittingReview] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadProduct = async () => {
    setLoading(true);
    setError('');
    try {
      const prodRes = await catalogAPI.getProduct(id);
      const prodData = prodRes.data;
      setProduct(prodData);
      setQuantity(1);

      // Track product view interaction when authenticated customer visits
      if (isAuthenticated && !isManagement) {
        recommendationsAPI.trackInteraction(prodData.prod_id, 'VIEW').catch(() => {});
      }

      const [simRes, catRes, revRes] = await Promise.all([
        recommendationsAPI.getSimilar(prodData.prod_id, 4),
        catalogAPI.getProducts({ category: prodData.category, page_size: 5 }),
        aiAPI.getReviews({ product: prodData.prod_id }),
      ]);
      setSimilar(simRes.data.results || []);
      setRelated((catRes.data.results || []).filter((p) => p.prod_id !== prodData.prod_id).slice(0, 4));
      setReviewsData(revRes.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load product details.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProduct();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [id]);

  if (loading) {
    return (
      <div className="container" style={{ paddingTop: 36 }}>
        <div className="skeleton" style={{ height: 420, marginBottom: 40 }} />
        <ProductGridSkeleton count={4} />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="container" style={{ paddingTop: 36 }}>
        <ErrorState title="Product not found" message={error} onRetry={loadProduct} />
      </div>
    );
  }

  const outOfStock = product.stock <= 0;

  const handleAddToCart = () => {
    const res = addItem(product, quantity);
    showToast(res.message, res.ok ? 'success' : 'warning');
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    setSubmittingReview(true);
    try {
      await aiAPI.createReview({
        prod_id: product.prod_id,
        rating: Number(reviewForm.rating),
        title: reviewForm.title,
        comment: reviewForm.comment,
      });
      showToast('Review submitted and analyzed by AI sentiment classifier!', 'success');
      setReviewForm({ rating: 5, title: '', comment: '' });
      const revRes = await aiAPI.getReviews({ product: product.prod_id });
      setReviewsData(revRes.data);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Could not submit review.'), 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="container page-enter" style={{ paddingTop: 28 }}>
      <Link to="/products" className="btn btn-ghost btn-sm" style={{ marginBottom: 20 }}>
        <ArrowLeft size={15} />
        Back to Catalog
      </Link>

      <div className="card product-detail-card">
        <div className="product-detail-media">
          <img
            src={product.image_url || FALLBACK_PRODUCT_IMAGE}
            alt={product.name}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
            }}
          />
        </div>

        <div className="product-detail-body">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <span className="badge badge-primary">{product.category_name}</span>
            <span style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>SKU: {product.sku}</span>
          </div>

          <h1 style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.2 }}>{product.name}</h1>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700 }}>
              <Star size={16} fill="#F59E0B" color="#F59E0B" />
              {Number(product.rating || 4.5).toFixed(1)}
            </span>
            <span style={{ color: 'var(--color-border-strong)' }}>|</span>
            {outOfStock ? (
              <span className="badge badge-danger">Out of Stock</span>
            ) : product.stock <= 10 ? (
              <span className="badge badge-warning">Low Stock ({product.stock} left)</span>
            ) : (
              <span className="badge badge-success">In Stock ({product.stock} available)</span>
            )}
          </div>

          <div style={{ fontSize: 32, fontWeight: 800, fontFamily: 'var(--font-display)', color: 'var(--color-secondary)' }}>
            {formatCurrency(product.price)}
          </div>

          <p style={{ color: 'var(--color-text-secondary)', fontSize: 15, lineHeight: 1.7 }}>
            {product.description}
          </p>

          <div style={{ marginTop: 4 }}>
            <TextToSpeechButton prodId={product.prod_id} label="Explain This Product" variant="outline" size="md" />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 8, flexWrap: 'wrap' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                border: '1px solid var(--color-border-strong)',
                borderRadius: 'var(--radius-md)',
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ borderRadius: 0 }}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={outOfStock || quantity <= 1}
              >
                <Minus size={15} />
              </button>
              <span style={{ padding: '0 16px', fontWeight: 700, fontSize: 15 }}>{quantity}</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ borderRadius: 0 }}
                onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                disabled={outOfStock || quantity >= product.stock}
              >
                <Plus size={15} />
              </button>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-lg"
              style={{ flex: 1 }}
              disabled={outOfStock}
              onClick={handleAddToCart}
            >
              <ShoppingCart size={18} />
              {outOfStock ? 'Currently Unavailable' : 'Add to Cart'}
            </button>
          </div>

          <div className="detail-perks-grid">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Truck size={16} color="var(--color-primary)" />
              Fast insured delivery
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={16} color="var(--color-success)" />
              Verified stock & warranty
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={16} color="var(--color-primary)" />
              Easy order cancellation
            </div>
          </div>
        </div>
      </div>

      {/* Similar Products (TF-IDF Content-Based) */}
      {similar.length > 0 && (
        <section style={{ marginTop: 48 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
            <Sparkles size={20} color="var(--color-primary)" />
            <h2 style={{ fontSize: 22, fontWeight: 800 }}>Similar Products (Content-Based TF-IDF)</h2>
          </div>
          <div className="grid-products">
            {similar.map((item) => (
              <ProductCard
                key={item.product.prod_id}
                product={item.product}
                badgeLabel="Similar"
                reason={item.reason || 'TF-IDF Cosine Match'}
                score={item.score}
              />
            ))}
          </div>
        </section>
      )}

      {/* Related Category Products */}
      {related.length > 0 && (
        <section style={{ marginTop: 48 }}>
          <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 20 }}>More in {product.category_name}</h2>
          <div className="grid-products">
            {related.map((prod) => (
              <ProductCard key={prod.prod_id} product={prod} />
            ))}
          </div>
        </section>
      )}

      {/* Customer Reviews & NLP Sentiment */}
      <section style={{ marginTop: 48 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <MessageSquareText size={20} color="var(--color-primary)" />
            <h2 style={{ fontSize: 22, fontWeight: 800 }}>
              Customer Reviews ({reviewsData.summary.total})
            </h2>
          </div>
          {reviewsData.summary.total > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <span className="badge badge-primary">
                {reviewsData.summary.positive_pct ?? 0}% Positive Sentiment
              </span>
              <span className="badge badge-success">{reviewsData.summary.positive} Positive</span>
              <span className="badge badge-warning">{reviewsData.summary.neutral} Neutral</span>
              <span className="badge badge-danger">{reviewsData.summary.negative} Negative</span>
            </div>
          )}
        </div>

        {reviewsData.summary.top_keywords?.length > 0 && (
          <div
            className="card card-pad"
            style={{
              marginBottom: 18,
              padding: '12px 18px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-muted)' }}>
              Extracted Review Topics:
            </span>
            {reviewsData.summary.top_keywords.map((kw) => (
              <span key={kw} className="badge badge-neutral">{kw}</span>
            ))}
          </div>
        )}

        <div className="review-split-grid">
          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {reviewsData.results.length === 0 ? (
              <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>
                No reviews yet for this product. Be the first to share your experience!
              </p>
            ) : (
              reviewsData.results.map((rev) => (
                <div
                  key={rev.review_id}
                  style={{
                    paddingBottom: 14,
                    borderBottom: '1px solid var(--color-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong>{rev.title || rev.customer_name}</strong>
                    <span
                      className={`badge ${
                        rev.sentiment_label === 'POSITIVE'
                          ? 'badge-success'
                          : rev.sentiment_label === 'NEGATIVE'
                            ? 'badge-danger'
                            : 'badge-warning'
                      }`}
                    >
                      {rev.sentiment_label}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--color-muted)' }}>
                    {rev.customer_name} · {rev.rating}/5 stars · {formatDate(rev.created_at)}
                  </div>
                  <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>{rev.comment}</p>
                </div>
              ))
            )}
          </div>

          <div className="card card-pad">
            <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 12 }}>Write a Verified Review</h3>
            {isAuthenticated && !isManagement ? (
              <form onSubmit={handleReviewSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Star Rating</label>
                  <select
                    className="form-control"
                    value={reviewForm.rating}
                    onChange={(e) => setReviewForm({ ...reviewForm, rating: e.target.value })}
                  >
                    <option value={5}>5 Stars — Excellent</option>
                    <option value={4}>4 Stars — Good</option>
                    <option value={3}>3 Stars — Average</option>
                    <option value={2}>2 Stars — Poor</option>
                    <option value={1}>1 Star — Very Poor</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Headline</label>
                  <input
                    className="form-control"
                    placeholder="Summarize your experience"
                    value={reviewForm.title}
                    onChange={(e) => setReviewForm({ ...reviewForm, title: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Review Details</label>
                  <textarea
                    className="form-control"
                    required
                    minLength={5}
                    placeholder="Share build quality, battery, sound, or performance thoughts..."
                    value={reviewForm.comment}
                    onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={submittingReview}>
                  {submittingReview ? 'Analyzing & Saving...' : 'Submit Review'}
                </button>
              </form>
            ) : (
              <p style={{ fontSize: 14, color: 'var(--color-muted)' }}>
                <Link to="/login" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>Sign in as a customer</Link> to submit a review. Reviews are automatically classified by our NLP sentiment model.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
