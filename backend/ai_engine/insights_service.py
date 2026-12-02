from collections import Counter, defaultdict
from decimal import Decimal, ROUND_HALF_UP
import re

from django.db.models import Avg, Count, Max, Q, Sum
from django.utils import timezone

from orders.models import Order, OrderItem
from products.models import Product
from recommendations.models import ProductInteraction
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from recommendations.services import get_hybrid_recommendations

NARRATIVE_SPEC_KEYS = {'Best For', 'Things To Know', 'Care & Usage Tips'}

# Directional compatibility rules between owned/anchor tags and recommended accessory tags.
COMPLEMENTARY_TAG_RULES = {
    'laptop': {'laptop-accessory', 'thunderbolt4', 'carry-16in', 'usb-c', 'laptop-audio'},
    'thunderbolt4': {'thunderbolt4', 'usb-c-90w', 'laptop-accessory', 'desktop-display'},
    'usb-c': {'usb-c', 'laptop-accessory', 'usb-c-audio'},
    'camera': {'camera-accessory', 'arca-swiss', 'tripod', 'cold-shoe', 'sd-uhs-ii', 'travel-photo', 'carry-camera'},
    'headphone': {'usb-c-audio', 'balanced-4.4mm', 'headphone', 'laptop-audio', 'studio-audio', 'qi-wireless-charging'},
    'earbuds': {'qi-wireless-charging', 'usb-c', 'fitness-audio'},
    'smartwatch': {'qi-wireless-charging', 'wireless-charging', 'smartwatch', 'smartwatch-audio', 'wearable-companion', 'fitness'},
    'wearable': {'wearable-companion', 'qi-wireless-charging', 'fitness', 'recovery'},
    'desktop-display': {'workspace', 'monitor-bias-lighting', 'desk-accessory', 'laptop-accessory'},
    'smart-home': {'smart-home', 'monitor-bias-lighting', 'desk-accessory'},
}

# Explicit incompatibility pairs checked in Compatibility Checker (grounded in optical/hardware architecture).
INCOMPATIBLE_PAIRS = {
    ('PHO-CAM-401', 'PHO-LNS-402'): (
        'Not directly compatible: Fujinon-Style X100 Mirrorless Camera uses a fixed non-interchangeable '
        '23mm f/2 prime lens, whereas Cinema 35mm f/1.4 Prime Lens requires an interchangeable lens mount.'
    ),
    ('PHO-LNS-402', 'PHO-CAM-401'): (
        'Not directly compatible: Cinema 35mm f/1.4 Prime Lens is designed for interchangeable-mount bodies '
        'and cannot mount onto the fixed-lens Fujinon-Style X100.'
    ),
}

ACCESSORY_WEIGHT_TAGS = {'accessory', 'laptop-accessory', 'camera-accessory', 'desktop-accessory', 'wearable-companion', 'desk-accessory'}


def _to_float(val, default=0.0):
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def _original_price_from_discount(price, discount_percent):
    d = _to_float(discount_percent, 0.0)
    p = _to_float(price, 0.0)
    if d <= 0 or d >= 90 or p <= 0:
        return None
    orig = Decimal(str(p)) / (Decimal('1.0') - (Decimal(str(d)) / Decimal('100.0')))
    return float(orig.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))


def _serialize_compact_product(product):
    price_val = float(product.price)
    discount_val = float(product.discount_percent or 0)
    orig_price = _original_price_from_discount(price_val, discount_val)
    return {
        'prod_id': product.prod_id,
        'name': product.name,
        'sku': product.sku,
        'brand': product.brand or '',
        'category_id': product.category_id,
        'category_name': product.category.name if product.category_id else '',
        'price': price_val,
        'discount_percent': discount_val,
        'original_price': orig_price,
        'savings_amount': round(orig_price - price_val, 2) if orig_price else 0.0,
        'stock': int(product.stock),
        'is_active': bool(product.is_active),
        'rating': float(product.rating or 0),
        'image_url': product.image_url or '',
        'warranty_info': product.warranty_info or '',
        'compatibility_tags': list(product.compatibility_tags or []),
    }


def _extract_technical_specs(product):
    specs = dict(product.specifications or {})
    clean = {k: v for k, v in specs.items() if k not in NARRATIVE_SPEC_KEYS and v}
    if not clean and product.description:
        clean['Overview'] = product.description
    return clean


def _derive_advantages(product, tech_specs):
    advantages = []
    if tech_specs:
        for key, val in list(tech_specs.items())[:4]:
            advantages.append(f'{key}: {val}')
    elif product.description:
        advantages.append(product.description)
    if product.warranty_info:
        advantages.append(f'Backed by {product.warranty_info}')
    if float(product.rating or 0) >= 4.7:
        advantages.append(f'Top customer satisfaction ({float(product.rating):.2f}/5 catalog rating)')
    return advantages


def _build_personalized_tips(product, complementary_names):
    tips = []
    specs = dict(product.specifications or {})
    if specs.get('Care & Usage Tips'):
        tips.append(specs['Care & Usage Tips'])
    if complementary_names:
        joined = ', '.join(complementary_names[:3])
        tips.append(f'Works seamlessly with compatible in-stock add-ons from our catalog: {joined}.')
    if not tips:
        tips.append('Review warranty terms and keep firmware or care routines up to date for long-term performance.')
    return tips


