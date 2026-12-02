import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Filter, Search, SlidersHorizontal } from 'lucide-react';
import { catalogAPI, extractErrorMessage } from '../../services/api';
import ProductCard from '../../components/ProductCard';
import { EmptyState, ErrorState, ProductGridSkeleton } from '../../components/StateViews';

export default function ProductListPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({ count: 0, total_pages: 1, current_page: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [category, setCategory] = useState(searchParams.get('category') || '');
  const [minPrice, setMinPrice] = useState(searchParams.get('min_price') || '');
  const [maxPrice, setMaxPrice] = useState(searchParams.get('max_price') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'newest');
  const [page, setPage] = useState(Number(searchParams.get('page') || 1));

  useEffect(() => {
    catalogAPI.getCategories().then((res) => setCategories(res.data)).catch(() => {});
  }, []);

  const fetchProducts = async (overrideParams = null) => {
    setLoading(true);
    setError('');
    try {
      const qSearch = overrideParams?.search ?? searchParams.get('search') ?? '';
      const qCat = overrideParams?.category ?? searchParams.get('category') ?? '';
      const qMin = overrideParams?.min_price ?? searchParams.get('min_price') ?? '';
      const qMax = overrideParams?.max_price ?? searchParams.get('max_price') ?? '';
      const qSort = overrideParams?.sort ?? searchParams.get('sort') ?? 'newest';
      const qPage = overrideParams?.page ?? Number(searchParams.get('page') || 1);

      const params = { page: qPage, page_size: 12, sort: qSort };
      if (qSearch.trim()) params.search = qSearch.trim();
      if (qCat) params.category = qCat;
      if (qMin) params.min_price = qMin;
      if (qMax) params.max_price = qMax;

      const res = await catalogAPI.getProducts(params);
      setProducts(res.data.results || []);
      setPagination({
        count: res.data.count || 0,
        total_pages: res.data.total_pages || 1,
        current_page: res.data.current_page || 1,
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load catalog products.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSearch(searchParams.get('search') || '');
    setCategory(searchParams.get('category') || '');
    setMinPrice(searchParams.get('min_price') || '');
    setMaxPrice(searchParams.get('max_price') || '');
    setSort(searchParams.get('sort') || 'newest');
    setPage(Number(searchParams.get('page') || 1));
    fetchProducts();
  }, [searchParams]);

  const updateUrlParams = (updates) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined || (k === 'sort' && v === 'newest') || (k === 'page' && Number(v) === 1)) {
        next.delete(k);
      } else {
        next.set(k, String(v));
      }
    });
    setSearchParams(next);
  };

  const applyFilters = (e) => {
    e?.preventDefault();
    updateUrlParams({
      search: search.trim(),
      category,
      min_price: minPrice,
      max_price: maxPrice,
      sort,
      page: 1,
    });
  };

  const resetFilters = () => {
    setSearch('');
    setCategory('');
    setMinPrice('');
    setMaxPrice('');
    setSort('newest');
    setPage(1);
    setSearchParams({});
  };

  return (
    <div className="container page-enter" style={{ paddingTop: 36 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 16, marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 30, fontWeight: 800 }}>Product Catalog</h1>
          <p style={{ color: 'var(--color-muted)', fontSize: 14.5, marginTop: 4 }}>
            {pagination.count} curated products available across our store
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <SlidersHorizontal size={16} color="var(--color-muted)" />
          <select
            className="form-control"
            style={{ width: 200 }}
            value={sort}
            onChange={(e) => {
              const val = e.target.value;
              setSort(val);
              updateUrlParams({ sort: val, page: 1 });
            }}
            aria-label="Sort products"
          >
            <option value="newest">Sort: Newest</option>
            <option value="popularity">Sort: Most Popular</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      {/* Filter Toolbar */}
      <form
        onSubmit={applyFilters}
        className="card card-pad"
        style={{
          marginBottom: 28,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: 14,
          alignItems: 'end',
        }}
      >
        <div className="form-group">
          <label className="form-label">Search</label>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-muted)' }} />
            <input
              className="form-control"
              style={{ paddingLeft: 36 }}
              placeholder="Name, SKU, keyword..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">Category</label>
          <select
            className="form-control"
            value={category}
            onChange={(e) => {
              const val = e.target.value;
              setCategory(val);
              updateUrlParams({ category: val, page: 1 });
            }}
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.category_id} value={cat.category_id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">Min Price ($)</label>
          <input
            type="number"
            min="0"
            className="form-control"
            placeholder="0"
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label className="form-label">Max Price ($)</label>
          <input
            type="number"
            min="0"
            className="form-control"
            placeholder="2000"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
            <Filter size={15} />
            Apply
          </button>
          <button type="button" className="btn btn-outline" onClick={resetFilters}>
            Reset
          </button>
        </div>
      </form>

      {error ? (
        <ErrorState message={error} onRetry={fetchProducts} />
      ) : loading ? (
        <ProductGridSkeleton count={8} />
      ) : products.length === 0 ? (
        <EmptyState
          title="No matching products found"
          description="Try clearing your price filters or searching with broader keywords."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={resetFilters}>
              Clear All Filters
            </button>
          }
        />
      ) : (
        <>
          <div className="grid-products">
            {products.map((prod) => (
              <ProductCard key={prod.prod_id} product={prod} />
            ))}
          </div>

          {pagination.total_pages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 36 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={pagination.current_page <= 1}
                onClick={() => updateUrlParams({ page: Math.max(1, pagination.current_page - 1) })}
              >
                <ChevronLeft size={16} />
                Previous
              </button>
              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                Page {pagination.current_page} of {pagination.total_pages}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={pagination.current_page >= pagination.total_pages}
                onClick={() => updateUrlParams({ page: pagination.current_page + 1 })}
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
