import { useEffect, useState } from 'react';
import { Edit2, Plus, Trash2, X } from 'lucide-react';
import { catalogAPI, extractErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from '../../components/ConfirmDialog';
import { TableSkeleton } from '../../components/StateViews';

export default function AdminCategoriesPage() {
  const { showToast } = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadCategories = async () => {
    setLoading(true);
    try {
      const res = await catalogAPI.getCategories();
      setCategories(res.data || []);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load categories.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  const openModal = (cat = null) => {
    setEditing(cat);
    setName(cat?.name || '');
    setDescription(cat?.description || '');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await catalogAPI.updateCategory(editing.category_id, { name, description });
        showToast('Category updated.', 'success');
      } else {
        await catalogAPI.createCategory({ name, description });
        showToast('Category created.', 'success');
      }
      setModalOpen(false);
      loadCategories();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Could not save category.'), 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await catalogAPI.deleteCategory(deleteTarget.category_id);
      showToast('Category deleted.', 'success');
      setDeleteTarget(null);
      loadCategories();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Cannot delete category.'), 'error');
      setDeleteTarget(null);
    }
  };

  return (
    <div className="page-enter">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 800 }}>Categories</h1>
          <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>Organize catalog taxonomy used by filters and TF-IDF content vectors</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openModal(null)}>
          <Plus size={16} /> Add Category
        </button>
      </div>

      <div className="card table-wrap">
        {loading ? (
          <TableSkeleton rows={5} />
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Category Name</th>
                <th>Description</th>
                <th>Active Products</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat) => (
                <tr key={cat.category_id}>
                  <td>#{cat.category_id}</td>
                  <td style={{ fontWeight: 700 }}>{cat.name}</td>
                  <td style={{ color: 'var(--color-text-secondary)', maxWidth: 420 }}>{cat.description}</td>
                  <td><span className="badge badge-primary">{cat.product_count} products</span></td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => openModal(cat)}>
                        <Edit2 size={14} /> Edit
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--color-danger)' }} onClick={() => setDeleteTarget(cat)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <div className="modal-header">
              <h3 style={{ fontSize: 18 }}>{editing ? 'Edit Category' : 'New Category'}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Name</label>
                  <input className="form-control" required value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Description</label>
                  <textarea className="form-control" value={description} onChange={(e) => setDescription(e.target.value)} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Category"
        danger
        message={`Delete category "${deleteTarget?.name}"? Categories with assigned products cannot be removed.`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
