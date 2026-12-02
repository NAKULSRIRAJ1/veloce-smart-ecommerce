import json
import os
import re
import urllib.request
import uuid
from django.db.models import Avg, Count
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from products.models import Category, Product
from products.serializers import ProductSerializer
from .models import AssistantMessage, AssistantSession, ProductReview


SHOPPING_INTENT_KEYWORDS = {
    'buy', 'shop', 'recommend', 'suggest', 'find', 'search', 'looking', 'need', 'want',
    'price', 'cost', 'budget', 'cheap', 'cheapest', 'affordable', 'expensive', 'under',
    'below', 'over', 'above', 'between', 'compare', 'vs', 'versus', 'difference',
    'stock', 'available', 'availability', 'sku', 'spec', 'specs', 'rating', 'review',
    'gift', 'best', 'top', 'popular', 'trending', 'product', 'products', 'item', 'gear',
    'cheaper', 'another', 'more', 'first', 'second', 'these', 'those', 'them', 'option',
    'audio', 'headphone', 'headphones', 'earbud', 'earbuds', 'speaker', 'mic', 'microphone',
    'laptop', 'keyboard', 'mouse', 'monitor', 'hub', 'dock', 'desk', 'workspace', 'stand',
    'smart', 'home', 'lamp', 'purifier', 'thermostat', 'kettle', 'light', 'camera', 'lens',
    'tripod', 'gimbal', 'watch', 'smartwatch', 'ring', 'fitness', 'backpack', 'charger',
    'organizer', 'sunglasses', 'wireless', 'bluetooth', 'usb', '4k', 'anc',
}


def _extract_budget(query_lower):
    """Extract (min_price, max_price) constraints from natural language query."""
    min_price = None
    max_price = None

    between_match = re.search(
        r'(?:between|from)\s*\$?(\d+(?:\.\d+)?)\s*(?:and|to|-)\s*\$?(\d+(?:\.\d+)?)',
        query_lower,
    )
    if between_match:
        low = float(between_match.group(1))
        high = float(between_match.group(2))
        return min(low, high), max(low, high)

    under_match = re.search(
        r'(?:under|below|less than|max|budget|cheaper than|within|up to)\s*\$?(\d+(?:\.\d+)?)',
        query_lower,
    )
    if under_match:
        max_price = float(under_match.group(1))

    over_match = re.search(
        r'(?:over|above|more than|at least|minimum|min)\s*\$?(\d+(?:\.\d+)?)',
        query_lower,
    )
    if over_match:
        min_price = float(over_match.group(1))

    around_match = re.search(r'(?:around|approx|approximately)\s*\$?(\d+(?:\.\d+)?)', query_lower)
    if around_match and max_price is None and min_price is None:
        center = float(around_match.group(1))
        min_price = max(0.0, center * 0.75)
        max_price = center * 1.25

    return min_price, max_price


def _detect_category_filter(query_lower, categories):
    """Find matching category IDs based on query keywords."""
    matched_ids = []
    for cat in categories:
        tokens = [t for t in re.split(r'[\s&]+', cat.name.lower()) if len(t) > 2]
        if any(tok in query_lower for tok in tokens):
            matched_ids.append(cat.category_id)
    return matched_ids


def _match_products_tfidf(query, products, top_k=6):
    """Rank products by TF-IDF cosine similarity + token overlap against user query."""
    if not products:
        return []

    docs = [
        f'{p.name} {p.name} {p.sku} {p.category.name} {p.description}'
        for p in products
    ]
    vectorizer = TfidfVectorizer(stop_words='english', ngram_range=(1, 2))
    matrix = vectorizer.fit_transform(docs + [query])
    sims = cosine_similarity(matrix[-1], matrix[:-1]).flatten()

    query_tokens = set(re.findall(r'[a-z0-9]+', query.lower()))
    scored = []
    for idx, prod in enumerate(products):
        name_tokens = set(re.findall(r'[a-z0-9]+', prod.name.lower()))
        overlap = len(query_tokens & name_tokens) / max(len(name_tokens), 1)
        combined = float(sims[idx]) + 0.35 * overlap
        scored.append((prod, combined))

    scored.sort(key=lambda item: (item[1], float(item[0].rating)), reverse=True)
    return scored[:top_k]


