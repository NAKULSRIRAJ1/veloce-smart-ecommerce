import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  BadgePercent,
  CheckCircle2,
  Cpu,
  Dna,
  Layers,
  MessageSquare,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Tag,
  TrendingUp,
  Wrench,
  XCircle,
} from 'lucide-react';
import { aiAPI, extractErrorMessage } from '../../services/api';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { FALLBACK_PRODUCT_IMAGE, formatCurrency } from '../../utils/format';
import TextToSpeechButton from '../voice/TextToSpeechButton';
import './AIInsightsPanel.css';

export default function AIInsightsPanel({ onAskAboutProduct }) {
  const { items: cartItems, addItem } = useCart();
  const { showToast } = useToast();

  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [budgetInput, setBudgetInput] = useState('');
  const [optimizing, setOptimizing] = useState(false);

  const [altFilter, setAltFilter] = useState('ALL');
  const [compatAnchorId, setCompatAnchorId] = useState('');
  const [compatTargetId, setCompatTargetId] = useState('');
  const [compatLoading, setCompatLoading] = useState(false);
  const [compatResult, setCompatResult] = useState(null);

  const cartIdsSignature = cartItems.map((i) => i.prod_id).join(',');

  const fetchInsights = useCallback(
    async ({ customBudget = null, isBudgetSubmit = false } = {}) => {
      if (isBudgetSubmit) setOptimizing(true);
      else setLoading(true);
      setError('');

      try {
        const cartIds = cartItems.map((i) => i.prod_id);
        const { data } = await aiAPI.getCustomerInsights({
          cartIds,
          budget: customBudget,
        });
        setInsights(data);
        if (!budgetInput && data?.budget_optimizer?.target_budget) {
          setBudgetInput(String(data.budget_optimizer.target_budget));
        }

        const anchors = data?.compatibility_options?.anchor_products || [];
        const targets = data?.compatibility_options?.target_products || [];
        if (anchors.length > 0 && !compatAnchorId) {
          setCompatAnchorId(String(anchors[0].prod_id));
        }
        if (targets.length > 0 && !compatTargetId) {
          const firstOther = targets.find((t) => String(t.prod_id) !== String(anchors[0]?.prod_id)) || targets[0];
          setCompatTargetId(String(firstOther.prod_id));
        }
      } catch (err) {
        setError(extractErrorMessage(err, 'Unable to load personalized AI insights right now.'));
      } finally {
        setLoading(false);
        setOptimizing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cartIdsSignature]
  );

  useEffect(() => {
    fetchInsights();
  }, [fetchInsights]);

  const handleAddSingle = (product) => {
    const res = addItem(product, 1);
    showToast(res.message, res.ok ? 'success' : 'error');
  };

  const handleAddBundle = (bundle) => {
    let addedCount = 0;
    let lastError = '';
    for (const item of bundle.items) {
      const res = addItem(item, 1);
      if (res.ok) addedCount += 1;
      else lastError = res.message;
    }
    if (addedCount > 0) {
      showToast(`Added ${addedCount} item(s) from "${bundle.title}" to cart.`, 'success');
    } else if (lastError) {
      showToast(lastError, 'error');
    }
  };

  const handleBudgetOptimize = (e) => {
    e.preventDefault();
    const numeric = Number(budgetInput);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      showToast('Enter a valid positive budget amount.', 'error');
      return;
    }
    fetchInsights({ customBudget: numeric, isBudgetSubmit: true });
  };

  const handleCheckCompatibility = async (e) => {
    e.preventDefault();
    if (!compatAnchorId || !compatTargetId) return;
    setCompatLoading(true);
    try {
      const { data } = await aiAPI.checkCompatibility(compatAnchorId, compatTargetId);
      setCompatResult(data);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to check product compatibility.'), 'error');
    } finally {
      setCompatLoading(false);
    }
  };

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (loading) {
    return (
      <div className="ai-insights-root" style={{ marginTop: 12 }}>
        <div className="card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700 }}>
            <Sparkles size={18} className="spin" /> Analyzing your purchases, cart, browsing signals, and live catalog...
          </div>
          <div className="ai-dna-grid" style={{ marginTop: 18 }}>
            <div className="skeleton" style={{ height: 150, borderRadius: 12 }} />
            <div className="skeleton" style={{ height: 150, borderRadius: 12 }} />
            <div className="skeleton" style={{ height: 150, borderRadius: 12 }} />
          </div>
        </div>
      </div>
    );
  }

  if (error || !insights) {
    return (
      <div className="card" style={{ padding: 28, marginTop: 12, textAlign: 'center' }}>
        <AlertTriangle size={28} style={{ color: '#f59e0b', marginBottom: 8 }} />
        <h3 style={{ fontSize: 18, fontWeight: 700 }}>Could not load AI Insights</h3>
        <p style={{ color: 'var(--color-muted)', margin: '6px 0 16px' }}>{error}</p>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => fetchInsights()}>
          <RefreshCw size={14} /> Retry
        </button>
      </div>
    );
  }

  const {
    is_cold_start: isColdStart,
    cold_start_strategy: coldStartStrategy,
    shopping_dna: dna,
    purchased_product_insights: purchasedList,
    complementary_accessories: accessories,
    similar_products: similarList,
    budget_alternatives: budgetAlts,
    smart_upgrade_advisor: upgrades,
    smart_bundles: bundles,
    budget_optimizer: budgetOpt,
    purchase_value_insights: valueInsights,
    smart_restock_reminders: restockInfo,
    personalized_deals: deals,
    next_best_purchase: nextBest,
    compatibility_options: compatOptions,
    ask_prompts: askPrompts,
  } = insights;

  const combinedAlternatives = [
    ...(altFilter === 'ALL' || altFilter === 'UPGRADES'
      ? upgrades.map((u) => ({ ...u, altTag: 'Upgrade Option', badgeClass: 'badge-primary', desc: u.difference_summary }))
      : []),
    ...(altFilter === 'ALL' || altFilter === 'BUDGET'
      ? budgetAlts.map((b) => ({ ...b, altTag: `Save ${formatCurrency(b.savings_vs_anchor)}`, badgeClass: 'badge-success', desc: b.reason }))
      : []),
    ...(altFilter === 'ALL' || altFilter === 'SIMILAR'
      ? similarList.map((s) => ({ ...s, altTag: 'Similar Match', badgeClass: 'badge-outline', desc: s.reason }))
      : []),
  ];

  return (
    <div className="ai-insights-root" style={{ marginTop: 12 }}>
      {/* Overview Header Banner */}
      <div className="ai-insights-banner">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className={`badge ${isColdStart ? 'badge-warning' : 'badge-success'}`}>
              {isColdStart ? 'Cold-Start Strategy Active' : 'Personalized Purchase Intelligence'}
            </span>
            <span className="badge badge-primary">
              <Dna size={12} /> {dna.persona_label}
            </span>
          </div>
          <h2 style={{ fontSize: 21, fontWeight: 800, marginTop: 8 }}>Personal AI Shopping Advisor</h2>
          <p style={{ fontSize: 13.5, color: 'var(--color-muted)', marginTop: 4, maxWidth: 740 }}>
            {coldStartStrategy}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <TextToSpeechButton
            pageMode="insights"
            label="Listen to My Recommendations"
            variant="primary"
            size="sm"
          />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => fetchInsights()}>
            <RefreshCw size={14} /> Refresh Insights
          </button>
        </div>
      </div>

      {/* Quick Section Jumps */}
      <div className="ai-insights-nav">
        <button type="button" className="ai-nav-pill" onClick={() => scrollToSection('sec-dna')}>Shopping DNA & Value</button>
        <button type="button" className="ai-nav-pill" onClick={() => scrollToSection('sec-purchased')}>
          Purchased Gear ({purchasedList.length})
        </button>
        <button type="button" className="ai-nav-pill" onClick={() => scrollToSection('sec-accessories')}>
          Accessories & Compatibility ({accessories.length})
        </button>
        <button type="button" className="ai-nav-pill" onClick={() => scrollToSection('sec-alternatives')}>
          Similar & Upgrades
        </button>
        <button type="button" className="ai-nav-pill" onClick={() => scrollToSection('sec-bundles')}>
          Smart Bundles ({bundles.length})
        </button>
        <button type="button" className="ai-nav-pill" onClick={() => scrollToSection('sec-budget')}>
          Budget Optimizer & Deals
        </button>
      </div>

      {/* 1. Shopping DNA + 6. Purchase Value + 7. Restock Reminder */}
      <section id="sec-dna" className="ai-dna-grid">
        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15 }}>
            <Dna size={17} style={{ color: 'var(--color-primary)' }} /> My Shopping DNA
          </div>
          <div className="ai-kpi-row">
            <div className="ai-kpi-tile">
              <div className="ai-kpi-label">Orders</div>
              <div className="ai-kpi-val">{dna.total_orders}</div>
            </div>
            <div className="ai-kpi-tile">
              <div className="ai-kpi-label">Avg Order</div>
              <div className="ai-kpi-val">{formatCurrency(dna.average_order_value)}</div>
            </div>
            <div className="ai-kpi-tile">
              <div className="ai-kpi-label">Total Spent</div>
              <div className="ai-kpi-val">{formatCurrency(dna.total_spent)}</div>
            </div>
            <div className="ai-kpi-tile">
              <div className="ai-kpi-label">Price Sweet Spot</div>
              <div className="ai-kpi-val">
                {dna.price_range.avg > 0 ? formatCurrency(dna.price_range.avg) : 'N/A'}
              </div>
            </div>
          </div>
          <div className="ai-tag-list">
            {dna.top_categories.length > 0 ? (
              dna.top_categories.map((c) => (
                <span key={c.name} className="badge badge-primary">
                  {c.name}
                </span>
              ))
            ) : (
              <span style={{ fontSize: 12.5, color: 'var(--color-muted)' }}>Browse or order items to map category DNA.</span>
            )}
          </div>
          <p style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 10 }}>
            Signals: {dna.interaction_profile.views} views • {dna.interaction_profile.add_to_cart} cart adds •{' '}
            {dna.interaction_profile.purchases} logged purchases
          </p>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15 }}>
            <Award size={17} style={{ color: '#10b981' }} /> Purchase Value Insights
          </div>
          <p style={{ fontSize: 13.5, color: 'var(--color-muted)', marginTop: 10, lineHeight: 1.5 }}>
            {valueInsights.summary}
          </p>
          {valueInsights.has_purchases && (
            <div className="ai-kpi-row">
              <div className="ai-kpi-tile">
                <div className="ai-kpi-label">Avg Gear Rating</div>
                <div className="ai-kpi-val">{valueInsights.avg_owned_rating} / 5</div>
              </div>
              <div className="ai-kpi-tile">
                <div className="ai-kpi-label">Warranty Covered</div>
                <div className="ai-kpi-val">{valueInsights.warranty_covered_count} item(s)</div>
              </div>
            </div>
          )}
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15 }}>
            <PackageCheck size={17} style={{ color: '#f59e0b' }} /> Smart Restock Reminder
          </div>
          <p style={{ fontSize: 13, color: 'var(--color-muted)', marginTop: 10, lineHeight: 1.5 }}>
            {restockInfo.message}
          </p>
          {restockInfo.reminders.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
              {restockInfo.reminders.map((rem) => (
                <div key={rem.prod_id} className="ai-insight-box tip" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{rem.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{rem.reason}</div>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => handleAddSingle(rem)}>
                    Reorder
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Quick Ask Prompts Bar */}
      <div className="card" style={{ padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14, marginBottom: 10 }}>
          <MessageSquare size={15} style={{ color: 'var(--color-primary)' }} /> Ask About My Purchase in AI Chat
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {askPrompts.map((q) => (
            <button
              key={q}
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onAskAboutProduct(q)}
            >
              {q} <ArrowUpRight size={13} />
            </button>
          ))}
        </div>
      </div>

      {/* 2. Purchased Product Insights */}
      <section id="sec-purchased">
        <div className="ai-section-head">
          <div className="ai-section-title">
            <Cpu size={20} style={{ color: 'var(--color-primary)' }} /> Product Purchase Insights
          </div>
          <span className="badge badge-outline">{purchasedList.length} Purchased Product(s)</span>
        </div>

        {purchasedList.length === 0 ? (
          <div className="card" style={{ padding: 24 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700 }}>No Purchase History Yet</h3>
            <p style={{ color: 'var(--color-muted)', fontSize: 13.5, marginTop: 6 }}>
              You haven&apos;t completed an order yet. Once you buy a product, this advisor will unpack its full technical specifications,
              practical use cases, things to know before use, care tips, warranty coverage, and tailored companion accessories. Meanwhile,
              explore personalized recommendations and smart bundles below!
            </p>
            <Link to="/products" className="btn btn-primary btn-sm" style={{ marginTop: 12 }}>
              <ShoppingBag size={14} /> Browse Catalog
            </Link>
          </div>
        ) : (
          <div className="ai-purchased-list">
            {purchasedList.map((item) => (
              <div key={item.prod_id} className="card ai-purchased-card">
                <img
                  src={item.image_url || FALLBACK_PRODUCT_IMAGE}
                  alt={item.name}
                  className="ai-purchased-img"
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                  }}
                />
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                        <span className="badge badge-primary">{item.category_name}</span>
                        {item.brand && <span className="badge badge-outline">{item.brand}</span>}
                        <span className="badge badge-success">
                          Purchased x{item.total_quantity} (Order #{item.latest_order_id})
                        </span>
                      </div>
                      <Link to={`/products/${item.prod_id}`} style={{ fontSize: 19, fontWeight: 800, color: 'var(--color-text)' }}>
                        {item.name}
                      </Link>
                      <div style={{ fontSize: 13, color: 'var(--color-muted)', marginTop: 2 }}>
                        SKU: {item.sku} • Paid {formatCurrency(item.paid_unit_price)} • Catalog Rating: {item.rating.toFixed(1)}/5
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        onAskAboutProduct(
                          `Explain specifications, warranty, things to know, and compatible accessories for my ${item.name}`
                        )
                      }
                    >
                      <MessageSquare size={14} /> Ask AI About This Purchase
                    </button>
                  </div>

                  {item.availability_note && (
                    <div className="badge badge-warning" style={{ marginTop: 8 }}>
                      {item.availability_note}
                    </div>
                  )}

                  {/* DB Specifications Grid */}
                  {Object.keys(item.specifications || {}).length > 0 && (
                    <div className="ai-spec-grid">
                      {Object.entries(item.specifications).map(([specKey, specVal]) => (
                        <div key={specKey} className="ai-spec-item">
                          <div className="ai-spec-key">{specKey}</div>
                          <div style={{ fontWeight: 600, marginTop: 2 }}>{specVal}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="ai-purchased-cols">
                    <div className="ai-insight-box">
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>Useful For & Key Advantages</div>
                      <p>{item.useful_for}</p>
                      <ul style={{ margin: '6px 0 0 16px', padding: 0 }}>
                        {(item.advantages || []).slice(0, 3).map((adv) => (
                          <li key={adv} style={{ marginTop: 3 }}>
                            {adv}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="ai-insight-box warning">
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>Before Using & Warranty Info</div>
                      <p>{item.things_to_know}</p>
                      {item.warranty_info && (
                        <p style={{ marginTop: 6, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <ShieldCheck size={14} /> {item.warranty_info}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="ai-insight-box tip" style={{ marginTop: 12 }}>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>Personalized Tips & Purchase Value</div>
                    {(item.personalized_tips || []).map((tip) => (
                      <p key={tip} style={{ marginBottom: 4 }}>
                        • {tip}
                      </p>
                    ))}
                    <p style={{ fontWeight: 600, marginTop: 4 }}>{item.purchase_value_note}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Complementary Accessories + Compatibility Checker */}
      <section id="sec-accessories">
        <div className="ai-section-head">
          <div className="ai-section-title">
            <Wrench size={20} style={{ color: 'var(--color-primary)' }} /> Complementary Accessories & Add-ons
          </div>
          <span className="badge badge-outline">In-Stock Only</span>
        </div>

        {accessories.length === 0 ? (
          <div className="card" style={{ padding: 20, color: 'var(--color-muted)' }}>
            All directly matched accessories are already in your cart/orders or currently out of stock.
          </div>
        ) : (
          <div className="ai-cards-grid">
            {accessories.map((acc) => (
              <div key={acc.prod_id} className="card ai-rec-card">
                <div>
                  <img
                    src={acc.image_url || FALLBACK_PRODUCT_IMAGE}
                    alt={acc.name}
                    className="ai-rec-thumb"
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                    }}
                  />
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                    <span className="badge badge-primary" style={{ fontSize: 11 }}>
                      Fits {acc.compatible_with}
                    </span>
                    {acc.discount_percent > 0 && (
                      <span className="badge badge-success" style={{ fontSize: 11 }}>
                        -{acc.discount_percent}%
                      </span>
                    )}
                  </div>
                  <Link to={`/products/${acc.prod_id}`} style={{ display: 'block', fontWeight: 700, fontSize: 15, marginTop: 6 }}>
                    {acc.name}
                  </Link>
                  <p style={{ fontSize: 12.5, color: 'var(--color-muted)', marginTop: 4 }}>{acc.compatibility_reason}</p>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
                    <span style={{ fontWeight: 800, fontSize: 16 }}>{formatCurrency(acc.price)}</span>
                    <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{acc.stock} in stock</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => handleAddSingle(acc)}>
                      <ShoppingCart size={13} /> Add
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => onAskAboutProduct(`Is ${acc.name} compatible with ${acc.compatible_with}?`)}
                    >
                      Ask AI
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Interactive Compatibility Checker */}
        <div className="card" style={{ padding: 20, marginTop: 18 }}>
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>Compatibility Checker</div>
          <p style={{ fontSize: 13, color: 'var(--color-muted)', marginBottom: 14 }}>
            Verify ports, charging wattage, optical mount rules, and physical fit against live catalog specifications.
          </p>
          <form className="ai-compat-form" onSubmit={handleCheckCompatibility}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Your Owned / Base Item</label>
              <select className="input" value={compatAnchorId} onChange={(e) => setCompatAnchorId(e.target.value)}>
                {(compatOptions.anchor_products || []).map((a) => (
                  <option key={a.prod_id} value={a.prod_id}>
                    {a.name} ({formatCurrency(a.price)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Target Accessory / Product</label>
              <select className="input" value={compatTargetId} onChange={(e) => setCompatTargetId(e.target.value)}>
                {(compatOptions.target_products || []).map((t) => (
                  <option key={t.prod_id} value={t.prod_id}>
                    {t.name} ({formatCurrency(t.price)})
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn btn-primary" disabled={compatLoading || !compatAnchorId || !compatTargetId}>
              {compatLoading ? 'Checking...' : 'Check Compatibility'}
            </button>
          </form>

          {compatResult && (
            <div className={`ai-compat-result ${compatResult.compatible ? 'compatible' : 'incompatible'}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                {compatResult.compatible ? (
                  <CheckCircle2 size={18} style={{ color: '#10b981' }} />
                ) : (
                  <XCircle size={18} style={{ color: '#ef4444' }} />
                )}
                <span>{compatResult.summary}</span>
              </div>
              {compatResult.notes?.map((note) => (
                <p key={note} style={{ fontSize: 13, color: 'var(--color-muted)', marginTop: 6 }}>
                  • {note}
                </p>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4. Similar Products, Budget Alternatives & Smart Upgrade Advisor */}
      <section id="sec-alternatives">
        <div className="ai-section-head">
          <div className="ai-section-title">
            <TrendingUp size={20} style={{ color: 'var(--color-primary)' }} /> Similar Gear, Budget Alternatives & Upgrade Advisor
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              { id: 'ALL', label: 'All' },
              { id: 'UPGRADES', label: `Upgrades (${upgrades.length})` },
              { id: 'BUDGET', label: `Budget Picks (${budgetAlts.length})` },
              { id: 'SIMILAR', label: `Similar (${similarList.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`ai-nav-pill ${altFilter === tab.id ? 'active' : ''}`}
                onClick={() => setAltFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="ai-cards-grid">
          {combinedAlternatives.slice(0, 8).map((item) => (
            <div key={`${item.altTag}-${item.prod_id}`} className="card ai-rec-card">
              <div>
                <img
                  src={item.image_url || FALLBACK_PRODUCT_IMAGE}
                  alt={item.name}
                  className="ai-rec-thumb"
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, gap: 6 }}>
                  <span className={`badge ${item.badgeClass}`} style={{ fontSize: 11 }}>
                    {item.altTag}
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{item.rating.toFixed(1)}★</span>
                </div>
                <Link to={`/products/${item.prod_id}`} style={{ display: 'block', fontWeight: 700, fontSize: 15, marginTop: 6 }}>
                  {item.name}
                </Link>
                <p style={{ fontSize: 12.5, color: 'var(--color-muted)', marginTop: 4 }}>{item.desc}</p>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontWeight: 800, fontSize: 16 }}>{formatCurrency(item.price)}</span>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => handleAddSingle(item)}>
                  <ShoppingCart size={13} /> Add
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. Smart Bundle Creator */}
      <section id="sec-bundles">
        <div className="ai-section-head">
          <div className="ai-section-title">
            <Layers size={20} style={{ color: 'var(--color-primary)' }} /> Smart Bundle Creator
          </div>
          <span className="badge badge-outline">Live In-Stock Combinations</span>
        </div>

        <div className="ai-bundle-grid">
          {bundles.map((bundle) => (
            <div key={bundle.bundle_id} className="card ai-bundle-card">
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800 }}>{bundle.title}</h3>
                <p style={{ fontSize: 12.5, color: 'var(--color-muted)', marginTop: 4 }}>{bundle.reason}</p>

                <div style={{ marginTop: 10 }}>
                  {bundle.items.map((bItem) => (
                    <div key={bItem.prod_id} className="ai-bundle-item-row">
                      <img
                        src={bItem.image_url || FALLBACK_PRODUCT_IMAGE}
                        alt={bItem.name}
                        className="ai-bundle-mini-img"
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700 }}>{bItem.name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--color-muted)' }}>
                          {bItem.stock} in stock
                          {bItem.discount_percent > 0 ? ` • ${bItem.discount_percent}% off active` : ''}
                        </div>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>{formatCurrency(bItem.price)}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>Bundle Total</div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <span style={{ fontSize: 20, fontWeight: 800 }}>{formatCurrency(bundle.bundle_total)}</span>
                      {bundle.catalog_savings > 0 && (
                        <span className="badge badge-success" style={{ fontSize: 11 }}>
                          Saves {formatCurrency(bundle.catalog_savings)}
                        </span>
                      )}
                    </div>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => handleAddBundle(bundle)}>
                    <ShoppingCart size={14} /> Add Bundle to Cart
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Budget Optimizer + 7. Personalized Deals + 8. Next Best Purchase */}
      <section id="sec-budget" className="ai-dna-grid">
        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 16 }}>
            <Tag size={17} style={{ color: 'var(--color-primary)' }} /> Budget Optimizer
          </div>
          <form className="ai-budget-bar" onSubmit={handleBudgetOptimize} style={{ marginTop: 12 }}>
            <input
              type="number"
              min="10"
              step="10"
              className="input"
              style={{ width: 130 }}
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              placeholder="Budget ($)"
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={optimizing}>
              {optimizing ? 'Optimizing...' : 'Optimize'}
            </button>
          </form>
          <p style={{ fontSize: 12.5, color: 'var(--color-muted)', marginTop: 8 }}>{budgetOpt.optimization_reason}</p>

          <div style={{ marginTop: 10 }}>
            {budgetOpt.items.map((optItem) => (
              <div key={optItem.prod_id} className="ai-bundle-item-row">
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{optItem.name}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--color-muted)' }}>{optItem.category_name}</div>
                </div>
                <div style={{ fontWeight: 700, fontSize: 13, marginRight: 8 }}>{formatCurrency(optItem.price)}</div>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => handleAddSingle(optItem)}>
                  +
                </button>
              </div>
            ))}
          </div>
          {budgetOpt.items.length > 0 && (
            <div style={{ marginTop: 10, fontSize: 13, fontWeight: 700 }}>
              Total: {formatCurrency(budgetOpt.total_cost)} • Leftover: {formatCurrency(budgetOpt.remaining_budget)}
            </div>
          )}
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 16 }}>
            <BadgePercent size={17} style={{ color: '#10b981' }} /> Personalized Deals
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--color-muted)', marginTop: 6 }}>
            Verified live database discounts matched to your gear and browsing focus.
          </p>
          <div style={{ marginTop: 10 }}>
            {deals.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>No active discounted items in the catalog right now.</p>
            ) : (
              deals.slice(0, 4).map((deal) => (
                <div key={deal.prod_id} className="ai-bundle-item-row">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Link to={`/products/${deal.prod_id}`} style={{ fontWeight: 700, fontSize: 13 }}>
                      {deal.name}
                    </Link>
                    <div style={{ fontSize: 11.5, color: 'var(--color-muted)' }}>{deal.deal_reason}</div>
                  </div>
                  <div style={{ textAlign: 'right', marginRight: 6 }}>
                    <div style={{ fontWeight: 800, fontSize: 13 }}>{formatCurrency(deal.price)}</div>
                    <div style={{ fontSize: 11, color: '#10b981', fontWeight: 700 }}>-{deal.discount_percent}%</div>
                  </div>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => handleAddSingle(deal)}>
                    +
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 16 }}>
            <Sparkles size={17} style={{ color: 'var(--color-primary)' }} /> Next Best Purchase
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--color-muted)', marginTop: 6 }}>
            Highest-utility next additions ranked from your ownership context and collaborative signals.
          </p>
          <div style={{ marginTop: 10 }}>
            {nextBest.slice(0, 4).map((nb) => (
              <div key={nb.prod_id} className="ai-bundle-item-row">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Link to={`/products/${nb.prod_id}`} style={{ fontWeight: 700, fontSize: 13 }}>
                    {nb.name}
                  </Link>
                  <div style={{ fontSize: 11.5, color: 'var(--color-muted)' }}>{nb.next_reason}</div>
                </div>
                <div style={{ fontWeight: 800, fontSize: 13, marginRight: 6 }}>{formatCurrency(nb.price)}</div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => handleAddSingle(nb)}>
                  Add
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
