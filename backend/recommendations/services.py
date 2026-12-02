from collections import defaultdict
from datetime import timedelta
import sys
import numpy as np
from django.core.cache import cache
from django.db.models import Count, Q, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from orders.models import Order, OrderItem
from products.models import Product
from .models import ProductInteraction, RecommendationLog


INTERACTION_WEIGHTS = {
    ProductInteraction.TYPE_VIEW: 1.0,
    ProductInteraction.TYPE_ADD_TO_CART: 2.5,
    ProductInteraction.TYPE_PURCHASE: 4.0,
}

RUNNING_TESTS = 'test' in sys.argv


def _min_max_normalize(score_map):
    """Normalize a {prod_id: float} dictionary into [0.0, 1.0]."""
    if not score_map:
        return {}
    values = list(score_map.values())
    max_val = max(values)
    min_val = min(values)
    if max_val <= 0:
        return {k: 0.0 for k in score_map}
    if max_val == min_val:
        return {k: 1.0 for k in score_map}
    span = max_val - min_val
    return {k: round((v - min_val) / span, 6) for k, v in score_map.items()}


def _build_product_document(product):
    price = float(product.price)
    if price < 50:
        tier = 'budget affordable value'
    elif price < 200:
        tier = 'midrange everyday quality'
    else:
        tier = 'premium flagship luxury'
    cat_name = product.category.name if product.category_id else ''
    return f'{product.name} {cat_name} {cat_name} {product.description} {tier}'


def _build_tfidf_matrix(products):
    """Build TF-IDF matrix over active products and return (prod_ids, id_to_idx, matrix)."""
    if not products:
        return [], {}, None
    docs = [_build_product_document(p) for p in products]
    vectorizer = TfidfVectorizer(stop_words='english', ngram_range=(1, 2), min_df=1)
    matrix = vectorizer.fit_transform(docs)
    prod_ids = [p.prod_id for p in products]
    id_to_idx = {pid: idx for idx, pid in enumerate(prod_ids)}
    return prod_ids, id_to_idx, matrix


def _get_co_purchase_counts(product_id):
    """Compute real co-purchase & co-interaction counts for a given product."""
    order_ids = list(
        OrderItem.objects.filter(product_id=product_id)
        .exclude(order__status=Order.STATUS_CANCELLED)
        .values_list('order_id', flat=True)
    )
    co_counts = defaultdict(float)
    if order_ids:
        co_items = (
            OrderItem.objects.filter(order_id__in=order_ids)
            .exclude(product_id=product_id)
            .values('product_id')
            .annotate(cnt=Count('order_id', distinct=True))
        )
        for row in co_items:
            co_counts[row['product_id']] += float(row['cnt']) * 2.0

    # Also include customers who viewed/carted both products
    cust_ids = list(
        ProductInteraction.objects.filter(product_id=product_id)
        .values_list('customer_id', flat=True)
        .distinct()
    )
    if cust_ids:
        co_views = (
            ProductInteraction.objects.filter(customer_id__in=cust_ids)
            .exclude(product_id=product_id)
            .values('product_id')
            .annotate(cnt=Count('customer_id', distinct=True))
        )
        for row in co_views:
            co_counts[row['product_id']] += float(row['cnt']) * 0.5

    return _min_max_normalize(dict(co_counts))


def get_similar_products_content(product_id, limit=6):
    """
    Hybrid item-to-item similarity combining:
    - 70% TF-IDF attribute/category/description cosine similarity
    - 15% Price proximity
    - 15% Historical co-purchase & co-view affinity
    Strictly excludes inactive and out-of-stock products.
    """
    all_products = list(Product.objects.select_related('category').filter(is_active=True).order_by('prod_id'))
    if not all_products:
        return []

    prod_ids, id_to_idx, matrix = _build_tfidf_matrix(all_products)
    if product_id not in id_to_idx or matrix is None:
        return []

    target_idx = id_to_idx[product_id]
    product_map = {p.prod_id: p for p in all_products}
    target_product = product_map[product_id]
    target_price = max(float(target_product.price), 1.0)

    sims = cosine_similarity(matrix[target_idx], matrix).flatten()
    co_norm = _get_co_purchase_counts(product_id)

    scored = []
    for idx, text_sim in enumerate(sims):
        pid = prod_ids[idx]
        if pid == product_id:
            continue
        product = product_map[pid]
        if product.stock <= 0:
            continue

        price_diff_ratio = abs(float(product.price) - target_price) / max(target_price, float(product.price), 1.0)
        price_sim = max(0.0, 1.0 - price_diff_ratio)
        co_sim = co_norm.get(pid, 0.0)

        blended = 0.70 * float(text_sim) + 0.15 * price_sim + 0.15 * co_sim

        reasons = []
        if product.category_id == target_product.category_id:
            reasons.append(f'Same {target_product.category.name} category')
        if float(text_sim) >= 0.15:
            reasons.append('similar attributes')
        if co_sim >= 0.25:
            reasons.append('frequently viewed/bought together')
        if price_sim >= 0.70:
            reasons.append('comparable price')
        reason_text = ' · '.join(reasons) if reasons else 'Related catalog match'

        scored.append((product, blended, reason_text))

    scored.sort(key=lambda item: (item[1], float(item[0].rating)), reverse=True)
    return [
        {
            'product': product,
            'score': round(score, 4),
            'algorithm': RecommendationLog.ALGO_CONTENT,
            'reason': reason_text,
        }
        for product, score, reason_text in scored[:limit]
    ]