def _get_anchor_co_purchase_counts(anchor_ids):
    """Return {anchor_prod_id: Counter({other_prod_id: co_occurrence_count})} from non-cancelled orders."""
    if not anchor_ids:
        return {}
    order_ids = list(
        OrderItem.objects.filter(product_id__in=anchor_ids)
        .exclude(order__status=Order.STATUS_CANCELLED)
        .values_list('order_id', flat=True)
        .distinct()[:500]
    )
    if not order_ids:
        return {}
    rows = OrderItem.objects.filter(order_id__in=order_ids).values_list('order_id', 'product_id')
    by_order = defaultdict(set)
    for oid, pid in rows:
        by_order[oid].add(pid)
    counts_by_anchor = defaultdict(Counter)
    anchor_set = set(anchor_ids)
    for pids in by_order.values():
        present_anchors = pids & anchor_set
        for aid in present_anchors:
            for other in pids:
                if other != aid:
                    counts_by_anchor[aid][other] += 1
    return counts_by_anchor


def _match_complementary_score(anchor_product, candidate_product, co_purchase_map=None):
    anchor_tags = set(anchor_product.compatibility_tags or [])
    cand_tags = set(candidate_product.compatibility_tags or [])
    pair_key = (anchor_product.sku, candidate_product.sku)
    if pair_key in INCOMPATIBLE_PAIRS:
        return 0.0, []

    desired_tags = set()
    for tag in anchor_tags:
        desired_tags.update(COMPLEMENTARY_TAG_RULES.get(tag, set()))
    desired_tags.update(anchor_tags & {'usb-c', 'thunderbolt4', 'wireless-charging', 'qi-wireless-charging', 'arca-swiss', 'travel'})

    overlap = sorted(desired_tags & cand_tags)
    if not overlap:
        return 0.0, []

    # Avoid recommending another flagship primary device as an accessory unless explicitly complementary
    anchor_primary = anchor_tags & {'laptop', 'camera', 'smartwatch'}
    cand_primary = cand_tags & {'laptop', 'camera', 'smartwatch'}
    is_accessory = bool(cand_tags & ACCESSORY_WEIGHT_TAGS)
    if anchor_primary and cand_primary and not is_accessory:
        return 0.0, []

    score = len(overlap) * 1.4
    if is_accessory:
        score += 1.5
    if candidate_product.category_id != anchor_product.category_id:
        score += 0.4
    if co_purchase_map and co_purchase_map.get(candidate_product.prod_id):
        score += min(co_purchase_map[candidate_product.prod_id] * 0.5, 2.0)

    return round(score, 2), overlap


def check_product_compatibility(purchased_product, target_product):
    """Evaluate compatibility between two real catalog products using grounded DB tags and architecture rules."""
    if purchased_product.prod_id == target_product.prod_id:
        return {
            'compatible': False,
            'status': 'SAME_PRODUCT',
            'confidence': 'EXACT',
            'shared_standards': [],
            'summary': f'{target_product.name} is the same item as {purchased_product.name}.',
            'notes': ['Select a different catalog item to verify accessory or setup compatibility.'],
        }

    pair = (purchased_product.sku, target_product.sku)
    if pair in INCOMPATIBLE_PAIRS:
        return {
            'compatible': False,
            'status': 'INCOMPATIBLE',
            'confidence': 'EXACT',
            'shared_standards': [],
            'summary': INCOMPATIBLE_PAIRS[pair],
            'notes': [
                target_product.specifications.get('Things To Know', '')
                or 'Architectural mount mismatch verified in product specifications.'
            ],
        }

    p_tags = set(purchased_product.compatibility_tags or [])
    t_tags = set(target_product.compatibility_tags or [])
    desired = set()
    for tag in p_tags:
        desired.update(COMPLEMENTARY_TAG_RULES.get(tag, set()))
    shared = sorted((p_tags & t_tags) | (desired & t_tags))
    meaningful = [tag for tag in shared if tag not in {'accessory', 'travel'}]

    notes = []
    if target_product.stock <= 0 or not target_product.is_active:
        notes.append('Availability notice: This target product is currently out of stock or inactive.')
    if (target_product.specifications or {}).get('Things To Know'):
        notes.append(target_product.specifications['Things To Know'])

    if meaningful:
        standards_str = ', '.join(meaningful[:4])
        return {
            'compatible': True,
            'status': 'COMPATIBLE',
            'confidence': 'HIGH' if len(meaningful) >= 2 else 'MODERATE',
            'shared_standards': meaningful,
            'summary': (
                f'Yes — {target_product.name} is compatible with {purchased_product.name} '
                f'across shared specifications ({standards_str}).'
            ),
            'notes': notes or [f'Verified in-stock match in {target_product.category.name}.'],
        }

    return {
        'compatible': False,
        'status': 'NO_DIRECT_LINK',
        'confidence': 'LOW',
        'shared_standards': [],
        'summary': (
            f'No direct hardware, charging, or mount compatibility tag links '
            f'{target_product.name} with {purchased_product.name}.'
        ),
        'notes': notes or ['They can still be purchased independently, though no dedicated integration is listed in DB specs.'],
    }


