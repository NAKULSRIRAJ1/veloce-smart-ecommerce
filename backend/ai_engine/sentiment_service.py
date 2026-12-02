from collections import Counter, defaultdict
from functools import lru_cache
import re
from django.db.models import Avg, Count, Q
from django.db.models.functions import TruncMonth
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from .models import ProductReview


# Balanced domain-specific e-commerce training corpus for the NLP classifier
TRAINING_CORPUS = [
    # POSITIVE
    ("Amazing build quality and crystal clear audio performance, worth every penny.", "POSITIVE"),
    ("Super fast delivery, premium packaging, and works flawlessly right out of the box.", "POSITIVE"),
    ("Best purchase I made this year, battery life easily lasts all week.", "POSITIVE"),
    ("Ergonomic, comfortable, and noticeably boosts my daily desk productivity.", "POSITIVE"),
    ("Stunning 4K display accuracy and solid aluminum stand. Highly recommended!", "POSITIVE"),
    ("Noise cancellation blocks out office chatter completely. Love these headphones.", "POSITIVE"),
    ("Sleek minimalist design, whisper quiet operation, and reliable Wi-Fi connection.", "POSITIVE"),
    ("Great value for the price, exceeds expectations in every category.", "POSITIVE"),
    ("Tactile switches feel incredible for long coding sessions. Five stars.", "POSITIVE"),
    ("Compact, sturdy, and charges my laptop and phone at full speed.", "POSITIVE"),
    ("Sharp autofocus and gorgeous colors straight out of camera.", "POSITIVE"),
    ("Lightweight and waterproof, perfect for daily runs and travel.", "POSITIVE"),
    ("Very happy with the craftsmanship and responsive customer experience.", "POSITIVE"),
    ("Excellent soundstage and deep balanced bass without distortion.", "POSITIVE"),
    ("Easy setup in two minutes and rock-solid Bluetooth pairing.", "POSITIVE"),
    ("Looks even better in person, sturdy zippers and smart compartments.", "POSITIVE"),
    ("Really impressed by the thermal control and fast boiling time.", "POSITIVE"),
    ("Bright accurate colors and zero eye strain during late night work.", "POSITIVE"),
    ("Smooth stabilization and intuitive controls, ideal for travel vlogs.", "POSITIVE"),
    ("Fantastic upgrade over my older model, totally satisfied.", "POSITIVE"),

    # NEGATIVE (including explicit negations)
    ("Terrible battery life, dies after two hours and takes forever to charge.", "NEGATIVE"),
    ("Stopped working after one week. Very disappointed with the poor durability.", "NEGATIVE"),
    ("Bluetooth keeps disconnecting randomly and microphone sounds muffled.", "NEGATIVE"),
    ("Arrived with scratched casing and damaged packaging, feels cheap for the price.", "NEGATIVE"),
    ("Overheats quickly under load and fan noise is unbearably loud.", "NEGATIVE"),
    ("Not worth the money at all, overpriced and lacks basic features.", "NEGATIVE"),
    ("Uncomfortable fit after thirty minutes and headband feels flimsy.", "NEGATIVE"),
    ("Setup app crashes constantly and fails to connect to Wi-Fi.", "NEGATIVE"),
    ("Buttons feel mushy and unresponsive, definitely returning this item.", "NEGATIVE"),
    ("Poor customer experience, slow shipping and defective unit on arrival.", "NEGATIVE"),
    ("Screen has dead pixels and noticeable backlight bleed in dark rooms.", "NEGATIVE"),
    ("Not good at all, sensor accuracy is completely unreliable.", "NEGATIVE"),
    ("Weak suction and noisy motor, does not perform as advertised.", "NEGATIVE"),
    ("Plastic hinge cracked within days of gentle normal use.", "NEGATIVE"),
    ("Horrible latency and constant audio dropouts during video calls.", "NEGATIVE"),
    ("Disappointed because the description promised lossless audio and it lags.", "NEGATIVE"),
    ("Heavy, bulky, and awkward to carry despite being marketed as portable.", "NEGATIVE"),
    ("Charging port became loose and stopped recognizing cables.", "NEGATIVE"),
    ("Fails to hold temperature steady and leaks slightly from the lid.", "NEGATIVE"),
    ("Waste of money, would not recommend to anyone.", "NEGATIVE"),
    ("Never works properly, bad quality and not reliable.", "NEGATIVE"),
    ("Really bad experience, broken out of the box and not functional.", "NEGATIVE"),

    # NEUTRAL
    ("It works fine for basic everyday use, nothing extraordinary.", "NEUTRAL"),
    ("Decent product overall, meets expectations but feels slightly pricey.", "NEUTRAL"),
    ("Average build quality; does the job okay though setup took some time.", "NEUTRAL"),
    ("Sound is acceptable for podcasts, not amazing for critical listening.", "NEUTRAL"),
    ("Good design on the outside, though battery life is just moderate.", "NEUTRAL"),
    ("Arrived on time and functions as described, fairly standard features.", "NEUTRAL"),
    ("Mixed feelings: screen is crisp but stand lacks height adjustment.", "NEUTRAL"),
    ("Works as intended, neither impressive nor disappointing.", "NEUTRAL"),
    ("Solid enough for casual use, wish the cable were a bit longer.", "NEUTRAL"),
    ("Okay performance for the price tier, a couple minor quirks.", "NEUTRAL"),
    ("Fine backup charger, gets slightly warm but charges steadily.", "NEUTRAL"),
    ("Not bad, gets the basics right even if software feels dated.", "NEUTRAL"),
    ("Acceptable weight and size, though pockets are tighter than expected.", "NEUTRAL"),
    ("Performs adequately on flat surfaces, struggles slightly on glass.", "NEUTRAL"),
    ("Reasonable quality overall, pretty standard compared to alternatives.", "NEUTRAL"),
]