def get_content_based_scores(customer, products):
    """
    Compute normalized Content-Based scores {prod_id: score} for a customer
    based on previously viewed, carted, and purchased products.
    """
    if not customer or not products:
        return {}

    interactions = list(
        ProductInteraction.objects.filter(customer=customer)
        .values('product_id', 'interaction_type')
    )
    purchased_rows = list(
        OrderItem.objects.filter(order__customer=customer)
        .exclude(order__status=Order.STATUS_CANCELLED)
        .values_list('product_id', flat=True)
    )

    profile_weights = defaultdict(float)
    purchased_ids = set(purchased_rows)
    for pid in purchased_rows:
        profile_weights[pid] += INTERACTION_WEIGHTS[ProductInteraction.TYPE_PURCHASE]
    for row in interactions:
        profile_weights[row['product_id']] += INTERACTION_WEIGHTS.get(row['interaction_type'], 1.0)

    if not profile_weights:
        return {}

    all_active = list(Product.objects.select_related('category').filter(is_active=True).order_by('prod_id'))
    prod_ids, id_to_idx, matrix = _build_tfidf_matrix(all_active)
    if matrix is None:
        return {}

    user_vec = np.zeros((1, matrix.shape[1]), dtype=np.float64)
    total_w = 0.0
    for pid, w in profile_weights.items():
        if pid in id_to_idx:
            user_vec += w * matrix[id_to_idx[pid]].toarray()
            total_w += w

    if total_w == 0:
        return {}

    user_vec /= total_w
    sims = cosine_similarity(user_vec, matrix).flatten()

    in_stock_ids = {p.prod_id for p in products if p.stock > 0}
    raw_scores = {}
    for idx, sim in enumerate(sims):
        pid = prod_ids[idx]
        if pid in in_stock_ids and pid not in purchased_ids and sim > 0:
            raw_scores[pid] = float(sim)

    return _min_max_normalize(raw_scores)


def get_collaborative_scores(customer, products):
    """
    User-based Collaborative Filtering using a Customer-Product interaction matrix
    and Cosine Similarity between customer behavior vectors.
    """
    if not customer or not products:
        return {}

    user_prod_scores = defaultdict(lambda: defaultdict(float))

    order_items = (
        OrderItem.objects.exclude(order__status=Order.STATUS_CANCELLED)
        .values_list('order__customer_id', 'product_id', 'quantity')
    )
    for cid, pid, qty in order_items:
        user_prod_scores[cid][pid] += INTERACTION_WEIGHTS[ProductInteraction.TYPE_PURCHASE] * min(qty, 3)

    interactions = ProductInteraction.objects.values_list('customer_id', 'product_id', 'interaction_type')
    for cid, pid, itype in interactions:
        user_prod_scores[cid][pid] += INTERACTION_WEIGHTS.get(itype, 1.0)

    target_cid = customer.cust_id
    if target_cid not in user_prod_scores or len(user_prod_scores) < 2:
        return {}

    all_cids = sorted(user_prod_scores.keys())
    all_pids = sorted({pid for pmap in user_prod_scores.values() for pid in pmap.keys()})
    if not all_pids:
        return {}

    cid_to_row = {cid: i for i, cid in enumerate(all_cids)}
    pid_to_col = {pid: j for j, pid in enumerate(all_pids)}

    matrix = np.zeros((len(all_cids), len(all_pids)), dtype=np.float64)
    for cid, pmap in user_prod_scores.items():
        r = cid_to_row[cid]
        for pid, val in pmap.items():
            matrix[r, pid_to_col[pid]] = val

    target_row = cid_to_row[target_cid]
    sims = cosine_similarity(matrix[target_row:target_row + 1], matrix).flatten()

    already_purchased = {
        pid
        for pid in OrderItem.objects.filter(order__customer=customer)
        .exclude(order__status=Order.STATUS_CANCELLED)
        .values_list('product_id', flat=True)
    }
    in_stock_ids = {p.prod_id for p in products if p.stock > 0}

    neighbor_indices = np.argsort(sims)[::-1]
    raw_scores = defaultdict(float)
    sim_sums = defaultdict(float)

    for idx in neighbor_indices:
        if idx == target_row:
            continue
        sim = float(sims[idx])
        if sim <= 0.05:
            break
        neighbor_cid = all_cids[idx]
        for pid, interaction_val in user_prod_scores[neighbor_cid].items():
            if pid in in_stock_ids and pid not in already_purchased:
                raw_scores[pid] += sim * interaction_val
                sim_sums[pid] += sim

    averaged = {
        pid: raw_scores[pid] / sim_sums[pid]
        for pid in raw_scores
        if sim_sums[pid] > 0
    }
    return _min_max_normalize(averaged)