def _collect_customer_signals(customer):
    """Collect customer-scoped purchases, interactions, and non-cancelled order statistics."""
    if not customer:
        return {
            'orders': [],
            'purchased_map': {},
            'interactions': [],
            'viewed_ids': [],
            'cart_interacted_ids': [],
        }

    orders = list(
        Order.objects.filter(customer=customer)
        .exclude(status=Order.STATUS_CANCELLED)
        .prefetch_related('items__product__category')
        .order_by('-order_date')
    )

    purchased_map = {}
    for order in orders:
        for item in order.items.all():
            pid = item.product_id
            entry = purchased_map.get(pid)
            if not entry:
                purchased_map[pid] = {
                    'product': item.product,
                    'total_quantity': int(item.quantity),
                    'order_count': 1,
                    'order_dates': [order.order_date],
                    'last_purchased_at': order.order_date,
                    'paid_unit_price': float(item.price),
                    'total_paid': float(item.price) * int(item.quantity),
                    'latest_order_id': order.order_id,
                    'latest_order_status': order.status,
                }
            else:
                entry['total_quantity'] += int(item.quantity)
                entry['order_count'] += 1
                entry['order_dates'].append(order.order_date)
                entry['total_paid'] += float(item.price) * int(item.quantity)

    interactions = list(
        ProductInteraction.objects.filter(customer=customer)
        .select_related('product__category')
        .order_by('-created_at')[:60]
    )
    viewed_ids = [i.product_id for i in interactions if i.interaction_type == ProductInteraction.TYPE_VIEW]
    cart_interacted_ids = [i.product_id for i in interactions if i.interaction_type == ProductInteraction.TYPE_ADD_TO_CART]

    return {
        'orders': orders,
        'purchased_map': purchased_map,
        'interactions': interactions,
        'viewed_ids': viewed_ids,
        'cart_interacted_ids': cart_interacted_ids,
    }


def _build_shopping_dna(orders, purchased_map, interactions, cart_products):
    cat_counter = Counter()
    brand_counter = Counter()
    prices = []

    for entry in purchased_map.values():
        prod = entry['product']
        cat_counter[prod.category.name] += 3 * entry['total_quantity']
        if prod.brand:
            brand_counter[prod.brand] += 2 * entry['total_quantity']
        prices.append(entry['paid_unit_price'])

    for inter in interactions:
        weight = 2 if inter.interaction_type == ProductInteraction.TYPE_ADD_TO_CART else 1
        cat_counter[inter.product.category.name] += weight
        if inter.product.brand:
            brand_counter[inter.product.brand] += 1
        prices.append(float(inter.product.price))

    for cp in cart_products:
        cat_counter[cp.category.name] += 2
        if cp.brand:
            brand_counter[cp.brand] += 1
        prices.append(float(cp.price))

    total_spent = round(sum(float(o.total_amount) for o in orders), 2)
    order_count = len(orders)
    avg_order = round(total_spent / order_count, 2) if order_count else 0.0
    total_qty = sum(e['total_quantity'] for e in purchased_map.values())

    top_categories = [{'name': name, 'signal_score': score} for name, score in cat_counter.most_common(4)]
    preferred_brands = [{'name': name, 'signal_score': score} for name, score in brand_counter.most_common(4)]

    interaction_counts = Counter(i.interaction_type for i in interactions)

    if not top_categories:
        persona = 'New Explorer'
    elif top_categories[0]['name'] == 'Computing & Workspace':
        persona = 'Precision Creator & Workspace Builder'
    elif top_categories[0]['name'] == 'Photography & Optics':
        persona = 'Visual Storyteller & Optics Enthusiast'
    elif top_categories[0]['name'] == 'Audio & Acoustics':
        persona = 'Hi-Fi & Focused Acoustics Listener'
    elif top_categories[0]['name'] == 'Wearables & Fitness':
        persona = 'Performance & Recovery Tracker'
    elif top_categories[0]['name'] == 'Smart Home & Living':
        persona = 'Connected Home & Ritual Curator'
    else:
        persona = f"{top_categories[0]['name']} Specialist"

    return {
        'persona_label': persona,
        'total_orders': order_count,
        'total_items_purchased': total_qty,
        'total_spent': total_spent,
        'average_order_value': avg_order,
        'top_categories': top_categories,
        'preferred_brands': preferred_brands,
        'price_range': {
            'min': round(min(prices), 2) if prices else 0.0,
            'max': round(max(prices), 2) if prices else 0.0,
            'avg': round(sum(prices) / len(prices), 2) if prices else 0.0,
        },
        'interaction_profile': {
            'views': interaction_counts.get(ProductInteraction.TYPE_VIEW, 0),
            'add_to_cart': interaction_counts.get(ProductInteraction.TYPE_ADD_TO_CART, 0),
            'purchases': interaction_counts.get(ProductInteraction.TYPE_PURCHASE, 0),
        },
    }


