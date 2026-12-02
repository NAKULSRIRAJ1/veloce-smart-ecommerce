import { useEffect, useState } from 'react';
import {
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
import { AlertCircle, MessageSquareText, Smile, Sparkles, Star, ThumbsDown, ThumbsUp } from 'lucide-react';
import { aiAPI, extractErrorMessage } from '../../services/api';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/StateViews';
import { formatDate } from '../../utils/format';

const SENTIMENT_COLORS = {
  POSITIVE: '#16A34A',
  NEUTRAL: '#F59E0B',
  NEGATIVE: '#DC2626',
};

const SENTIMENT_BADGE = {
  POSITIVE: 'badge-success',
  NEUTRAL: 'badge-warning',
  NEGATIVE: 'badge-danger',
};

export default function AdminSentimentPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sentimentFilter, setSentimentFilter] = useState('');

  // Live NLP analyzer playground
  const [sampleText, setSampleText] = useState('');
  const [previewResult, setPreviewResult] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);

  const loadAnalytics = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await aiAPI.getSentimentAnalytics();
      setData(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load review sentiment analytics.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  const handleAnalyzeSample = async (e) => {
    e.preventDefault();
    if (!sampleText.trim()) return;
    setAnalyzing(true);
    try {
      const res = await aiAPI.analyzeSentimentPreview(sampleText);
      setPreviewResult(res.data);
    } catch {
      setPreviewResult(null);
    } finally {
      setAnalyzing(false);
    }
  };

  if (error) return <ErrorState message={error} onRetry={loadAnalytics} />;
  if (loading || !data) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="kpi-grid">
          <div className="skeleton" style={{ height: 100 }} />
          <div className="skeleton" style={{ height: 100 }} />
          <div className="skeleton" style={{ height: 100 }} />
        </div>
        <div className="card"><TableSkeleton rows={5} /></div>
      </div>
    );
  }

  const { summary, model_info, distribution, monthly_trends, complaint_topics, negative_keywords, positive_highlights, product_sentiment, recent_reviews } = data;

  if (summary.total_reviews === 0) {
    return (
      <EmptyState
        title="No customer reviews analyzed yet"
        description="Once customers submit product reviews, NLP sentiment classifications and complaint summaries will appear here."
      />
    );
  }

  const visibleReviews = sentimentFilter
    ? recent_reviews.filter((r) => r.sentiment_label === sentimentFilter)
    : recent_reviews;

  return (
    <div className="page-enter">
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ fontSize: 26, fontWeight: 800 }}>AI Customer Review Sentiment Analysis</h1>
        <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>
          {model_info?.architecture || 'NLP TF-IDF + Logistic Regression sentiment classification, satisfaction trends, and complaint clustering'}
        </p>
        {model_info?.limitations && (
          <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)', marginTop: 6, background: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: '8px 12px', borderRadius: 8 }}>
            <strong>Model Note:</strong> {model_info.limitations}
          </div>
        )}
      </div>

      {/* KPI Summary */}
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <div className="kpi-card">
          <div>
            <div style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>Total Analyzed Reviews</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{summary.total_reviews}</div>
            <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>Avg Rating: {summary.avg_star_rating} / 5.0</div>
          </div>
          <div className="kpi-icon" style={{ background: '#EEF2FF', color: '#5146E5' }}>
            <MessageSquareText size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>Customer Satisfaction</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--color-success)' }}>{summary.satisfaction_rate}%</div>
            <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>{summary.positive_count} positive reviews</div>
          </div>
          <div className="kpi-icon" style={{ background: '#DCFCE7', color: '#16A34A' }}>
            <ThumbsUp size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>Negative Alerts</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--color-danger)' }}>{summary.negative_count}</div>
            <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>{summary.neutral_count} neutral reviews</div>
          </div>
          <div className="kpi-icon" style={{ background: '#FEE2E2', color: '#DC2626' }}>
            <ThumbsDown size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>Mean Polarity Score</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{summary.avg_sentiment_score}</div>
            <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>Scale: -1.0 to +1.0</div>
          </div>
          <div className="kpi-icon" style={{ background: '#FEF3C7', color: '#D97706' }}>
            <Smile size={20} />
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="charts-grid-2">
        <div className="card card-pad">
          <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Sentiment Breakdown</h2>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={distribution}
                dataKey="count"
                nameKey="sentiment"
                cx="50%"
                cy="50%"
                innerRadius={56}
                outerRadius={92}
                paddingAngle={4}
                label={({ sentiment, percentage }) => `${sentiment} (${percentage}%)`}
              >
                {distribution.map((entry) => (
                  <Cell key={entry.sentiment} fill={SENTIMENT_COLORS[entry.sentiment] || '#5146E5'} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="card card-pad">
          <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Monthly Satisfaction Trends</h2>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={monthly_trends}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E8EAF0" />
              <XAxis dataKey="label" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="positive" name="Positive" stroke="#16A34A" strokeWidth={2.5} />
              <Line type="monotone" dataKey="neutral" name="Neutral" stroke="#F59E0B" strokeWidth={2} />
              <Line type="monotone" dataKey="negative" name="Negative" stroke="#DC2626" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Common Customer Complaints & Positive Highlights */}
      <div className="charts-grid-2">
        <div className="card card-pad">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <AlertCircle size={18} color="var(--color-danger)" />
            <h2 style={{ fontSize: 17, fontWeight: 700 }}>Common Customer Complaints Summary</h2>
          </div>
          {complaint_topics.length === 0 ? (
            <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>No negative complaint clusters detected.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {complaint_topics.map((c) => (
                <div
                  key={c.topic}
                  style={{
                    padding: 14,
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-border)',
                    background: '#FFFBFB',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong style={{ fontSize: 14.5 }}>{c.topic}</strong>
                    <span className="badge badge-danger">{c.count} reviews ({c.share_pct}%)</span>
                  </div>
                  <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                    "{c.sample_quote}"
                  </p>
                  <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 6 }}>
                    Affected: {c.affected_products.join(', ')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card card-pad">
            <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 12 }}>Top Extracted Terms</h2>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--color-success)', marginBottom: 6 }}>
                POSITIVE DRIVERS
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {positive_highlights.map((k) => (
                  <span key={k.term} className="badge badge-success">{k.term}</span>
                ))}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--color-danger)', marginBottom: 6 }}>
                COMPLAINT KEYWORDS
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {negative_keywords.map((k) => (
                  <span key={k.term} className="badge badge-danger">{k.term}</span>
                ))}
              </div>
            </div>
          </div>

          <form onSubmit={handleAnalyzeSample} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 16 }}>
              <Sparkles size={17} color="var(--color-primary)" />
              Test Live NLP Sentiment Classifier
            </div>
            <textarea
              className="form-control"
              placeholder="Paste any customer review text to inspect real-time classification..."
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={analyzing}>
              {analyzing ? 'Classifying...' : 'Analyze Sentiment'}
            </button>
            {previewResult && (
              <div style={{ padding: 12, borderRadius: 8, background: 'var(--color-surface-alt)', fontSize: 13.5 }}>
                <strong>Result:</strong>{' '}
                <span className={`badge ${SENTIMENT_BADGE[previewResult.sentiment_label]}`}>
                  {previewResult.sentiment_label}
                </span>{' '}
                · Score: <strong>{previewResult.sentiment_score}</strong> · Confidence:{' '}
                <strong>{(previewResult.confidence * 100).toFixed(0)}%</strong>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Product Sentiment Table */}
      <div className="card table-wrap" style={{ marginBottom: 24 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border)', fontWeight: 700 }}>
          Sentiment Health by Product
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Category</th>
              <th>Reviews</th>
              <th>Positive / Negative</th>
              <th>Avg Rating</th>
              <th>Mean NLP Score</th>
            </tr>
          </thead>
          <tbody>
            {product_sentiment.map((ps) => (
              <tr key={ps.prod_id}>
                <td>
                  <div style={{ fontWeight: 700 }}>{ps.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{ps.sku}</div>
                </td>
                <td>{ps.category}</td>
                <td>{ps.review_count}</td>
                <td>
                  <span className="badge badge-success" style={{ marginRight: 6 }}>{ps.positive_count} pos</span>
                  {ps.negative_count > 0 && <span className="badge badge-danger">{ps.negative_count} neg</span>}
                </td>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700 }}>
                    <Star size={14} fill="#F59E0B" color="#F59E0B" /> {ps.avg_rating}
                  </span>
                </td>
                <td style={{ fontWeight: 700 }}>{ps.avg_score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Recent Classified Reviews */}
      <div className="card table-wrap">
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <span style={{ fontWeight: 700 }}>Classified Customer Reviews</span>
          <select
            className="form-control"
            style={{ width: 170 }}
            value={sentimentFilter}
            onChange={(e) => setSentimentFilter(e.target.value)}
          >
            <option value="">All Sentiments</option>
            <option value="POSITIVE">Positive</option>
            <option value="NEUTRAL">Neutral</option>
            <option value="NEGATIVE">Negative</option>
          </select>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Customer</th>
              <th>Rating</th>
              <th>Review</th>
              <th>NLP Sentiment</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {visibleReviews.map((r) => (
              <tr key={r.review_id}>
                <td style={{ fontWeight: 600 }}>{r.product_name}</td>
                <td>{r.customer_name}</td>
                <td>{r.rating} / 5</td>
                <td style={{ maxWidth: 380 }}>
                  <div style={{ fontWeight: 700 }}>{r.title}</div>
                  <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{r.comment}</div>
                </td>
                <td>
                  <span className={`badge ${SENTIMENT_BADGE[r.sentiment_label] || 'badge-neutral'}`}>
                    {r.sentiment_label} ({(r.confidence * 100).toFixed(0)}%)
                  </span>
                </td>
                <td>{formatDate(r.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
