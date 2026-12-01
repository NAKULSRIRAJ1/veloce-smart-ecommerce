import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, Filter, MessageSquareText, TrendingUp } from 'lucide-react';
import { aiAPI, analyticsAPI, extractErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { ErrorState } from '../../components/StateViews';
import { formatCurrency } from '../../utils/format';

export default function AdminAnalyticsPage() {
  const { showToast } = useToast();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [overview, setOverview] = useState(null);
  const [topData, setTopData] = useState({ top_products: [], trending_categories: [] });
  const [custTrends, setCustTrends] = useState({ frequent_customers: [], repeat_customers: 0, total_customers: 0 });
  const [aiInsights, setAiInsights] = useState({ forecast: null, sentiment: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReports = async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;

      const [ovRes, topRes, custRes, fcRes, sentRes] = await Promise.all([
        analyticsAPI.getOverview(params),
        analyticsAPI.getTopProducts(params),
        analyticsAPI.getCustomerTrends(params),
        aiAPI.getDemandForecasting(false).catch(() => ({ data: null })),
        aiAPI.getSentimentAnalytics().catch(() => ({ data: null })),
      ]);
      setOverview(ovRes.data);
      setTopData(topRes.data);
      setCustTrends(custRes.data);
      setAiInsights({ forecast: fcRes.data?.summary || null, sentiment: sentRes.data?.summary || null });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to generate analytics report.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  const handleExportCSV = async () => {
    try {
      const res = await analyticsAPI.exportCSV();
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'smart-ecommerce-sales-report.csv');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showToast('Sales report CSV exported.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'CSV export failed.'), 'error');
    }
  };

  if (error) return <ErrorState message={error} onRetry={loadReports} />;

  return (
    <div className="page-enter">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 800 }}>Analytics & Sales Reports</h1>
          <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>
            {overview?.revenue_rule || 'Revenue excludes cancelled orders and refunded transactions.'}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={handleExportCSV}>
          <Download size={16} /> Export CSV Report
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadReports();
        }}
        className="card card-pad"
        style={{ marginBottom: 20, display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'end' }}
      >
        <div className="form-group">
          <label className="form-label">Start Date</label>
          <input type="date" className="form-control" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">End Date</label>
          <input type="date" className="form-control" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary">
          <Filter size={15} /> Apply Date Filter
        </button>
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => {
            setStartDate('');
            setEndDate('');
            setTimeout(loadReports, 0);
          }}
        >
          Reset
        </button>
      </form>

      {!loading && overview && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div>
                <div style={{ fontSize: 13, color: 'var(--color-muted)' }}>Recognized Revenue</div>
                <div style={{ fontSize: 26, fontWeight: 800 }}>{formatCurrency(overview.total_revenue)}</div>
              </div>
            </div>
            <div className="kpi-card">
              <div>
                <div style={{ fontSize: 13, color: 'var(--color-muted)' }}>Average Order Value</div>
                <div style={{ fontSize: 26, fontWeight: 800 }}>{formatCurrency(overview.avg_order_value)}</div>
              </div>
            </div>
            <div className="kpi-card">
              <div>
                <div style={{ fontSize: 13, color: 'var(--color-muted)' }}>Repeat Buyers</div>
                <div style={{ fontSize: 26, fontWeight: 800 }}>
                  {custTrends.repeat_customers} / {custTrends.total_customers}
                </div>
              </div>
            </div>
          </div>

          <div className="charts-grid-2">
            <div className="card card-pad">
              <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Revenue by Category</h2>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={topData.trending_categories}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8EAF0" />
                  <XAxis dataKey="category" fontSize={11.5} tickFormatter={(v) => v.split(' ')[0]} />
                  <YAxis fontSize={12} />
                  <Tooltip formatter={(val) => formatCurrency(val)} />
                  <Bar dataKey="revenue" name="Revenue" fill="#5146E5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="card card-pad">
              <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Top-Selling Products Revenue</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {topData.top_products.slice(0, 6).map((p) => (
                  <div
                    key={p.prod_id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '8px 12px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--color-surface-alt)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600 }}>{p.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{p.units_sold} units sold</div>
                    </div>
                    <div style={{ fontWeight: 800 }}>{formatCurrency(p.revenue)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="card table-wrap">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border)', fontWeight: 700 }}>
              Frequent Customers Report
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>City</th>
                  <th>Orders Placed</th>
                  <th>Avg Order Value</th>
                  <th>Total Spent</th>
                </tr>
              </thead>
              <tbody>
                {custTrends.frequent_customers.map((c) => (
                  <tr key={c.cust_id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{c.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{c.email}</div>
                    </td>
                    <td>{c.city || '—'}</td>
                    <td><span className="badge badge-primary">{c.order_count} orders</span></td>
                    <td>{formatCurrency(c.avg_order_value)}</td>
                    <td style={{ fontWeight: 800 }}>{formatCurrency(c.total_spent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="charts-grid-2" style={{ marginTop: 22 }}>
            <div className="card card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 16 }}>
                  <TrendingUp size={18} color="var(--color-primary)" />
                  AI Demand Forecasting Summary
                </div>
                <p style={{ fontSize: 13.5, color: 'var(--color-muted)', marginTop: 6 }}>
                  {aiInsights.forecast
                    ? `30-Day Predicted Demand: ${aiInsights.forecast.total_predicted_30d_units} units · ${aiInsights.forecast.critical_shortage_count} critical stockout risks`
                    : 'View 7-day & 30-day ML demand forecasts and stockout risk alerts.'}
                </p>
              </div>
              <Link to="../forecasting" className="btn btn-outline btn-sm">Open Forecasting</Link>
            </div>

            <div className="card card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 16 }}>
                  <MessageSquareText size={18} color="var(--color-success)" />
                  AI Review Sentiment Summary
                </div>
                <p style={{ fontSize: 13.5, color: 'var(--color-muted)', marginTop: 6 }}>
                  {aiInsights.sentiment
                    ? `${aiInsights.sentiment.satisfaction_rate}% Positive Satisfaction across ${aiInsights.sentiment.total_reviews} NLP-classified reviews`
                    : 'Inspect positive/negative review breakdown and complaint summaries.'}
                </p>
              </div>
              <Link to="../sentiment" className="btn btn-outline btn-sm">Open Sentiment</Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
