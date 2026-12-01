import { useEffect, useState } from 'react';
import { AlertTriangle, PackagePlus, X } from 'lucide-react';
import { analyticsAPI, catalogAPI, extractErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { ErrorState, TableSkeleton } from '../../components/StateViews';
import { formatDateTime } from '../../utils/format';

export default function AdminInventoryPage() {
  const { showToast } = useToast();
  const [inventorySummary, setInventorySummary] = useState(null);
  const [products, setProducts] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [restockTarget, setRestockTarget] = useState(null);
  const [restockQty, setRestockQty] = useState('15');
  const [restockNote, setRestockNote] = useState('Warehouse restock');

  const loadInventory = async () => {
    setLoading(true);
    setError('');
    try {
      const [invRes, prodRes, logRes] = await Promise.all([
        analyticsAPI.getInventory(),
        catalogAPI.getProducts({ page_size: 100, sort: 'stock_asc', include_inactive: 'true' }),
        catalogAPI.getInventoryLogs({ page_size: 20 }),
      ]);
      setInventorySummary(invRes.data);
      setProducts(prodRes.data.results || []);
      setLogs(logRes.data.results || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load inventory data.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInventory();
  }, []);

  const handleRestock = async (e) => {
    e.preventDefault();
    try {
      await catalogAPI.restockProduct(restockTarget.prod_id, {
        quantity: Number(restockQty),
        note: restockNote,
      });
      showToast(`Updated stock for ${restockTarget.name}.`, 'success');
      setRestockTarget(null);
      loadInventory();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Restock failed.'), 'error');
    }
  };

  if (error) return <ErrorState message={error} onRetry={loadInventory} />;

  return (
    <div className="page-enter">
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 26, fontWeight: 800 }}>Inventory Management</h1>
        <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>
          Monitor low-stock alerts, out-of-stock SKUs, and full stock ledger history
        </p>
      </div>

      {inventorySummary && (
        <div className="kpi-grid" style={{ marginBottom: 24 }}>
          <div className="kpi-card">
            <div>
              <div style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>Healthy Stock SKUs</div>
              <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--color-success)' }}>{inventorySummary.healthy_count}</div>
            </div>
          </div>
          <div className="kpi-card">
            <div>
              <div style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>
                Low Stock (≤ {inventorySummary.low_stock_threshold})
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--color-warning)' }}>{inventorySummary.low_stock_count}</div>
            </div>
            <AlertTriangle size={22} color="#F59E0B" />
          </div>
          <div className="kpi-card">
            <div>
              <div style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 600 }}>Out of Stock</div>
              <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--color-danger)' }}>{inventorySummary.out_of_stock_count}</div>
            </div>
            <AlertTriangle size={22} color="#DC2626" />
          </div>
        </div>
      )}

      <div className="card table-wrap" style={{ marginBottom: 28 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border)', fontWeight: 700 }}>
          Stock Levels by Product
        </div>
        {loading ? (
          <TableSkeleton rows={6} />
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th>Category</th>
                <th>Available Stock</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Restock</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.prod_id}>
                  <td style={{ fontWeight: 700 }}>{p.name}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: 12.5 }}>{p.sku}</td>
                  <td>{p.category_name}</td>
                  <td style={{ fontWeight: 700 }}>{p.stock}</td>
                  <td>
                    <span
                      className={`badge ${
                        p.stock_status === 'OUT_OF_STOCK'
                          ? 'badge-danger'
                          : p.stock_status === 'LOW_STOCK'
                            ? 'badge-warning'
                            : 'badge-success'
                      }`}
                    >
                      {p.stock_status.replaceAll('_', ' ')}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setRestockTarget(p);
                        setRestockQty('15');
                      }}
                    >
                      <PackagePlus size={14} /> Restock
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card table-wrap">
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border)', fontWeight: 700 }}>
          Recent Stock Update History
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Change</th>
              <th>Previous → New</th>
              <th>Reason</th>
              <th>Note</th>
              <th>Timestamp</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.log_id}>
                <td style={{ fontWeight: 600 }}>{log.product_name}</td>
                <td>
                  <span className={`badge ${log.change_amount >= 0 ? 'badge-success' : 'badge-warning'}`}>
                    {log.change_amount > 0 ? `+${log.change_amount}` : log.change_amount}
                  </span>
                </td>
                <td>{log.previous_stock} → {log.new_stock}</td>
                <td>{log.reason}</td>
                <td style={{ color: 'var(--color-muted)' }}>{log.note}</td>
                <td>{formatDateTime(log.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {restockTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <div className="modal-header">
              <h3 style={{ fontSize: 18 }}>Restock {restockTarget.name}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRestockTarget(null)}><X size={18} /></button>
            </div>
            <form onSubmit={handleRestock}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ fontSize: 14, color: 'var(--color-muted)' }}>
                  Current stock: <strong>{restockTarget.stock} units</strong>
                </div>
                <div className="form-group">
                  <label className="form-label">Quantity Adjustment (positive to add)</label>
                  <input type="number" className="form-control" required value={restockQty} onChange={(e) => setRestockQty(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Audit Note</label>
                  <input className="form-control" value={restockNote} onChange={(e) => setRestockNote(e.target.value)} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setRestockTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Apply Stock Update</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
