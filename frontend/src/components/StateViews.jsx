import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';

export function ProductGridSkeleton({ count = 4 }) {
  return (
    <div className="grid-products">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="card" style={{ overflow: 'hidden' }}>
          <div className="skeleton" style={{ height: 190, borderRadius: 0 }} />
          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="skeleton" style={{ height: 12, width: '40%' }} />
            <div className="skeleton" style={{ height: 18, width: '85%' }} />
            <div className="skeleton" style={{ height: 14, width: '60%' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
              <div className="skeleton" style={{ height: 24, width: 70 }} />
              <div className="skeleton" style={{ height: 32, width: 76 }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 20 }}>
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="skeleton" style={{ height: 42, width: '100%' }} />
      ))}
    </div>
  );
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="state-box">
      <div className="state-box-icon">
        <Inbox size={24} />
      </div>
      <h3 style={{ fontSize: 17 }}>{title}</h3>
      {description && <p style={{ color: 'var(--color-muted)', maxWidth: 420, fontSize: 14 }}>{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ title = 'Unable to load data', message, onRetry }) {
  return (
    <div className="state-box error">
      <div className="state-box-icon">
        <AlertCircle size={24} />
      </div>
      <h3 style={{ fontSize: 17 }}>{title}</h3>
      <p style={{ color: 'var(--color-muted)', maxWidth: 440, fontSize: 14 }}>
        {message || 'Please check your connection and try again.'}
      </p>
      {onRetry && (
        <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
          <RefreshCw size={14} />
          Retry
        </button>
      )}
    </div>
  );
}