COMPLAINT_TOPICS = {
    'Battery & Charging': ['battery', 'charge', 'charging', 'drain', 'dies', 'power', 'adapter', 'port'],
    'Connectivity & Software': ['bluetooth', 'wifi', 'wi-fi', 'disconnect', 'pairing', 'app', 'crash', 'lag', 'latency', 'sync'],
    'Build Quality & Durability': ['cheap', 'plastic', 'broke', 'cracked', 'flimsy', 'scratch', 'damaged', 'defective', 'loose', 'hinge'],
    'Performance & Noise': ['noise', 'noisy', 'loud', 'overheat', 'warm', 'slow', 'weak', 'muffled', 'unresponsive', 'inaccurate'],
    'Pricing & Value': ['overpriced', 'pricey', 'expensive', 'waste', 'worth'],
    'Comfort & Ergonomics': ['heavy', 'bulky', 'uncomfortable', 'tight', 'fit', 'awkward'],
}


@lru_cache(maxsize=1)
def _get_sentiment_pipeline():
    texts = [t for t, _ in TRAINING_CORPUS]
    labels = [lbl for _, lbl in TRAINING_CORPUS]
    pipeline = Pipeline([
        ('tfidf', TfidfVectorizer(ngram_range=(1, 2), stop_words='english', sublinear_tf=True)),
        ('clf', LogisticRegression(max_iter=1000, C=2.2)),
    ])
    pipeline.fit(texts, labels)
    return pipeline


def _extract_key_phrases(text, max_phrases=4):
    tokens = re.findall(r'[a-zA-Z]{3,}', text.lower())
    stopwords = {
        'the', 'and', 'for', 'this', 'that', 'with', 'was', 'are', 'but', 'have',
        'has', 'had', 'not', 'very', 'from', 'they', 'been', 'into', 'out', 'all',
        'just', 'more', 'than', 'when', 'what', 'there', 'their', 'about', 'after',
        'really', 'quite', 'product', 'item', 'bought', 'purchase',
    }
    filtered = [t for t in tokens if t not in stopwords]
    counts = Counter(filtered)
    return [word for word, _ in counts.most_common(max_phrases)]


