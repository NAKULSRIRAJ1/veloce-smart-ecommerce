import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Boxes,
  Clock,
  CreditCard,
  DollarSign,
  MessageSquareText,
  Package,
  ShoppingCart,
  Users,
} from 'lucide-react';
import { analyticsAPI, extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { EmptyState, ErrorState } from '../../components/StateViews';
import { formatCurrency, formatDateTime } from '../../utils/format';

const PIE_COLORS = ['#16A34A', '#F59E0B', '#DC2626', '#5146E5'];

const ACTIVITY_META = {
  ORDER: { label: 'Order', badge: 'badge-primary', Icon: ShoppingCart },
  PAYMENT: { label: 'Payment', badge: 'badge-success', Icon: CreditCard },
  INVENTORY: { label: 'Inventory', badge: 'badge-warning', Icon: Boxes },
  REVIEW: { label: 'Review', badge: 'badge-neutral', Icon: MessageSquareText },
};

export default function AdminOverviewPage() {
  const { isAdmin } = useAuth();
  const [overview, setOverview] = useState(null);
  const [revenueSeries, setRevenueSeries] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [customerTrends, setCustomerTrends] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const [ovRes, revRes, topRes, custRes, actRes] = await Promise.all([
        analyticsAPI.getOverview(),
        analyticsAPI.getRevenue(),
        analyticsAPI.getTopProducts({ limit: 6 }),
        analyticsAPI.getCustomerTrends(),
        analyticsAPI.getRecentActivity(10),
      ]);
      setOverview(ovRes.data);
      setRevenueSeries(revRes.data.monthly_series || []);
      setTopProducts(topRes.data.top_products || []);
      setCustomerTrends(custRes.data.purchase_trends || []);
      setRecentActivity(actRes.data.events || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load dashboard analytics.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (error) return <ErrorState message={error} onRetry={loadDashboard} />;
  if (loading || !overview) {
    return (
      <div className="kpi-grid">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ height: 108 }} />
        ))}
      </div>
    );
  }

  const kpis = [
    {
      label: 'Total Revenue',
      value: formatCurrency(overview.total_revenue),
      sub: 'Verified PAID non-cancelled',
      Icon: DollarSign,
      bg: '#EEF2FF',
      color: '#5146E5',
    },
    {
      label: 'Total Orders',
      value: overview.total_orders,
      sub: `${overview.completed_orders} completed · ${overview.cancelled_orders} cancelled`,
      Icon: ShoppingCart,
      bg: '#DCFCE7',
      color: '#16A34A',
    },
    {
      label: 'Total Customers',
      value: overview.total_customers,
      sub: `Avg order ${formatCurrency(overview.avg_order_value)}`,
      Icon: Users,
      bg: '#DBEAFE',
      color: '#2563EB',
    },
    {
      label: 'Total Products',
      value: overview.total_products,
      sub: 'Active catalog items',
      Icon: Package,
      bg: '#F3E8FF',
      color: '#7C3AED',
    },
    {
      label: 'Pending Orders',
      value: overview.pending_orders,
      sub: 'Awaiting fulfillment/payment',
      Icon: Clock,
      bg: '#FEF3C7',
      color: '#D97706',
    },
    {
      label: 'Low Stock Products',
      value: overview.low_stock_products + overview.out_of_stock_products,
      sub: `${overview.out_of_stock_products} out of stock`,
      Icon: AlertTriangle,
      bg: '#FEE2E2',
      color: '#DC2626',
    },
  ];

  return (
    <div className="page-enter">
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 26, fontWeight: 800 }}>
          {isAdmin ? 'Admin Business Overview' : 'Store Manager Dashboard'}
        </h1>
        <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>
          Live store metrics, sales charts, and operational activity queried directly from Django ORM & PostgreSQL
        </p>
      </div>

      <div className="kpi-grid">
        {kpis.map(({ label, value, sub, Icon, bg, color }) => (
          <div key={label} className="kpi-card">
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-muted)' }}>{label}</div>
              <div style={{ fontSize: 26, fontWeight: 800, fontFamily: 'var(--font-display)', margin: '6px 0 4px' }}>
                {value}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>{sub}</div>
            </div>
            <div className="kpi-icon" style={{ background: bg, color }}>
              <Icon size={20} />
            </div>
          </div>
        ))}
      </div>

      <div className="charts-grid-2">
        <div className="card card-pad">
          <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Monthly Revenue</h2>
          {revenueSeries.length === 0 ? (
            <EmptyState title="No revenue history yet" description="Completed paid orders will appear here." />
          ) : (
            <ResponsiveContainer width="100%" height={270}>
              <AreaChart data={revenueSeries}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#5146E5" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#5146E5" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8EAF0" />
                <XAxis dataKey="label" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip formatter={(val) => formatCurrency(val)} />
                <Area type="monotone" dataKey="revenue" stroke="#5146E5" strokeWidth={2.5} fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card card-pad">
          <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Order Trends</h2>
          {revenueSeries.length === 0 ? (
            <EmptyState title="No order trends yet" description="Order velocity will chart once orders are placed." />
          ) : (
            <ResponsiveContainer width="100%" height={270}>
              <LineChart data={revenueSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8EAF0" />
                <XAxis dataKey="label" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="orders" name="Total Orders" stroke="#5146E5" strokeWidth={2.5} />
                <Line type="monotone" dataKey="completed_orders" name="Completed" stroke="#16A34A" strokeWidth={2} />
                <Line type="monotone" dataKey="cancelled_orders" name="Cancelled" stroke="#DC2626" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="charts-grid-2">
        <div className="card card-pad">
          <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Top-Selling Products (Units)</h2>
          {topProducts.length === 0 ? (
            <EmptyState title="No product sales yet" description="Top-selling SKUs will appear after orders." />
          ) : (
            <ResponsiveContainer width="100%" height={270}>
              <BarChart data={topProducts} layout="vertical" margin={{ left: 20 }}>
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
                <Bar dataKey="units_sold" name="Units Sold" fill="#5146E5" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card card-pad">
          <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Payment Status Distribution</h2>
          {overview.payment_status_distribution.length === 0 ? (
            <EmptyState title="No payment records yet" description="Payment statuses will appear here." />
          ) : (
            <ResponsiveContainer width="100%" height={270}>
              <PieChart>
                <Pie
                  data={overview.payment_status_distribution}
                  dataKey="count"
                  nameKey="status"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={94}
                  paddingAngle={4}
                  label={({ status, count }) => `${status} (${count})`}
                >
                  {overview.payment_status_distribution.map((entry, idx) => (
                    <Cell key={entry.status} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="charts-grid-2">
        <div className="card card-pad">
          <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Customer Purchase Trends</h2>
          {customerTrends.length === 0 ? (
            <EmptyState title="No customer trend data yet" description="Buyer activity will populate here." />
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={customerTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8EAF0" />
                <XAxis dataKey="label" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Legend />
                <Bar dataKey="active_customers" name="Active Buyers" fill="#2563EB" radius={[6, 6, 0, 0]} />
                <Bar dataKey="orders" name="Orders Placed" fill="#5146E5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card card-pad">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Activity size={18} color="var(--color-primary)" />
            <h2 style={{ fontSize: 17, fontWeight: 700 }}>Recent Store Activity</h2>
          </div>

          {recentActivity.length === 0 ? (
            <EmptyState title="No recent activity" description="New orders, payments, stock adjustments, and reviews appear here." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 270, overflowY: 'auto' }}>
              {recentActivity.map((ev) => {
                const meta = ACTIVITY_META[ev.type] || ACTIVITY_META.ORDER;
                const Icon = meta.Icon;
                return (
                  <div
                    key={ev.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--color-surface-alt)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <span
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 8,
                          background: 'var(--color-primary-soft)',
                          color: 'var(--color-primary)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={15} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {ev.title}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{ev.detail}</div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <span className={`badge ${meta.badge}`} style={{ fontSize: 11 }}>{meta.label}</span>
                      <div style={{ fontSize: 11, color: 'var(--color-muted)', marginTop: 3 }}>
                        {formatDateTime(ev.timestamp)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