def _split_compare_targets(query, products):
    """Identify 2-3 products specifically targeted for comparison."""
    parts = re.split(r'\b(?:vs\.?|versus|and|or|,)\b', query, flags=re.IGNORECASE)
    parts = [p.strip() for p in parts if len(p.strip()) >= 3]

    chosen = []
    seen_ids = set()
    if len(parts) >= 2:
        for part in parts:
            matches = _match_products_tfidf(part, products, top_k=2)
            for prod, score in matches:
                if score > 0.08 and prod.prod_id not in seen_ids:
                    chosen.append(prod)
                    seen_ids.add(prod.prod_id)
                    break

    if len(chosen) < 2:
        for prod, _ in _match_products_tfidf(query, products, top_k=3):
            if prod.prod_id not in seen_ids:
                chosen.append(prod)
                seen_ids.add(prod.prod_id)
            if len(chosen) >= 3:
                break

    return chosen[:3]


def _get_product_sentiment_note(product):
    stats = ProductReview.objects.filter(product=product).aggregate(
        total=Count('review_id'),
        avg_score=Avg('sentiment_score'),
    )
    total = stats['total'] or 0
    if total == 0:
        return None
    pos = ProductReview.objects.filter(
        product=product,
        sentiment_label=ProductReview.SENTIMENT_POSITIVE,
    ).count()
    pct = round((pos / total) * 100)
    return f'{pct}% positive across {total} verified customer reviews'


