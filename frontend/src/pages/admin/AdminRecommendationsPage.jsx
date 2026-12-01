import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Sparkles, TrendingUp } from 'lucide-react';
import { extractErrorMessage, recommendationsAPI } from '../../services/api';
import { ErrorState, TableSkeleton } from '../../components/StateViews';
import { formatCurrency, formatDateTime } from '../../utils/format';

export default function AdminRecommendationsPage() {
  const [historyData, setHistoryData] = useState({ logs: [], algorithm_summary: [], most_recommended: [] });
  const [trending, setTrending] = useState([]);
  const [algoFilter, setAlgoFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRecommendations = async () => {
    setLoading(true);
    setError('');
    try {
      const [histRes, trendRes] = await Promise.all([
        recommendationsAPI.getHistory({ algorithm: algoFilter || undefined }),
        recommendationsAPI.getTrending(6),
      ]);
      setHistoryData(histRes.data);
      setTrending(trendRes.data.results || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load recommendation analytics.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecommendations();
  }, [algoFilter]);

  if (error) return <ErrorState message={error} onRetry={loadRecommendations} />;

  return (
    <div className="page-enter">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 800 }}>Recommendation Engine Analytics</h1>
          <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>
            Hybrid engine logs across Content-Based (40%), Collaborative Filtering (35%), and Trend Analysis (25%)
          </p>
        </div>

        <select className="form-control" style={{ width: 220 }} value={algoFilter} onChange={(e) => setAlgoFilter(e.target.value)}>
          <option value="">All Algorithms</option>
          <option value="HYBRID">Hybrid Engine</option>
          <option value="CONTENT">Content-Based (TF-IDF)</option>
          <option value="COLLABORATIVE">Collaborative Filtering</option>
          <option value="TREND">Trend-Based</option>
        </select>
      </div>

      {/* Algorithm Summary Cards */}
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        {historyData.algorithm_summary.map((item) => (
          <div key={item.algorithm_type} className="kpi-card">
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--color-primary)' }}>{item.algorithm_type}</div>
              <div style={{ fontSize: 26, fontWeight: 800, margin: '6px 0 2px' }}>{item.count}</div>
              <div style={{ fontSize: 12.5, color: 'var(--color-muted)' }}>Avg Score: {(item.avg_score * 100).toFixed(1)}%</div>
            </div>
            <div className="kpi-icon" style={{ background: 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
              <Sparkles size={19} />
            </div>
          </div>
        ))}
      </div>

      <div className="charts-grid-2">
        <div className="card card-pad">
          <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Most Recommended Products</h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={historyData.most_recommended} layout="vertical" margin={{ left: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E8EAF0" />
              <XAxis type="number" fontSize={12} />
              <YAxis
                type="category"
                dataKey="name"
                width={150}
                fontSize={11.5}
                tickFormatter={(v) => (v.length > 20 ? `${v.slice(0, 18)}…` : v)}
              />
              <Tooltip />
              <Bar dataKey="rec_count" name="Recommendations Served" fill="#5146E5" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card card-pad">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <TrendingUp size={18} color="var(--color-primary)" />
            <h2 style={{ fontSize: 17, fontWeight: 700 }}>Live Trending Rank</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {trending.map((item, idx) => (
              <div
                key={item.product.prod_id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-surface-alt)',
                }}
              >
                <div>
                  <span style={{ fontWeight: 800, color: 'var(--color-primary)', marginRight: 8 }}>#{idx + 1}</span>
                  <span style={{ fontWeight: 600 }}>{item.product.name}</span>
                  <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{item.product.category_name}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700 }}>{formatCurrency(item.product.price)}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-primary)' }}>Score: {(item.score * 100).toFixed(0)}%</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card table-wrap">
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border)', fontWeight: 700 }}>
          Recommendation Logs
        </div>
        {loading ? (
          <TableSkeleton rows={6} />
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Log ID</th>
                <th>Customer</th>
                <th>Recommended Product</th>
                <th>Algorithm</th>
                <th>Score</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {historyData.logs.map((log) => (
                <tr key={log.rec_id}>
                  <td>
                    #{log.rec_id}{' '}
                    {log.is_sample && <span className="badge badge-neutral" style={{ fontSize: 10 }}>Sample</span>}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{log.customer_name || 'Guest'}</div>
                    <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{log.customer_email}</div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{log.product_name}</div>
                    <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{log.category_name}</div>
                  </td>
                  <td><span className="badge badge-primary">{log.algorithm_type}</span></td>
                  <td style={{ fontWeight: 700 }}>{(log.score * 100).toFixed(1)}%</td>
                  <td>{formatDateTime(log.rec_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