def get_trend_scores(products):
    """
    Compute genuine Trend-Based scores from database sales, recent 30-day orders,
    purchase frequency, and customer interaction popularity.
    """
    if not products:
        return {}

    in_stock_products = [p for p in products if p.stock > 0]
    if not in_stock_products:
        return {}

    cache_key = 'rec_trend_scores_v1'
    if not RUNNING_TESTS:
        cached = cache.get(cache_key)
        if isinstance(cached, dict) and all(p.prod_id in cached for p in in_stock_products):
            return {p.prod_id: cached[p.prod_id] for p in in_stock_products}

    recent_cutoff = timezone.now() - timedelta(days=30)

    sales_rows = (
        OrderItem.objects.exclude(order__status=Order.STATUS_CANCELLED)
        .values('product_id')
        .annotate(
            total_units=Coalesce(Sum('quantity'), Value(0)),
            recent_units=Coalesce(
                Sum('quantity', filter=Q(order__order_date__gte=recent_cutoff)),
                Value(0),
            ),
            order_frequency=Count('order_id', distinct=True),
        )
    )
    sales_map = {row['product_id']: row for row in sales_rows}

    interaction_rows = (
        ProductInteraction.objects.values('product_id')
        .annotate(
            recent_views=Count('interaction_id', filter=Q(interaction_type=ProductInteraction.TYPE_VIEW)),
            recent_carts=Count('interaction_id', filter=Q(interaction_type=ProductInteraction.TYPE_ADD_TO_CART)),
        )
    )
    inter_map = {row['product_id']: row for row in interaction_rows}

    total_sales_raw = {}
    recent_sales_raw = {}
    freq_raw = {}
    popularity_raw = {}

    for p in in_stock_products:
        pid = p.prod_id
        s = sales_map.get(pid, {})
        inter = inter_map.get(pid, {})
        total_sales_raw[pid] = float(s.get('total_units', 0))
        recent_sales_raw[pid] = float(s.get('recent_units', 0))
        freq_raw[pid] = float(s.get('order_frequency', 0))
        popularity_raw[pid] = float(inter.get('recent_views', 0)) + 2.0 * float(inter.get('recent_carts', 0))

    n_total = _min_max_normalize(total_sales_raw)
    n_recent = _min_max_normalize(recent_sales_raw)
    n_freq = _min_max_normalize(freq_raw)
    n_pop = _min_max_normalize(popularity_raw)

    combined = {}
    for p in in_stock_products:
        pid = p.prod_id
        score = (
            0.35 * n_total.get(pid, 0.0)
            + 0.30 * n_recent.get(pid, 0.0)
            + 0.20 * n_freq.get(pid, 0.0)
            + 0.15 * n_pop.get(pid, 0.0)
        )
        # Mild rating tie-breaker only when all transactional signals are zero
        if score == 0:
            score = round(float(p.rating) / 50.0, 6)
        combined[pid] = round(score, 6)

    normalized = _min_max_normalize(combined)
    if not RUNNING_TESTS:
        cache.set(cache_key, normalized, timeout=60)
    return normalized


