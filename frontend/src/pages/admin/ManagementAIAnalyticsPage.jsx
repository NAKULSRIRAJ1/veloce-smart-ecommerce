import { useState } from 'react';
import { BrainCircuit, MessageSquareText, Sparkles, TrendingUp } from 'lucide-react';
import AdminForecastingPage from './AdminForecastingPage';
import AdminSentimentPage from './AdminSentimentPage';
import AdminRecommendationsPage from './AdminRecommendationsPage';

const TABS = [
  { id: 'forecasting', label: 'Demand Forecasting', icon: TrendingUp },
  { id: 'sentiment', label: 'Review Sentiment Analysis', icon: MessageSquareText },
  { id: 'recommendations', label: 'Recommendation Performance', icon: Sparkles },
];

export default function ManagementAIAnalyticsPage() {
  const [activeTab, setActiveTab] = useState('forecasting');

  return (
    <div className="page-enter">
      <div
        className="card card-pad"
        style={{
          marginBottom: 22,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              background: 'var(--color-primary-soft)',
              color: 'var(--color-primary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <BrainCircuit size={22} />
          </span>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 800 }}>AI Analytics & Intelligence Hub</h1>
            <p style={{ fontSize: 13.5, color: 'var(--color-muted)' }}>
              Unified view across ML demand predictions, NLP review sentiment, and hybrid recommendation logs
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={15} />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === 'forecasting' && <AdminForecastingPage />}
      {activeTab === 'sentiment' && <AdminSentimentPage />}
      {activeTab === 'recommendations' && <AdminRecommendationsPage />}
    </div>
  );
}