def classify_review_sentiment(text, rating=None):
    """
    Classify review text into POSITIVE, NEUTRAL, or NEGATIVE using TF-IDF + Logistic Regression.
    Handles empty, very short, and malformed/punctuation-only text safely.
    Limitation: lightweight domain-trained linear classifier; complex sarcasm or
    mixed multi-sentence nuance may have lower confidence than a full LLM.
    """
    clean_text = (text or '').strip()
    alpha_tokens = re.findall(r'[a-zA-Z]{2,}', clean_text)

    if not clean_text or len(alpha_tokens) == 0:
        return {
            'sentiment_label': ProductReview.SENTIMENT_NEUTRAL,
            'sentiment_score': 0.0,
            'confidence': 0.35,
            'key_phrases': [],
            'analysis_note': 'Insufficient alphabetic text for confident classification; defaulted to neutral.',
        }

    # Handle very short reviews (1-2 tokens) with explicit negation & lexicon safety
    negation_hits = bool(re.search(r'\b(?:not|never|no|hardly|barely)\s+(?:good|great|worth|working|reliable|happy|recommended)\b', clean_text.lower()))
    pipeline = _get_sentiment_pipeline()
    probs = pipeline.predict_proba([clean_text])[0]
    classes = list(pipeline.classes_)
    prob_map = {cls: float(prob) for cls, prob in zip(classes, probs)}

    p_pos = prob_map.get('POSITIVE', 0.0)
    p_neg = prob_map.get('NEGATIVE', 0.0)
    p_neu = prob_map.get('NEUTRAL', 0.0)

    if negation_hits:
        p_neg = min(0.95, p_neg + 0.30)
        p_pos = max(0.02, p_pos - 0.20)

    # Subtle calibration when numeric star rating strongly clarifies ambiguous text
    if rating is not None:
        if rating <= 2 and p_neg >= 0.22:
            p_neg = min(0.95, p_neg + 0.15)
        elif rating >= 4 and p_pos >= 0.22:
            p_pos = min(0.95, p_pos + 0.15)

    total = p_pos + p_neg + p_neu
    if total > 0:
        p_pos, p_neg, p_neu = p_pos / total, p_neg / total, p_neu / total

    score = round(p_pos - p_neg, 4)
    if p_pos >= p_neg and p_pos >= p_neu and score >= 0.12:
        label = ProductReview.SENTIMENT_POSITIVE
        conf = p_pos
    elif p_neg >= p_pos and p_neg >= p_neu and score <= -0.12:
        label = ProductReview.SENTIMENT_NEGATIVE
        conf = p_neg
    else:
        label = ProductReview.SENTIMENT_NEUTRAL
        conf = max(p_neu, 1.0 - abs(score))

    if len(alpha_tokens) < 3:
        conf = min(conf, 0.62)

    return {
        'sentiment_label': label,
        'sentiment_score': score,
        'confidence': round(float(conf), 4),
        'key_phrases': _extract_key_phrases(clean_text),
        'analysis_note': (
            'Short review text analyzed with calibrated confidence.'
            if len(alpha_tokens) < 3
            else 'Classified via TF-IDF + Logistic Regression NLP pipeline.'
        ),
    }


def _summarize_topic_clusters(reviews_qs):
    """Extract top TF-IDF phrases and topic complaint counts from negative reviews."""
    neg_reviews = list(reviews_qs.filter(sentiment_label=ProductReview.SENTIMENT_NEGATIVE))
    if not neg_reviews:
        return [], []

    topic_hits = defaultdict(list)
    for rev in neg_reviews:
        text_lower = f'{rev.title} {rev.comment}'.lower()
        matched_any = False
        for topic, keywords in COMPLAINT_TOPICS.items():
            if any(kw in text_lower for kw in keywords):
                topic_hits[topic].append(rev)
                matched_any = True
        if not matched_any:
            topic_hits['General Dissatisfaction'].append(rev)

    complaint_summary = []
    for topic, revs in sorted(topic_hits.items(), key=lambda x: len(x[1]), reverse=True):
        affected_products = list({r.product.name for r in revs})[:3]
        complaint_summary.append({
            'topic': topic,
            'count': len(revs),
            'share_pct': round((len(revs) / len(neg_reviews)) * 100, 1),
            'sample_quote': revs[0].comment[:160],
            'affected_products': affected_products,
        })

    # Extract top TF-IDF n-grams across negative reviews
    neg_texts = [f'{r.title} {r.comment}' for r in neg_reviews]
    vec = TfidfVectorizer(stop_words='english', ngram_range=(1, 2), max_features=12)
    mat = vec.fit_transform(neg_texts)
    scores = mat.sum(axis=0).A1
    vocab = vec.get_feature_names_out()
    top_terms = [
        {'term': vocab[i], 'weight': round(float(scores[i]), 3)}
        for i in scores.argsort()[::-1][:8]
    ]

    return complaint_summary, top_terms