def _build_bundles(anchors, candidates, excluded_ids):
    """Build in-stock curated bundles grounded in real DB prices & discount percentages."""
    bundles = []
    used_sets = []
    candidate_pool = [p for p in candidates if p.is_active and p.stock > 0 and p.prod_id not in excluded_ids]

    for anchor in anchors[:3]:
        scored = []
        for cand in candidate_pool:
            if cand.prod_id == anchor.prod_id:
                continue
            score, overlap = _match_complementary_score(anchor, cand)
            if score > 0:
                scored.append((score, overlap, cand))
        scored.sort(key=lambda x: (-x[0], -float(x[2].rating or 0), float(x[2].price)))
        chosen = [x[2] for x in scored[:3]]
        if len(chosen) < 2:
            continue

        pid_set = frozenset(p.prod_id for p in chosen)
        if pid_set in used_sets:
            continue
        used_sets.append(pid_set)

        items_payload = []
        catalog_total = 0.0
        list_total = 0.0
        for p in chosen:
            ser = _serialize_compact_product(p)
            items_payload.append(ser)
            catalog_total += ser['price']
            list_total += ser['original_price'] if ser['original_price'] else ser['price']

        bundles.append({
            'bundle_id': f'bundle-{anchor.prod_id}',
            'title': f'Complete Companion Kit for {anchor.name}',
            'anchor_product_id': anchor.prod_id,
            'anchor_product_name': anchor.name,
            'reason': (
                f'Assembled exclusively from compatible in-stock accessories matching your '
                f'{anchor.brand or anchor.category.name} setup.'
            ),
            'items': items_payload,
            'bundle_total': round(catalog_total, 2),
            'compare_at_total': round(list_total, 2) if list_total > catalog_total else None,
            'catalog_savings': round(max(0.0, list_total - catalog_total), 2),
        })

    # Cold-start fallback bundle from highest-rated in-stock desk essentials if no anchor bundles matched
    if not bundles and len(candidate_pool) >= 3:
        starter = sorted(candidate_pool, key=lambda p: (-float(p.rating or 0), float(p.price)))[:3]
        items_payload = [_serialize_compact_product(p) for p in starter]
        catalog_total = sum(i['price'] for i in items_payload)
        list_total = sum(i['original_price'] or i['price'] for i in items_payload)
        bundles.append({
            'bundle_id': 'bundle-curated-starter',
            'title': 'Veloce Top-Rated Everyday Essentials Pack',
            'anchor_product_id': None,
            'anchor_product_name': 'Curated Catalog',
            'reason': 'Top-rated in-stock essentials selected across popular catalog tiers.',
            'items': items_payload,
            'bundle_total': round(catalog_total, 2),
            'compare_at_total': round(list_total, 2) if list_total > catalog_total else None,
            'catalog_savings': round(max(0.0, list_total - catalog_total), 2),
        })

    return bundles


def _optimize_budget(candidates, target_budget, shopping_dna):
    """Select an optimal in-stock combination of preferred/recommended products within target_budget."""
    budget = _to_float(target_budget, 0.0)
    if budget <= 0:
        avg_order = shopping_dna.get('average_order_value') or 0.0
        budget = max(200.0, min(600.0, round(avg_order, -1))) if avg_order > 0 else 300.0

    preferred_cats = {c['name'] for c in shopping_dna.get('top_categories', [])}
    in_stock = [p for p in candidates if p.is_active and p.stock > 0 and float(p.price) <= budget]

    # Value score balances rating, discount, category fit, and affordability so multiple complementary picks fit
    scored = []
    for p in in_stock:
        cat_bonus = 1.6 if p.category.name in preferred_cats else 1.0
        discount_bonus = 1.0 + (float(p.discount_percent or 0) / 100.0)
        rating_score = float(p.rating or 4.0)
        is_acc_bonus = 1.2 if ('accessory' in (p.compatibility_tags or [])) else 1.0
        value_score = (rating_score * cat_bonus * discount_bonus * is_acc_bonus) / max(float(p.price), 20.0)
        scored.append((value_score, p))

    scored.sort(key=lambda x: (-x[0], -float(x[1].rating or 0), float(x[1].price)))

    selected = []
    remaining = Decimal(str(round(budget, 2)))
    for _, prod in scored:
        price_dec = Decimal(str(prod.price))
        if price_dec <= remaining and len(selected) < 4:
            selected.append(_serialize_compact_product(prod))
            remaining -= price_dec

    total_cost = round(sum(item['price'] for item in selected), 2)
    return {
        'target_budget': round(budget, 2),
        'total_cost': total_cost,
        'remaining_budget': round(max(0.0, budget - total_cost), 2),
        'items': selected,
        'optimization_reason': (
            f'Selected {len(selected)} top-rated in-stock items maximizing rating, category fit, and active savings '
            f'within ${budget:.2f}.'
            if selected
            else f'No single active in-stock item fits within ${budget:.2f}. Increase budget slightly to explore options.'
        ),
    }


def _evaluate_restock_reminders(purchased_map):
    """Only surface restock reminders when genuine repeat orders or dated consumables exist."""
    if not purchased_map:
        return {
            'status': 'INSUFFICIENT_HISTORY',
            'message': 'No purchase history yet. Restock cadence appears once you place repeat orders or buy consumables.',
            'reminders': [],
        }

    now = timezone.now()
    reminders = []
    repeat_candidates = 0

    for entry in purchased_map.values():
        prod = entry['product']
        tags = set(prod.compatibility_tags or [])
        dates = sorted(entry['order_dates'])
        if len(dates) >= 2:
            repeat_candidates += 1
            intervals = [(dates[i] - dates[i - 1]).days for i in range(1, len(dates)) if (dates[i] - dates[i - 1]).days > 0]
            avg_interval = (sum(intervals) / len(intervals)) if intervals else 60
            days_since = (now - dates[-1]).days
            if days_since >= max(14, int(avg_interval * 0.75)) and prod.is_active and prod.stock > 0:
                reminders.append({
                    'prod_id': prod.prod_id,
                    'name': prod.name,
                    'image_url': prod.image_url or '',
                    'price': float(prod.price),
                    'days_since_last_purchase': days_since,
                    'typical_cadence_days': int(avg_interval),
                    'reason': f'Purchased {entry["order_count"]} times (average cycle ~{int(avg_interval)} days); last ordered {days_since} days ago.',
                })
        elif 'consumable-filter' in tags:
            days_since = (now - dates[-1]).days
            if days_since >= 150 and prod.is_active and prod.stock > 0:
                reminders.append({
                    'prod_id': prod.prod_id,
                    'name': prod.name,
                    'image_url': prod.image_url or '',
                    'price': float(prod.price),
                    'days_since_last_purchase': days_since,
                    'typical_cadence_days': 180,
                    'reason': f'Filter maintenance cycle (~180 days) approaching: ordered {days_since} days ago.',
                })

    if reminders:
        return {
            'status': 'REMINDERS_AVAILABLE',
            'message': f'{len(reminders)} item(s) match a recurring purchase or filter maintenance cycle.',
            'reminders': reminders,
        }

    if repeat_candidates == 0:
        return {
            'status': 'INSUFFICIENT_HISTORY',
            'message': 'Insufficient repeat purchase cadence: your orders contain durable single-purchase hardware placed recently.',
            'reminders': [],
        }

    return {
        'status': 'NO_ITEMS_DUE',
        'message': 'Your recurring products are still well within their expected usage cycle.',
        'reminders': [],
    }