def get_trending_recommendations(limit=8, customer=None, log_results=False):
    products = list(Product.objects.select_related('category').filter(is_active=True, stock__gt=0))
    trend_scores = get_trend_scores(products)
    product_map = {p.prod_id: p for p in products}

    ranked = sorted(
        [(product_map[pid], trend_scores.get(pid, 0.0)) for pid in product_map],
        key=lambda item: (item[1], float(item[0].rating)),
        reverse=True,
    )[:limit]

    if log_results and ranked:
        RecommendationLog.objects.bulk_create([
            RecommendationLog(
                customer=customer,
                product=prod,
                algorithm_type=RecommendationLog.ALGO_TREND,
                score=round(score, 4),
            )
            for prod, score in ranked
        ])

    return [
        {
            'product': prod,
            'score': round(score, 4),
            'algorithm': RecommendationLog.ALGO_TREND,
            'reason': 'High recent order velocity and shopper engagement',
        }
        for prod, score in ranked
    ]


def get_hybrid_recommendations(customer=None, limit=8, log_results=True):
    """
    Hybrid Recommendation Engine combining:
    - Content-Based Filtering (40%)
    - Collaborative Filtering (35%)
    - Trend Analysis (25%)
    Adapts weights gracefully for new/cold-start customers and deduplicates log writes.
    """
    products = list(Product.objects.select_related('category').filter(is_active=True, stock__gt=0))
    if not products:
        return {'mode': 'EMPTY', 'weights': {}, 'results': []}

    trend_scores = get_trend_scores(products)
    content_scores = get_content_based_scores(customer, products) if customer else {}
    collab_scores = get_collaborative_scores(customer, products) if customer else {}

    has_content = any(v > 0 for v in content_scores.values())
    has_collab = any(v > 0 for v in collab_scores.values())

    if not has_content and not has_collab:
        w_content, w_collab, w_trend = 0.0, 0.0, 1.0
        mode = 'COLD_START_TREND'
        active_algo = RecommendationLog.ALGO_TREND
    else:
        raw_wc = 0.40 if has_content else 0.0
        raw_wl = 0.35 if has_collab else 0.0
        raw_wt = 0.25
        total_w = raw_wc + raw_wl + raw_wt
        w_content = round(raw_wc / total_w, 4)
        w_collab = round(raw_wl / total_w, 4)
        w_trend = round(raw_wt / total_w, 4)
        mode = 'FULL_HYBRID' if (has_content and has_collab) else 'CONTENT_TREND_ADAPTIVE'
        active_algo = RecommendationLog.ALGO_HYBRID

    product_map = {p.prod_id: p for p in products}
    combined = []
    for pid, product in product_map.items():
        c_val = content_scores.get(pid, 0.0)
        l_val = collab_scores.get(pid, 0.0)
        t_val = trend_scores.get(pid, 0.0)
        final_score = w_content * c_val + w_collab * l_val + w_trend * t_val

        reasons = []
        if c_val > 0.25:
            reasons.append('matches your viewed & purchased styles')
        if l_val > 0.25:
            reasons.append('popular with similar shoppers')
        if t_val > 0.35:
            reasons.append('trending across the store')
        reason_text = (
            'Recommended because it ' + ' and '.join(reasons)
            if reasons
            else (
                f'Top-rated in {product.category.name}'
                if mode == 'COLD_START_TREND' and t_val <= 0.1
                else 'Trending popular pick in our catalog'
            )
        )

        combined.append({
            'product': product,
            'score': round(final_score, 4),
            'breakdown': {
                'content': round(c_val, 4),
                'collaborative': round(l_val, 4),
                'trend': round(t_val, 4),
            },
            'algorithm': active_algo,
            'reason': reason_text,
        })

    combined.sort(key=lambda item: (item['score'], float(item['product'].rating)), reverse=True)
    top_results = combined[:limit]

    # Deduplicate RecommendationLog entries within a 10-minute window per customer
    if log_results and customer and top_results:
        cutoff = timezone.now() - timedelta(minutes=10)
        recent_logged_pids = set(
            RecommendationLog.objects.filter(
                customer=customer,
                rec_date__gte=cutoff,
            ).values_list('product_id', flat=True)
        )
        to_log = [
            RecommendationLog(
                customer=customer,
                product=item['product'],
                algorithm_type=item['algorithm'],
                score=item['score'],
            )
            for item in top_results[:4]
            if item['product'].prod_id not in recent_logged_pids
        ]
        if to_log:
            RecommendationLog.objects.bulk_create(to_log)

    return {
        'mode': mode,
        'weights': {
            'content_based': w_content,
            'collaborative_filtering': w_collab,
            'trend_analysis': w_trend,
        },
        'results': top_results,
    }
