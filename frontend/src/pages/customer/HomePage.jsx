import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Cpu,
  Flame,
  Headphones,
  Home,
  Camera,
  Watch,
  Briefcase,
  Sparkles,
  TrendingUp,
  Award,
  Clock,
} from 'lucide-react';
import { catalogAPI, recommendationsAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import ProductCard from '../../components/ProductCard';
import { ErrorState, ProductGridSkeleton } from '../../components/StateViews';
import TextToSpeechButton from '../../components/voice/TextToSpeechButton';
import { FALLBACK_PRODUCT_IMAGE, formatCurrency } from '../../utils/format';
import './HomePage.css';

const CATEGORY_ICONS = [Headphones, Cpu, Home, Camera, Watch, Briefcase];

export default function HomePage() {
  const { isAuthenticated, isManagement } = useAuth();
  const [categories, setCategories] = useState([]);
  const [personalized, setPersonalized] = useState({ mode: '', weights: {}, results: [] });
  const [trending, setTrending] = useState([]);
  const [bestSellers, setBestSellers] = useState([]);
  const [recentlyViewed, setRecentlyViewed] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHomeData = async () => {
    setLoading(true);
    setError('');
    try {
      const [catRes, persRes, trendRes, bestRes] = await Promise.all([
        catalogAPI.getCategories(),
        recommendationsAPI.getPersonalized(4),
        recommendationsAPI.getTrending(4),
        catalogAPI.getProducts({ sort: 'popularity', page_size: 4 }),
      ]);
      setCategories(catRes.data);
      setPersonalized(persRes.data);
      setTrending(trendRes.data.results || []);
      setBestSellers(bestRes.data.results || []);

      if (isAuthenticated && !isManagement) {
        const recentRes = await recommendationsAPI.getRecentlyViewed();
        setRecentlyViewed(recentRes.data.results || []);
      } else {
        setRecentlyViewed([]);
      }
    } catch (err) {
      setError('Could not load storefront catalog. Make sure the Django API server is running.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHomeData();
  }, [isAuthenticated, isManagement]);

  const workspaceCategory = categories.find((c) => c.name.toLowerCase().includes('computing') || c.name.toLowerCase().includes('workspace'));
  const workspaceUrl = workspaceCategory ? `/products?category=${workspaceCategory.category_id}` : '/products';

  const showcaseItems = (trending.length > 0 ? trending.map((r) => r.product) : bestSellers).slice(0, 2);

  return (
    <div className="page-enter">
      {/* Hero Banner */}
      <section className="hero-section">
        <div className="container hero-grid">
          <div>
            <span className="hero-pill">
              <Sparkles size={14} />
              Hybrid ML Recommendation Engine
            </span>
            <h1 className="hero-title">
              Curated essentials, tailored intelligently to your style.
            </h1>
            <p className="hero-subtitle">
              Discover flagship audio, creator hardware, and minimalist living gear powered by
              TF-IDF content similarity, collaborative shopper intelligence, and live trend velocity.
            </p>
            <div className="hero-actions">
              <Link to="/products" className="btn btn-primary btn-lg">
                Explore Catalog
                <ArrowRight size={17} />
              </Link>
              <Link to="/assistant" className="btn btn-outline btn-lg">
                <Sparkles size={16} />
                Ask AI Assistant
              </Link>
              <TextToSpeechButton pageMode="home" label="Listen & Understand" size="lg" />
              {!isAuthenticated ? (
                <Link to="/login" className="btn btn-ghost btn-lg">
                  Sign In
                </Link>
              ) : (
                <a href="#personalized" className="btn btn-ghost btn-lg">
                  Personal Picks
                </a>
              )}
            </div>
          </div>

          <div className="hero-showcase">
            {showcaseItems.map((item) => (
              <Link key={item.prod_id} to={`/products/${item.prod_id}`} className="hero-showcase-card">
                <img
                  src={item.image_url || FALLBACK_PRODUCT_IMAGE}
                  alt={item.name}
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                  }}
                />
                <div style={{ fontSize: 12, color: 'var(--color-primary)', fontWeight: 600 }}>
                  {item.category_name}
                </div>
                <div style={{ fontWeight: 700, fontSize: 14, margin: '2px 0 4px' }}>{item.name}</div>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{formatCurrency(item.price)}</div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <div className="container">
        {error && (
          <div style={{ marginTop: 32 }}>
            <ErrorState message={error} onRetry={loadHomeData} />
          </div>
        )}

        {/* Featured Categories */}
        <section className="section-block">
          <div className="section-header">
            <div>
              <h2 className="section-title">Featured Categories</h2>
              <p className="section-subtitle">Explore precision hardware and lifestyle collections</p>
            </div>
            <Link to="/products" className="btn btn-ghost btn-sm">
              Browse all <ArrowRight size={14} />
            </Link>
          </div>
          <div className="grid-categories">
            {categories.map((cat, idx) => {
              const Icon = CATEGORY_ICONS[idx % CATEGORY_ICONS.length];
              return (
                <Link key={cat.category_id} to={`/products?category=${cat.category_id}`} className="category-tile">
                  <span className="category-icon"><Icon size={20} /></span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14.5 }}>{cat.name}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--color-muted)' }}>
                      {cat.product_count} products
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Personalized Hybrid Recommendations */}
        <section className="section-block" id="personalized">
          <div className="section-header">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h2 className="section-title">Personalized For You</h2>
                {personalized.mode && (
                  <span className="badge badge-primary">
                    <Sparkles size={12} />
                    {personalized.mode === 'FULL_HYBRID'
                      ? 'Hybrid (40% Content · 35% Collab · 25% Trend)'
                      : personalized.mode === 'CONTENT_TREND_ADAPTIVE'
                        ? 'Adaptive Content + Trend'
                        : 'Cold-Start Trend Picks'}
                  </span>
                )}
              </div>
              <p className="section-subtitle">
                {isAuthenticated
                  ? 'Ranked in real time from your browsing, cart activity, and similar buyer profiles'
                  : 'Sign in to unlock TF-IDF & collaborative filtering recommendations tailored to your history'}
              </p>
            </div>
            <Link to="/products" className="btn btn-outline btn-sm">Shop All</Link>
          </div>

          {loading ? (
            <ProductGridSkeleton count={4} />
          ) : (
            <div className="grid-products">
              {personalized.results.map((rec) => (
                <ProductCard
                  key={rec.product.prod_id}
                  product={rec.product}
                  badgeLabel={rec.algorithm}
                  reason={rec.reason}
                  score={rec.score}
                />
              ))}
            </div>
          )}
        </section>

        {/* Trending Products */}
        <section className="section-block">
          <div className="section-header">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <TrendingUp size={22} color="var(--color-primary)" />
                <h2 className="section-title">Trending Now</h2>
              </div>
              <p className="section-subtitle">Driven by recent 30-day order velocity and shopper engagement</p>
            </div>
            <Link to="/products?sort=popularity" className="btn btn-ghost btn-sm">
              See more <ArrowRight size={14} />
            </Link>
          </div>
          {loading ? (
            <ProductGridSkeleton count={4} />
          ) : (
            <div className="grid-products">
              {trending.map((rec) => (
                <ProductCard
                  key={rec.product.prod_id}
                  product={rec.product}
                  badgeLabel="Trending"
                />
              ))}
            </div>
          )}
        </section>

        {/* Promotional Section */}
        <section className="section-block">
          <div className="promo-banner">
            <div style={{ maxWidth: 600 }}>
              <span className="badge" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', marginBottom: 12 }}>
                <Flame size={13} /> Smart Discovery Architecture
              </span>
              <h2 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 10 }}>
                Upgrade your workspace with intelligent gear pairings.
              </h2>
              <p style={{ color: '#D1D5DB', fontSize: 15 }}>
                Every product view and order refines our cosine-similarity vectors so you uncover
                compatible monitors, acoustics, and travel carry without endless scrolling.
              </p>
            </div>
            <Link to={workspaceUrl} className="btn btn-primary btn-lg" style={{ background: '#FFFFFF', color: '#111827' }}>
              Shop Workspace Gear
              <ArrowRight size={17} />
            </Link>
          </div>
        </section>

        {/* Best-Selling Products */}
        <section className="section-block">
          <div className="section-header">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Award size={22} color="var(--color-warning)" />
                <h2 className="section-title">Best-Selling Products</h2>
              </div>
              <p className="section-subtitle">Most purchased items across verified completed orders</p>
            </div>
            <Link to="/products?sort=popularity" className="btn btn-ghost btn-sm">
              View top sellers <ArrowRight size={14} />
            </Link>
          </div>
          {loading ? (
            <ProductGridSkeleton count={4} />
          ) : (
            <div className="grid-products">
              {bestSellers.map((prod) => (
                <ProductCard key={prod.prod_id} product={prod} badgeLabel="Best Seller" />
              ))}
            </div>
          )}
        </section>

        {/* Recently Viewed Products */}
        {recentlyViewed.length > 0 && (
          <section className="section-block">
            <div className="section-header">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Clock size={20} color="var(--color-muted)" />
                  <h2 className="section-title">Recently Viewed</h2>
                </div>
                <p className="section-subtitle">Pick up right where you left off</p>
              </div>
            </div>
            <div className="grid-products">
              {recentlyViewed.slice(0, 4).map((prod) => (
                <ProductCard key={prod.prod_id} product={prod} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