def get_sentiment_analytics():
    """Generate comprehensive NLP sentiment analytics from stored ProductReview rows."""
    reviews_qs = ProductReview.objects.select_related('product', 'customer')
    total = reviews_qs.count()

    if total == 0:
        return {
            'summary': {
                'total_reviews': 0,
                'positive_count': 0,
                'neutral_count': 0,
                'negative_count': 0,
                'satisfaction_rate': 0.0,
                'avg_sentiment_score': 0.0,
                'avg_star_rating': 0.0,
            },
            'distribution': [],
            'monthly_trends': [],
            'complaint_topics': [],
            'negative_keywords': [],
            'positive_highlights': [],
            'product_sentiment': [],
            'recent_reviews': [],
        }

    counts = reviews_qs.aggregate(
        pos=Count('review_id', filter=Q(sentiment_label=ProductReview.SENTIMENT_POSITIVE)),
        neu=Count('review_id', filter=Q(sentiment_label=ProductReview.SENTIMENT_NEUTRAL)),
        neg=Count('review_id', filter=Q(sentiment_label=ProductReview.SENTIMENT_NEGATIVE)),
        avg_score=Avg('sentiment_score'),
        avg_rating=Avg('rating'),
    )
    pos = counts['pos'] or 0
    neu = counts['neu'] or 0
    neg = counts['neg'] or 0
    satisfaction_rate = round((pos / total) * 100, 1)

    distribution = [
        {'sentiment': 'POSITIVE', 'count': pos, 'percentage': round((pos / total) * 100, 1)},
        {'sentiment': 'NEUTRAL', 'count': neu, 'percentage': round((neu / total) * 100, 1)},
        {'sentiment': 'NEGATIVE', 'count': neg, 'percentage': round((neg / total) * 100, 1)},
    ]

    monthly_raw = (
        reviews_qs.annotate(month=TruncMonth('created_at'))
        .values('month')
        .annotate(
            total=Count('review_id'),
            positive=Count('review_id', filter=Q(sentiment_label=ProductReview.SENTIMENT_POSITIVE)),
            neutral=Count('review_id', filter=Q(sentiment_label=ProductReview.SENTIMENT_NEUTRAL)),
            negative=Count('review_id', filter=Q(sentiment_label=ProductReview.SENTIMENT_NEGATIVE)),
            avg_score=Avg('sentiment_score'),
        )
        .order_by('month')
    )
    monthly_trends = [
        {
            'month': row['month'].strftime('%Y-%m'),
            'label': row['month'].strftime('%b %Y'),
            'positive': row['positive'],
            'neutral': row['neutral'],
            'negative': row['negative'],
            'satisfaction_pct': round((row['positive'] / row['total']) * 100, 1) if row['total'] else 0.0,
            'avg_score': round(float(row['avg_score'] or 0.0), 3),
        }
        for row in monthly_raw
        if row['month']
    ]

    complaint_topics, negative_keywords = _summarize_topic_clusters(reviews_qs)

    pos_reviews = list(reviews_qs.filter(sentiment_label=ProductReview.SENTIMENT_POSITIVE))
    positive_highlights = []
    if pos_reviews:
        pos_texts = [f'{r.title} {r.comment}' for r in pos_reviews]
        pvec = TfidfVectorizer(stop_words='english', ngram_range=(1, 2), max_features=10)
        pmat = pvec.fit_transform(pos_texts)
        pscores = pmat.sum(axis=0).A1
        pvocab = pvec.get_feature_names_out()
        positive_highlights = [
            {'term': pvocab[i], 'weight': round(float(pscores[i]), 3)}
            for i in pscores.argsort()[::-1][:6]
        ]

    product_sentiment_raw = (
        reviews_qs.values('product_id', 'product__name', 'product__sku', 'product__category__name')
        .annotate(
            review_count=Count('review_id'),
            positive_count=Count('review_id', filter=Q(sentiment_label=ProductReview.SENTIMENT_POSITIVE)),
            negative_count=Count('review_id', filter=Q(sentiment_label=ProductReview.SENTIMENT_NEGATIVE)),
            avg_score=Avg('sentiment_score'),
            avg_rating=Avg('rating'),
        )
        .order_by('-review_count', '-avg_score')[:12]
    )
    product_sentiment = [
        {
            'prod_id': r['product_id'],
            'name': r['product__name'],
            'sku': r['product__sku'],
            'category': r['product__category__name'],
            'review_count': r['review_count'],
            'positive_count': r['positive_count'],
            'negative_count': r['negative_count'],
            'avg_score': round(float(r['avg_score'] or 0), 3),
            'avg_rating': round(float(r['avg_rating'] or 0), 2),
        }
        for r in product_sentiment_raw
    ]

    return {
        'summary': {
            'total_reviews': total,
            'positive_count': pos,
            'neutral_count': neu,
            'negative_count': neg,
            'satisfaction_rate': satisfaction_rate,
            'avg_sentiment_score': round(float(counts['avg_score'] or 0.0), 3),
            'avg_star_rating': round(float(counts['avg_rating'] or 0.0), 2),
        },
        'model_info': {
            'architecture': 'TF-IDF (1-2 grams) + Logistic Regression + Negation Calibration',
            'limitations': 'Lightweight supervised linear NLP model trained on curated domain review patterns; nuanced sarcasm or highly idiomatic mixed paragraphs may carry moderate confidence.',
        },
        'distribution': distribution,
        'monthly_trends': monthly_trends,
        'complaint_topics': complaint_topics,
        'negative_keywords': negative_keywords,
        'positive_highlights': positive_highlights,
        'product_sentiment': product_sentiment,
        'recent_reviews': list(reviews_qs[:20]),
    }