def generate_customer_ai_insights(*, customer=None, cart_prod_ids=None, budget=None):
    """Build full grounded Personal AI Shopping Advisor insights payload strictly scoped to `customer`."""
    cart_ids = []
    for raw_id in (cart_prod_ids or []):
        try:
            cart_ids.append(int(raw_id))
        except (TypeError, ValueError):
            continue

    signals = _collect_customer_signals(customer)
    purchased_map = signals['purchased_map']
    orders = signals['orders']
    interactions = signals['interactions']

    all_active_products = list(
        Product.objects.filter(is_active=True)
        .select_related('category')
        .order_by('-rating', 'prod_id')
    )
    prod_by_id = {p.prod_id: p for p in all_active_products}
    cart_products = [prod_by_id[pid] for pid in cart_ids if pid in prod_by_id]

    is_cold_start = len(purchased_map) == 0
    if is_cold_start:
        if cart_products or interactions:
            cold_start_strategy = (
                'Interaction & Cart Cold-Start Hybrid: Using your live cart items and browsing history '
                'to personalize compatible accessories, upgrades, and deals until your first completed purchase.'
            )
        else:
            cold_start_strategy = (
                'Catalog Discovery Cold-Start: No purchase history found yet. Highlighting top-rated flagship '
                'gear, best-value deals, and starter bundles grounded in live Supabase stock.'
            )
    else:
        cold_start_strategy = 'Personalized Order-Graph + Content-Tag + Collaborative Hybrid'

    shopping_dna = _build_shopping_dna(orders, purchased_map, interactions, cart_products)

    owned_ids = set(purchased_map.keys())
    excluded_from_new_recs = owned_ids | set(cart_ids)

    # Determine anchor products for recommendations: purchased first, else cart, else viewed, else top-rated flagships
    if purchased_map:
        anchors = [entry['product'] for entry in purchased_map.values()]
    elif cart_products:
        anchors = list(cart_products)
    elif interactions:
        seen_inter = []
        seen_ids = set()
        for inter in interactions:
            if inter.product_id not in seen_ids and inter.product.is_active:
                seen_ids.add(inter.product_id)
                seen_inter.append(inter.product)
        anchors = seen_inter[:4]
    else:
        anchors = [p for p in all_active_products if p.stock > 0 and p.sku in ('CMP-LPT-204', 'PHO-CAM-401', 'AUD-ANC-101', 'WRB-WTC-501')]
        if not anchors:
            anchors = [p for p in all_active_products if p.stock > 0][:4]

    co_purchase_by_anchor = _get_anchor_co_purchase_counts([a.prod_id for a in anchors])
    in_stock_candidates = [p for p in all_active_products if p.stock > 0 and p.prod_id not in excluded_from_new_recs]

    # Precompute TF-IDF similarities once across catalog including specs, brand & tags
    products_list = all_active_products
    index_by_pid = {p.prod_id: idx for idx, p in enumerate(products_list)}
    tfidf_matrix = None
    if len(products_list) >= 2:
        docs = []
        for p in products_list:
            spec_text = ' '.join(f'{k} {v}' for k, v in (p.specifications or {}).items())
            tags_text = ' '.join(p.compatibility_tags or [])
            docs.append(f'{p.name} {p.brand} {p.category.name} {p.description} {spec_text} {tags_text}')
        vectorizer = TfidfVectorizer(stop_words='english', ngram_range=(1, 2))
        tfidf_matrix = vectorizer.fit_transform(docs)

    # 1. Complementary accessories across all anchors
    best_comp_by_pid = {}
    anchor_comp_names = defaultdict(list)

    for anchor in anchors:
        co_map = co_purchase_by_anchor.get(anchor.prod_id)
        for cand in in_stock_candidates:
            score, overlap = _match_complementary_score(anchor, cand, co_map)
            if score <= 0:
                continue
            anchor_comp_names[anchor.prod_id].append(cand.name)
            existing = best_comp_by_pid.get(cand.prod_id)
            reason = (
                f'Pairs with {anchor.name} via shared {", ".join(overlap[:3])} support'
                if overlap
                else f'Frequently paired companion for {anchor.name}'
            )
            if not existing or score > existing['match_score']:
                payload = _serialize_compact_product(cand)
                payload.update({
                    'match_score': score,
                    'compatible_with': anchor.name,
                    'compatible_with_id': anchor.prod_id,
                    'shared_tags': overlap,
                    'compatibility_reason': reason,
                })
                best_comp_by_pid[cand.prod_id] = payload

    complementary_accessories = sorted(
        best_comp_by_pid.values(),
        key=lambda x: (-x['match_score'], -x['rating'], x['price']),
    )[:8]

    # 2. Purchased Product Insights
    purchased_insights = []
    for entry in purchased_map.values():
        prod = entry['product']
        tech_specs = _extract_technical_specs(prod)
        specs_all = dict(prod.specifications or {})
        use_cases = specs_all.get('Best For') or prod.description or f'Everyday {prod.category.name} workflows'
        things_to_know = (
            specs_all.get('Things To Know')
            or prod.warranty_info
            or 'Inspect included accessories and power requirements upon delivery.'
        )
        advantages = _derive_advantages(prod, tech_specs)
        tips = _build_personalized_tips(prod, anchor_comp_names.get(prod.prod_id, []))

        price_diff = round(float(prod.price) - entry['paid_unit_price'], 2)
        if price_diff > 0:
            value_note = f'Bought at ${entry["paid_unit_price"]:.2f} — ${price_diff:.2f} below current catalog price (${float(prod.price):.2f}).'
        elif prod.warranty_info:
            value_note = f'Invested ${entry["total_paid"]:.2f} across {entry["total_quantity"]} unit(s) with {float(prod.rating):.2f}/5 rating & protected warranty.'
        else:
            value_note = f'Invested ${entry["total_paid"]:.2f} across {entry["total_quantity"]} unit(s); catalog rating {float(prod.rating):.2f}/5.'

        availability_note = None
        if not prod.is_active or prod.stock <= 0:
            availability_note = 'Currently out of stock / unavailable for repeat purchase.'

        purchased_insights.append({
            **_serialize_compact_product(prod),
            'total_quantity': entry['total_quantity'],
            'order_count': entry['order_count'],
            'latest_order_id': entry['latest_order_id'],
            'latest_order_status': entry['latest_order_status'],
            'last_purchased_at': entry['last_purchased_at'].isoformat(),
            'paid_unit_price': entry['paid_unit_price'],
            'total_paid': round(entry['total_paid'], 2),
            'specifications': tech_specs,
            'useful_for': use_cases,
            'advantages': advantages,
            'things_to_know': things_to_know,
            'personalized_tips': tips,
            'purchase_value_note': value_note,
            'availability_note': availability_note,
            'recommended_companion_names': anchor_comp_names.get(prod.prod_id, [])[:3],
        })

    # 3. Similar Products, Budget Alternatives, and Smart Upgrade Advisor
    similar_products = []
    budget_alternatives = []
    smart_upgrades = []
    seen_similar, seen_budget, seen_upgrade = set(), set(), set()

    for anchor in anchors[:4]:
        idx = index_by_pid.get(anchor.prod_id)
        if idx is None or tfidf_matrix is None:
            continue
        sims = cosine_similarity(tfidf_matrix[idx], tfidf_matrix).flatten()
        anchor_price = float(anchor.price)
        anchor_rating = float(anchor.rating or 4.0)

        for cand in in_stock_candidates:
            if cand.prod_id == anchor.prod_id or cand.category_id != anchor.category_id:
                continue
            c_idx = index_by_pid.get(cand.prod_id)
            sim_score = float(sims[c_idx]) if c_idx is not None else 0.0
            cand_price = float(cand.price)
            cand_rating = float(cand.rating or 4.0)

            base = _serialize_compact_product(cand)
            if cand_price <= anchor_price * 0.85 and cand.prod_id not in seen_budget:
                savings = round(anchor_price - cand_price, 2)
                seen_budget.add(cand.prod_id)
                budget_alternatives.append({
                    **base,
                    'anchor_name': anchor.name,
                    'anchor_price': anchor_price,
                    'savings_vs_anchor': savings,
                    'similarity_score': round(sim_score, 3),
                    'reason': f'Save ${savings:.2f} vs {anchor.name} within {cand.category.name} ({cand_rating:.2f}/5 rated).',
                })
            elif (cand_price > anchor_price * 1.15 or cand_rating > anchor_rating + 0.1) and cand.prod_id not in seen_upgrade:
                diff = round(cand_price - anchor_price, 2)
                seen_upgrade.add(cand.prod_id)
                price_phrase = f'+${diff:.2f} step-up' if diff > 0 else f'${abs(diff):.2f} less with higher {cand_rating:.2f}/5 rating'
                smart_upgrades.append({
                    **base,
                    'anchor_name': anchor.name,
                    'anchor_price': anchor_price,
                    'price_delta': diff,
                    'similarity_score': round(sim_score, 3),
                    'difference_summary': (
                        f'{price_phrase} vs {anchor.name}; features: '
                        f'{(cand.specifications or {}).get("Best For") or cand.description[:90]}'
                    ),
                })
            elif cand.prod_id not in seen_similar:
                seen_similar.add(cand.prod_id)
                similar_products.append({
                    **base,
                    'anchor_name': anchor.name,
                    'similarity_score': round(sim_score, 3),
                    'reason': f'Comparable {cand.category.name} option to {anchor.name} with {cand_rating:.2f}/5 customer rating.',
                })

    similar_products.sort(key=lambda x: (-x['similarity_score'], -x['rating']))
    budget_alternatives.sort(key=lambda x: (-x['savings_vs_anchor'], -x['rating']))
    smart_upgrades.sort(key=lambda x: (-x['rating'], -x['similarity_score']))

    # 4. Smart Bundles
    smart_bundles = _build_bundles(anchors, all_active_products, excluded_from_new_recs)

    # 5. Budget Optimizer
    budget_optimizer = _optimize_budget(in_stock_candidates, budget, shopping_dna)

    # 6. Purchase Value Insights Summary
    if purchased_insights:
        avg_owned_rating = round(sum(p['rating'] for p in purchased_insights) / len(purchased_insights), 2)
        warranty_covered = sum(1 for p in purchased_insights if p['warranty_info'])
        purchase_value_insights = {
            'has_purchases': True,
            'total_invested': shopping_dna['total_spent'],
            'avg_owned_rating': avg_owned_rating,
            'warranty_covered_count': warranty_covered,
            'highlights': [p['purchase_value_note'] for p in purchased_insights[:4]],
            'summary': (
                f'Your {len(purchased_insights)} owned catalog product(s) average {avg_owned_rating:.2f}/5 stars, '
                f'with {warranty_covered} item(s) carrying documented hardware warranty coverage.'
            ),
        }
    else:
        purchase_value_insights = {
            'has_purchases': False,
            'total_invested': 0.0,
            'avg_owned_rating': 0.0,
            'warranty_covered_count': 0,
            'highlights': [],
            'summary': 'Complete an order to unlock purchase value, warranty coverage, and cost-efficiency metrics.',
        }

    # 7. Smart Restock Reminder
    smart_restock_reminders = _evaluate_restock_reminders(purchased_map)

    # 8. Personalized Deals (strictly DB discount_percent > 0, never fabricated)
    preferred_cats = {c['name'] for c in shopping_dna['top_categories']}
    comp_ids = {c['prod_id'] for c in complementary_accessories}
    deals = []
    for p in in_stock_candidates:
        if float(p.discount_percent or 0) <= 0:
            continue
        ser = _serialize_compact_product(p)
        relevance = 2 if p.prod_id in comp_ids else (1 if p.category.name in preferred_cats else 0)
        reason = (
            'Compatible accessory deal matched to your owned/cart gear'
            if p.prod_id in comp_ids
            else (
                f'Active {ser["discount_percent"]:.0f}% offer in your preferred {ser["category_name"]} category'
                if p.category.name in preferred_cats
                else f'Verified {ser["discount_percent"]:.0f}% catalog offer ({ser["rating"]:.2f}/5 rated)'
            )
        )
        deals.append({
            **ser,
            'relevance_score': relevance,
            'deal_reason': reason,
        })
    deals.sort(key=lambda x: (-x['relevance_score'], -x['discount_percent'], -x['rating']))

    # 9. Next Best Purchase (combining hybrid recs + complementary picks, strictly in-stock)
    hybrid_payload = get_hybrid_recommendations(
        customer=customer,
        limit=10,
        log_results=False,
    )
    hybrid_recs = hybrid_payload.get('results', [])
    next_best = []
    seen_nb = set()
    # Prioritize top complementary picks + hybrid recommendations
    for comp in complementary_accessories[:3]:
        seen_nb.add(comp['prod_id'])
        next_best.append({
            **comp,
            'next_reason': f'High-priority complement: {comp["compatibility_reason"]}',
            'source': 'COMPLEMENTARY_AI',
        })
    for rec in hybrid_recs:
        prod_obj = rec.get('product')
        if not prod_obj:
            continue
        pid = prod_obj.prod_id
        prod_live = prod_by_id.get(pid) or prod_obj
        if not prod_live.is_active or prod_live.stock <= 0 or pid in excluded_from_new_recs or pid in seen_nb:
            continue
        seen_nb.add(pid)
        ser = _serialize_compact_product(prod_live)
        next_best.append({
            **ser,
            'next_reason': rec.get('reason') or 'Matched by Hybrid Content + Collaborative Recommendation Engine',
            'source': 'HYBRID_ENGINE',
        })
        if len(next_best) >= 6:
            break

    # 10. Compatibility checker selectable catalog pairs
    compatibility_options = {
        'anchor_products': [_serialize_compact_product(a) for a in anchors],
        'target_products': [_serialize_compact_product(p) for p in all_active_products if p.stock > 0][:18],
    }

    # Contextual "Ask About My Purchase" starter prompts
    ask_prompts = []
    for pi in purchased_insights[:3]:
        ask_prompts.append(f'Explain specs, warranty, and best accessories for my {pi["name"]}')
    if purchased_insights:
        ask_prompts.append('Which in-stock upgrade or bundle gives the best value with what I already own?')
    else:
        ask_prompts.append('Recommend an in-stock creator laptop or camera starter setup under $1500')

    return {
        'generated_at': timezone.now().isoformat(),
        'is_authenticated': bool(customer),
        'is_cold_start': is_cold_start,
        'cold_start_strategy': cold_start_strategy,
        'shopping_dna': shopping_dna,
        'purchased_product_insights': purchased_insights,
        'complementary_accessories': complementary_accessories,
        'similar_products': similar_products[:6],
        'budget_alternatives': budget_alternatives[:6],
        'smart_upgrade_advisor': smart_upgrades[:6],
        'smart_bundles': smart_bundles,
        'budget_optimizer': budget_optimizer,
        'purchase_value_insights': purchase_value_insights,
        'smart_restock_reminders': smart_restock_reminders,
        'personalized_deals': deals[:6],
        'next_best_purchase': next_best[:6],
        'compatibility_options': compatibility_options,
        'ask_prompts': ask_prompts,
    }