def _optional_llm_rephrase(user_query, deterministic_reply, products):
    """
    Optional grounded LLM response generator.
    Only activates if GEMINI_API_KEY is explicitly configured in environment;
    passes strictly verified DB records so prices/stock/specs are never invented.
    Returns (text, mode).
    """
    gemini_key = os.getenv('GEMINI_API_KEY', '').strip()
    if not gemini_key or not products:
        return deterministic_reply, 'DATABASE_NLP'

    catalog_facts = [
        {
            'name': p.name,
            'sku': p.sku,
            'category': p.category.name,
            'price': float(p.price),
            'stock': p.stock,
            'rating': float(p.rating),
            'description': p.description,
        }
        for p in products
    ]
    prompt = (
        "You are Veloce AI Shopping Assistant. Answer the customer's question concisely (2-3 sentences) "
        "using ONLY the verified JSON catalog facts below. Never invent products, prices, or stock counts.\n"
        f"Customer query: {user_query}\n"
        f"Verified catalog facts: {json.dumps(catalog_facts)}"
    )
    try:
        url = (
            'https://generativelanguage.googleapis.com/v1beta/models/'
            f'gemini-2.0-flash:generateContent?key={gemini_key}'
        )
        req = urllib.request.Request(
            url,
            data=json.dumps({'contents': [{'parts': [{'text': prompt}]}]}).encode('utf-8'),
            headers={'Content-Type': 'application/json'},
            method='POST',
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            payload = json.loads(resp.read().decode('utf-8'))
            text = payload['candidates'][0]['content']['parts'][0]['text'].strip()
            if text:
                return text, 'LLM_GROUNDED'
    except Exception:
        pass
    return deterministic_reply, 'DATABASE_NLP'


def _resolve_session(session_key, customer):
    """Resolve or create an AssistantSession safely scoped to customer when authenticated."""
    key = (session_key or '').strip() or f'sess-{uuid.uuid4().hex[:12]}'
    session = AssistantSession.objects.filter(session_key=key).first()
    if session:
        if customer and session.customer_id and session.customer_id != customer.cust_id:
            # Never share another customer's session history
            key = f'sess-{uuid.uuid4().hex[:12]}'
            session = AssistantSession.objects.create(session_key=key, customer=customer)
        elif customer and not session.customer_id:
            session.customer = customer
            session.save(update_fields=['customer'])
        return session

    return AssistantSession.objects.create(session_key=key, customer=customer)


def process_shopping_query(*, query, customer=None, session_key=None):
    """
    Process a customer's natural-language query using real Django catalog,
    pricing, stock, and review sentiment records.
    """
    clean_query = (query or '').strip()
    if not clean_query:
        raise ValueError('Please enter a message for the AI Shopping Assistant.')

    session = _resolve_session(session_key, customer)
    all_products = list(Product.objects.select_related('category').filter(is_active=True))
    categories = list(Category.objects.all())
    query_lower = clean_query.lower()

    AssistantMessage.objects.create(
        session=session,
        sender=AssistantMessage.SENDER_USER,
        content=clean_query,
    )

    last_assistant_msg = (
        session.messages.filter(sender=AssistantMessage.SENDER_ASSISTANT)
        .order_by('-created_at', '-message_id')
        .first()
    )
    previous_prod_ids = last_assistant_msg.referenced_products if last_assistant_msg else []
    previous_meta = last_assistant_msg.metadata if last_assistant_msg else {}
    previous_products = [p for p in all_products if p.prod_id in previous_prod_ids]

    # 1. Greeting / Help intent
    if re.fullmatch(r'(hi|hello|hey|help|start|what can you do\??)', query_lower.strip('!. ')):
        reply = (
            "Hello! I'm Veloce AI, your smart shopping assistant connected to our live product catalog. "
            "Ask me to recommend gear by budget (e.g., \"wireless headphones under $350\"), "
            "compare products (e.g., \"compare Aether Studio vs Pulse Pro\"), or check live stock and specs."
        )
        top_products = sorted(all_products, key=lambda p: (p.stock > 0, float(p.rating)), reverse=True)[:3]
        msg = AssistantMessage.objects.create(
            session=session,
            sender=AssistantMessage.SENDER_ASSISTANT,
            content=reply,
            intent='GREETING',
            referenced_products=[p.prod_id for p in top_products],
            metadata={'response_mode': 'DATABASE_NLP'},
        )
        return {
            'session_key': session.session_key,
            'message_id': msg.message_id,
            'intent': 'GREETING',
            'response_mode': 'DATABASE_NLP',
            'reply': reply,
            'products': ProductSerializer(top_products, many=True).data,
            'comparison': None,
        }

    # 2. Follow-up contextual queries referencing previous products
    is_followup_ref = any(
        ref in query_lower
        for ref in ['these', 'them', 'those', 'previous', 'first one', 'second one', 'cheaper one', 'any of those']
    )
    if is_followup_ref and previous_products:
        if any(w in query_lower for w in ['stock', 'available', 'availability']):
            lines = [
                f"**{p.name}**: {'In stock (' + str(p.stock) + ' units)' if p.stock > 0 else 'Out of stock'} at ${p.price:.2f}"
                for p in previous_products
            ]
            reply = "Here is the live stock status for the products we just discussed: " + "; ".join(lines) + "."
            msg = AssistantMessage.objects.create(
                session=session,
                sender=AssistantMessage.SENDER_ASSISTANT,
                content=reply,
                intent='FOLLOWUP_STOCK',
                referenced_products=[p.prod_id for p in previous_products],
                metadata={'response_mode': 'DATABASE_NLP'},
            )
            return {
                'session_key': session.session_key,
                'message_id': msg.message_id,
                'intent': 'FOLLOWUP_STOCK',
                'response_mode': 'DATABASE_NLP',
                'reply': reply,
                'products': ProductSerializer(previous_products, many=True).data,
                'comparison': None,
            }

        if 'first one' in query_lower or 'second one' in query_lower:
            idx = 1 if ('second one' in query_lower and len(previous_products) > 1) else 0
            target = previous_products[idx]
            sentiment_note = _get_product_sentiment_note(target)
            sentiment_clause = f" Shopper sentiment: {sentiment_note}." if sentiment_note else ""
            reply = (
                f"**{target.name}** (SKU: `{target.sku}`) is **${target.price:.2f}**, rated **{target.rating}/5.0**, "
                f"with **{target.stock} units** currently in stock. {target.description}{sentiment_clause}"
            )
            msg = AssistantMessage.objects.create(
                session=session,
                sender=AssistantMessage.SENDER_ASSISTANT,
                content=reply,
                intent='PRODUCT_QA',
                referenced_products=[target.prod_id],
                metadata={'response_mode': 'DATABASE_NLP'},
            )
            return {
                'session_key': session.session_key,
                'message_id': msg.message_id,
                'intent': 'PRODUCT_QA',
                'response_mode': 'DATABASE_NLP',
                'reply': reply,
                'products': ProductSerializer([target], many=True).data,
                'comparison': None,
            }

    # 3. Product Comparison intent
    is_compare = any(kw in query_lower for kw in ['compare', ' vs ', ' vs.', 'versus', 'difference between', 'better between'])
    if is_compare:
        if is_followup_ref and len(previous_products) >= 2:
            targets = previous_products[:3]
        else:
            targets = _split_compare_targets(clean_query, all_products)

        if len(targets) >= 2:
            comparison_rows = []
            for p in targets:
                comparison_rows.append({
                    'prod_id': p.prod_id,
                    'name': p.name,
                    'sku': p.sku,
                    'category': p.category.name,
                    'price': float(p.price),
                    'stock': p.stock,
                    'rating': float(p.rating),
                    'sentiment': _get_product_sentiment_note(p) or 'No reviews yet',
                    'summary': p.description,
                })

            best_value = min(targets, key=lambda x: float(x.price))
            highest_rated = max(targets, key=lambda x: float(x.rating))
            reply = (
                f"Here is a live side-by-side comparison of {' vs. '.join(p.name for p in targets)}. "
                f"**{best_value.name}** is the most budget-friendly at ${best_value.price:.2f}, "
                f"while **{highest_rated.name}** leads in customer rating ({highest_rated.rating}/5.0)."
            )
            reply, resp_mode = _optional_llm_rephrase(clean_query, reply, targets)
            msg = AssistantMessage.objects.create(
                session=session,
                sender=AssistantMessage.SENDER_ASSISTANT,
                content=reply,
                intent='COMPARE',
                referenced_products=[p.prod_id for p in targets],
                metadata={'comparison': comparison_rows, 'response_mode': resp_mode},
            )
            return {
                'session_key': session.session_key,
                'message_id': msg.message_id,
                'intent': 'COMPARE',
                'response_mode': resp_mode,
                'reply': reply,
                'products': ProductSerializer(targets, many=True).data,
                'comparison': comparison_rows,
            }

    # 4. Direct Product Q&A (stock, price, SKU, specs, reviews)
    is_qa = any(
        kw in query_lower
        for kw in ['in stock', 'stock', 'available', 'availability', 'how much', 'price of', 'cost of', 'sku', 'tell me about', 'details', 'reviews for']
    )
    ranked_all = _match_products_tfidf(clean_query, all_products, top_k=4)
    if is_qa and ranked_all and ranked_all[0][1] >= 0.16:
        target = ranked_all[0][0]
        stock_text = (
            f"currently **in stock ({target.stock} units available)**"
            if target.stock > 0
            else "**currently out of stock**"
        )
        sentiment_note = _get_product_sentiment_note(target)
        sentiment_clause = f" Shopper sentiment: {sentiment_note}." if sentiment_note else ""
        reply = (
            f"**{target.name}** (SKU: `{target.sku}`, {target.category.name}) is priced at "
            f"**${target.price:.2f}**, rated **{target.rating}/5.0**, and is {stock_text}. "
            f"{target.description}{sentiment_clause}"
        )
        reply, resp_mode = _optional_llm_rephrase(clean_query, reply, [target])
        msg = AssistantMessage.objects.create(
            session=session,
            sender=AssistantMessage.SENDER_ASSISTANT,
            content=reply,
            intent='PRODUCT_QA',
            referenced_products=[target.prod_id],
            metadata={'response_mode': resp_mode},
        )
        return {
            'session_key': session.session_key,
            'message_id': msg.message_id,
            'intent': 'PRODUCT_QA',
            'response_mode': resp_mode,
            'reply': reply,
            'products': ProductSerializer([target], many=True).data,
            'comparison': None,
        }

    # 5. Irrelevant / non-shopping query detection before recommending products
    query_tokens = set(re.findall(r'[a-z0-9]+', query_lower))
    min_price, max_price = _extract_budget(query_lower)
    cat_ids = _detect_category_filter(query_lower, categories)
    has_shopping_signal = bool(query_tokens & SHOPPING_INTENT_KEYWORDS) or min_price is not None or max_price is not None or bool(cat_ids)
    top_tfidf_score = ranked_all[0][1] if ranked_all else 0.0

    if not has_shopping_signal and top_tfidf_score < 0.08:
        reply = (
            "I'm specialized in helping you shop **Veloce's live product catalog**—including finding gear "
            "by budget, checking stock availability, and comparing products side by side. "
            "Try asking something like *\"wireless headphones under $350\"* or *\"compare Aether Studio vs Pulse Pro\"*."
        )
        msg = AssistantMessage.objects.create(
            session=session,
            sender=AssistantMessage.SENDER_ASSISTANT,
            content=reply,
            intent='OUT_OF_SCOPE',
            referenced_products=[],
            metadata={'response_mode': 'DATABASE_NLP'},
        )
        return {
            'session_key': session.session_key,
            'message_id': msg.message_id,
            'intent': 'OUT_OF_SCOPE',
            'response_mode': 'DATABASE_NLP',
            'reply': reply,
            'products': [],
            'comparison': None,
        }

    # 6. Budget + Category + Follow-up Refinement Product Recommendation
    # Inherit category context on follow-up budget refinements like "cheaper instead" or "under $150"
    if not cat_ids and any(w in query_lower for w in ['instead', 'cheaper', 'lower', 'higher']) and previous_meta.get('category_ids'):
        cat_ids = previous_meta.get('category_ids', [])
    if max_price is None and 'cheaper' in query_lower and previous_products:
        prev_min_price = min(float(p.price) for p in previous_products)
        max_price = max(10.0, prev_min_price - 1.0)

    candidates = [p for p in all_products if p.stock > 0]
    if min_price is not None:
        candidates = [p for p in candidates if float(p.price) >= min_price]
    if max_price is not None:
        candidates = [p for p in candidates if float(p.price) <= max_price]
    if cat_ids and not any(w in query_lower for w in ['everything', 'all']):
        cat_filtered = [p for p in candidates if p.category_id in cat_ids]
        if cat_filtered:
            candidates = cat_filtered

    if not candidates:
        fallback_ranked = _match_products_tfidf(clean_query, [p for p in all_products if p.stock > 0], top_k=3)
        fallback_prods = [p for p, _ in fallback_ranked]
        budget_desc = f" under ${max_price:.0f}" if max_price is not None else ""
        reply = (
            f"I couldn't find in-stock products matching your exact filter{budget_desc}. "
            "Here are the closest in-stock alternatives from our catalog:"
        )
        msg = AssistantMessage.objects.create(
            session=session,
            sender=AssistantMessage.SENDER_ASSISTANT,
            content=reply,
            intent='RECOMMEND_FALLBACK',
            referenced_products=[p.prod_id for p in fallback_prods],
            metadata={'response_mode': 'DATABASE_NLP', 'category_ids': cat_ids},
        )
        return {
            'session_key': session.session_key,
            'message_id': msg.message_id,
            'intent': 'RECOMMEND_FALLBACK',
            'response_mode': 'DATABASE_NLP',
            'reply': reply,
            'products': ProductSerializer(fallback_prods, many=True).data,
            'comparison': None,
        }

    wants_cheapest = any(w in query_lower for w in ['cheap', 'cheaper', 'cheapest', 'affordable', 'lowest price', 'budget'])
    wants_best = any(w in query_lower for w in ['best', 'top', 'premium', 'highest rated'])

    ranked_candidates = _match_products_tfidf(clean_query, candidates, top_k=min(8, len(candidates)))
    meaningful = [p for p, score in ranked_candidates if score > 0.04]
    selected = meaningful[:4] if meaningful else [p for p, _ in ranked_candidates[:4]]

    if wants_cheapest:
        selected = sorted(selected, key=lambda p: float(p.price))[:4]
    elif wants_best:
        selected = sorted(selected, key=lambda p: (float(p.rating), -float(p.price)), reverse=True)[:4]

    budget_clause = ""
    if max_price is not None and min_price is not None:
        budget_clause = f" between ${min_price:.0f} and ${max_price:.0f}"
    elif max_price is not None:
        budget_clause = f" under ${max_price:.0f}"
    elif min_price is not None:
        budget_clause = f" above ${min_price:.0f}"

    reply = (
        f"Based on our live catalog{budget_clause}, I found **{len(selected)} in-stock option(s)** "
        f"matching your preferences. Top pick: **{selected[0].name}** at **${selected[0].price:.2f}** "
        f"({selected[0].stock} units in stock, rated {selected[0].rating}/5.0)."
    )
    reply, resp_mode = _optional_llm_rephrase(clean_query, reply, selected)

    msg = AssistantMessage.objects.create(
        session=session,
        sender=AssistantMessage.SENDER_ASSISTANT,
        content=reply,
        intent='RECOMMEND',
        referenced_products=[p.prod_id for p in selected],
        metadata={'response_mode': resp_mode, 'category_ids': cat_ids},
    )
    return {
        'session_key': session.session_key,
        'message_id': msg.message_id,
        'intent': 'RECOMMEND',
        'response_mode': resp_mode,
        'reply': reply,
        'products': ProductSerializer(selected, many=True).data,
        'comparison': None,
    }
