import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Boxes, Info, PackagePlus, RefreshCw, TrendingUp, X } from 'lucide-react';
import { aiAPI, catalogAPI, extractErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/StateViews';
import { formatDateTime } from '../../utils/format';

const RISK_BADGE = {
  CRITICAL: 'badge-danger',
  LOW: 'badge-warning',
  WARNING: 'badge-warning',
  HEALTHY: 'badge-success',
};

const TREND_BADGE = {
  GROWING: 'badge-success',
  STABLE: 'badge-primary',
  DECLINING: 'badge-neutral',
};

export default function AdminForecastingPage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [riskFilter, setRiskFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [restockTarget, setRestockTarget] = useState(null);
  const [restockQty, setRestockQty] = useState('');
  const [restocking, setRestocking] = useState(false);

  const loadForecasts = async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const res = await aiAPI.getDemandForecasting(forceRefresh);
      setData(res.data);
      if (forceRefresh) {
        showToast('ML demand forecast model re-trained and saved to database.', 'success');
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load AI demand forecasting data.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadForecasts(false);
  }, []);

  const handleQuickRestock = async (e) => {
    e.preventDefault();
    if (!restockTarget) return;
    setRestocking(true);
    try {
      await catalogAPI.restockProduct(restockTarget.product, {
        quantity: Number(restockQty),
        note: `AI Forecast restock (${restockTarget.shortage_risk})`,
      });
      showToast(`Added +${restockQty} units to ${restockTarget.product_name}.`, 'success');
      setRestockTarget(null);
      loadForecasts(true);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Restock failed.'), 'error');
    } finally {
      setRestocking(false);
    }
  };

  if (error) return <ErrorState message={error} onRetry={() => loadForecasts(false)} />;
  if (loading || !data) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="kpi-grid">
          <div className="skeleton" style={{ height: 100 }} />
          <div className="skeleton" style={{ height: 100 }} />
          <div className="skeleton" style={{ height: 100 }} />
        </div>
        <div className="card"><TableSkeleton rows={6} /></div>
      </div>
    );
  }

  const { summary, timeline, forecasts } = data;
  const filteredForecasts = riskFilter
    ? forecasts.filter((f) => f.shortage_risk === riskFilter)
    : forecasts;

  return (
    <div className="page-enter">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 800 }}>AI Sales & Demand Forecasting</h1>
          <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>
            ML Ridge regression + velocity forecasting ({summary.model_name}) · Last run: {formatDateTime(summary.last_generated_at)}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={refreshing}
          onClick={() => loadForecasts(true)}
        >
          <RefreshCw size={15} />
          {refreshing ? 'Recalculating ML Model...' : 'Re-run ML Forecast'}
        </button>
      </div>

      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        <div className="kpi-card">
          <div>
            <div style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>Predicted Next 7 Days</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{summary.total_predicted_7d_units} units</div>
            <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>Across {summary.products_analyzed} active SKUs</div>
          </div>
          <div className="kpi-icon" style={{ background: '#EEF2FF', color: '#5146E5' }}>
            <TrendingUp size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>Predicted Next 30 Days</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{summary.total_predicted_30d_units} units</div>
            <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>Projected monthly demand</div>
          </div>
          <div className="kpi-icon" style={{ background: '#DBEAFE', color: '#2563EB' }}>
            <Boxes size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>Critical Stockout Risk</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--color-danger)' }}>
              {summary.critical_shortage_count}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>Stock below 7-day demand or 0</div>
          </div>
          <div className="kpi-icon" style={{ background: '#FEE2E2', color: '#DC2626' }}>
            <AlertTriangle size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>Low Stock Risk (30d)</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--color-warning)' }}>
              {summary.low_shortage_count ?? summary.warning_shortage_count ?? 0}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>Stock below 30-day demand</div>
          </div>
          <div className="kpi-icon" style={{ background: '#FEF3C7', color: '#D97706' }}>
            <AlertTriangle size={20} />
          </div>
        </div>
      </div>

      {/* Historical vs Predicted Demand Chart */}
      <div className="card card-pad" style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>
          Store-Wide Demand Trajectory (Historical Weekly Sales vs. 30-Day ML Forecast)
        </h2>
        {timeline.length === 0 ? (
          <EmptyState title="No historical orders yet" description="Demand trajectory charts appear once orders are recorded." />
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={timeline}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E8EAF0" />
              <XAxis dataKey="period" fontSize={11.5} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Legend />
              <Area
                type="monotone"
                dataKey="actual_units"
                name="Actual Units Sold"
                stroke="#5146E5"
                fill="#EEF2FF"
                strokeWidth={2.5}
                connectNulls={false}
              />
              <Area
                type="monotone"
                dataKey="predicted_units"
                name="ML Predicted Units"
                stroke="#16A34A"
                fill="#DCFCE7"
                strokeDasharray="5 5"
                strokeWidth={2.5}
                connectNulls={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Product Forecast Table */}
      <div className="card">
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <span style={{ fontWeight: 700 }}>Product-Level 7-Day & 30-Day Demand Predictions</span>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="form-control"
              style={{ width: 190 }}
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
            >
              <option value="">All Risk Levels</option>
              <option value="CRITICAL">Critical Shortage</option>
              <option value="LOW">Low Stock Risk</option>
              <option value="HEALTHY">Healthy</option>
            </select>
            <Link to="../inventory" className="btn btn-outline btn-sm">Open Inventory</Link>
          </div>
        </div>

        {filteredForecasts.length === 0 ? (
          <div style={{ padding: 24 }}>
            <EmptyState title="No products in this risk tier" description="Try switching the shortage risk filter." />
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product & Forecast Explanation</th>
                  <th>Stock</th>
                  <th>Hist 30d</th>
                  <th>Pred 7d</th>
                  <th>Pred 30d</th>
                  <th>Velocity/d</th>
                  <th>Trend</th>
                  <th>Stockout Est.</th>
                  <th>Risk</th>
                  <th>Restock</th>
                </tr>
              </thead>
              <tbody>
                {filteredForecasts.map((f) => (
                  <tr key={f.forecast_id}>
                    <td style={{ minWidth: 250, maxWidth: 340 }}>
                      <div style={{ fontWeight: 700 }}>
                        {f.product_name}{' '}
                        {f.insufficient_data && (
                          <span className="badge badge-neutral" style={{ fontSize: 10 }}>Low History</span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>
                        {f.product_sku} · {f.category_name} · {(f.confidence_score * 100).toFixed(0)}% conf.
                      </div>
                      {f.explanation && (
                        <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4, display: 'flex', gap: 5, alignItems: 'flex-start' }}>
                          <Info size={13} style={{ flexShrink: 0, marginTop: 2, color: 'var(--color-primary)' }} />
                          <span>{f.explanation}</span>
                        </div>
                      )}
                    </td>
                    <td style={{ fontWeight: 700 }}>{f.live_stock}</td>
                    <td>{f.historical_30d_units}</td>
                    <td style={{ fontWeight: 700, color: 'var(--color-primary)' }}>{f.predicted_7d_units}</td>
                    <td style={{ fontWeight: 700 }}>{f.predicted_30d_units}</td>
                    <td>{f.daily_velocity}</td>
                    <td>
                      <span className={`badge ${TREND_BADGE[f.trend_direction] || 'badge-neutral'}`}>
                        {f.trend_direction}
                      </span>
                    </td>
                    <td>
                      {f.projected_stockout_days !== null ? `${f.projected_stockout_days} days` : '—'}
                    </td>
                    <td>
                      <span className={`badge ${RISK_BADGE[f.shortage_risk] || 'badge-neutral'}`}>
                        {f.shortage_risk}
                      </span>
                    </td>
                    <td>
                      {f.recommended_restock_qty > 0 ? (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setRestockTarget(f);
                            setRestockQty(String(f.recommended_restock_qty));
                          }}
                        >
                          <PackagePlus size={13} /> +{f.recommended_restock_qty}
                        </button>
                      ) : (
                        <span style={{ color: 'var(--color-muted)', fontSize: 13 }}>Adequate</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {restockTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <div className="modal-header">
              <h3 style={{ fontSize: 18 }}>Apply AI Restock — {restockTarget.product_name}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRestockTarget(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleQuickRestock}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <p style={{ fontSize: 13.5, color: 'var(--color-text-secondary)' }}>
                  {restockTarget.explanation}
                </p>
                <div className="form-group">
                  <label className="form-label">Units to Add</label>
                  <input
                    type="number"
                    min="1"
                    className="form-control"
                    required
                    value={restockQty}
                    onChange={(e) => setRestockQty(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setRestockTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={restocking}>
                  {restocking ? 'Updating...' : 'Confirm Restock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