def try_answer_personal_advisor_query(*, query, customer=None):
    """
    Intercept customer-specific queries about owned purchases, warranties, specs, or hardware
    compatibility so 'Ask About My Purchase' is grounded directly in the customer's orders and DB specs.
    Returns None when the query should be handled by the standard catalog assistant pipeline.
    """
    q_lower = (query or '').strip().lower()
    if not q_lower:
        return None

    personal_triggers = (
        'my purchase', 'my order', 'i bought', 'i purchased', 'i own',
        'my laptop', 'my camera', 'my headphones', 'my watch', 'my smartwatch',
        'my keyboard', 'my monitor', 'my mouse', 'my gear', 'my item',
        'warranty', 'compatible with', 'compatibility', 'things to know',
        'before using', 'care tip', 'upgrade my', 'accessory for', 'accessories for',
        'explain specs', 'specifications',
    )
    if not any(trigger in q_lower for trigger in personal_triggers):
        return None

    all_products = list(Product.objects.filter(is_active=True).select_related('category'))
    # Match products explicitly mentioned in query by name/token
    mentioned = []
    for prod in all_products:
        tokens = [t for t in re.findall(r'[a-z0-9]{3,}', prod.name.lower()) if t not in {'with', 'for', 'and', 'pro', 'smart'}]
        hits = sum(1 for t in tokens if t in q_lower)
        if prod.name.lower() in q_lower or (len(tokens) >= 2 and hits >= 2) or (prod.sku.lower() in q_lower):
            mentioned.append((hits + (10 if prod.name.lower() in q_lower else 0), prod))
    mentioned.sort(key=lambda x: -x[0])
    mentioned_products = [m[1] for m in mentioned]

    purchased_products = []
    if customer:
        orders = (
            Order.objects.filter(customer=customer)
            .exclude(status=Order.STATUS_CANCELLED)
            .prefetch_related('items__product__category')
            .order_by('-order_date')
        )
        seen_pids = set()
        for o in orders:
            for item in o.items.all():
                if item.product_id not in seen_pids:
                    seen_pids.add(item.product_id)
                    purchased_products.append(item.product)

    # Compatibility question between 2 mentioned products (or 1 purchased + 1 mentioned)
    # Use explicit pairwise triggers ('compatible with', 'compatibility', 'work with', 'fit ')
    # so "compatible accessories for X" falls through to full PERSONAL_PURCHASE_QA with specs & add-ons.
    if 'compatible with' in q_lower or 'compatibility' in q_lower or 'work with' in q_lower or 'fit ' in q_lower:
        anchor = None
        target = None
        if len(mentioned_products) >= 2:
            anchor, target = mentioned_products[0], mentioned_products[1]
        elif len(mentioned_products) == 1 and purchased_products:
            # Prefer a different purchased product as anchor
            for p in purchased_products:
                if p.prod_id != mentioned_products[0].prod_id:
                    anchor = p
                    target = mentioned_products[0]
                    break
        if anchor and target:
            compat = check_product_compatibility(anchor, target)
            notes_line = ' '.join(compat['notes'])
            return {
                'intent': 'PERSONAL_COMPATIBILITY',
                'reply': f"{compat['summary']} {notes_line}".strip(),
                'products': [_serialize_compact_product(target), _serialize_compact_product(anchor)],
                'comparison': [],
            }

    # Determine target product from mentioned owned item or most recent purchased item
    target_prod = None
    if mentioned_products:
        target_prod = mentioned_products[0]
    elif purchased_products and any(
        w in q_lower for w in ('my purchase', 'my order', 'i bought', 'i purchased', 'i own', 'my gear', 'my item', 'upgrade my')
    ):
        target_prod = purchased_products[0]

    # Avoid intercepting someone asking about another generic phrase like "my budget is $200" unless an owned/mentioned product matches
    if not target_prod:
        if any(w in q_lower for w in ('my purchase', 'my order', 'i bought', 'i purchased')) and not purchased_products:
            return {
                'intent': 'PERSONAL_PURCHASE_EMPTY',
                'reply': (
                    "You don't have any active orders in your account yet. Once you purchase an item, "
                    "I can break down its full specs, warranty coverage, things to know before use, and compatible accessories — "
                    "or open the AI Insights & Recommendations tab above to explore top-rated bundles right now."
                ),
                'products': [_serialize_compact_product(p) for p in all_products if p.stock > 0][:3],
                'comparison': [],
            }
        return None

    owned_flag = any(p.prod_id == target_prod.prod_id for p in purchased_products)
    tech_specs = _extract_technical_specs(target_prod)
    spec_summary = '; '.join(f'{k}: {v}' for k, v in list(tech_specs.items())[:5])
    specs_dict = dict(target_prod.specifications or {})
    best_for = specs_dict.get('Best For') or target_prod.description
    things_to_know = specs_dict.get('Things To Know') or ''
    care_tip = specs_dict.get('Care & Usage Tips') or ''

    # Find top 3 in-stock complementary items for target_prod
    comp_candidates = []
    for cand in all_products:
        if cand.prod_id == target_prod.prod_id or cand.stock <= 0:
            continue
        score, overlap = _match_complementary_score(target_prod, cand)
        if score > 0:
            comp_candidates.append((score, cand))
    comp_candidates.sort(key=lambda x: (-x[0], -float(x[1].rating or 0)))
    comp_items = [c[1] for c in comp_candidates[:3]]

    ownership_prefix = 'From your purchase history: ' if owned_flag else ''
    parts = [f'{ownership_prefix}{target_prod.name} ({target_prod.brand or target_prod.category.name}, ${float(target_prod.price):.2f}).']
    if spec_summary:
        parts.append(f'Key Specs: {spec_summary}.')
    if best_for:
        parts.append(f'Useful For: {best_for}.')
    if things_to_know:
        parts.append(f'Before Using: {things_to_know}')
    if target_prod.warranty_info:
        parts.append(f'Warranty: {target_prod.warranty_info}')
    if care_tip:
        parts.append(f'Tip: {care_tip}')
    if comp_items:
        parts.append('Compatible In-Stock Add-ons: ' + ', '.join(f'{c.name} (${float(c.price):.2f})' for c in comp_items) + '.')

    return {
        'intent': 'PERSONAL_PURCHASE_QA',
        'reply': ' '.join(parts),
        'products': [_serialize_compact_product(c) for c in comp_items],
        'comparison': [],
    }
