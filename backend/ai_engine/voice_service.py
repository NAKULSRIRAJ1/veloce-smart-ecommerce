import json
import os
import re
import urllib.request
import uuid

from django.db.models import Avg, Count

from orders.models import Order
from products.models import Product
from products.serializers import ProductSerializer
from .assistant_service import process_shopping_query
from .insights_service import (
    _extract_technical_specs,
    _match_complementary_score,
    generate_customer_ai_insights,
)
from .models import AssistantMessage, AssistantSession, ProductReview

SUPPORTED_LANGUAGES = {'en', 'hi', 'te'}

LANGUAGE_META = {
    'en': {'label': 'English', 'native_label': 'English', 'bcp47': 'en-IN'},
    'hi': {'label': 'Hindi', 'native_label': 'हिन्दी', 'bcp47': 'hi-IN'},
    'te': {'label': 'Telugu', 'native_label': 'తెలుగు', 'bcp47': 'te-IN'},
}

SPEC_LABELS_I18N = {
    'Processor': {'en': 'Processor', 'hi': 'प्रोसेसर', 'te': 'ప్రాసెసర్'},
    'Memory': {'en': 'Memory (RAM)', 'hi': 'मेमोरी (RAM)', 'te': 'మెమరీ (RAM)'},
    'Storage': {'en': 'Storage', 'hi': 'स्टोरेज', 'te': 'స్టోరేజ్'},
    'Graphics': {'en': 'Graphics', 'hi': 'ग्राफिक्स', 'te': 'గ్రాఫिक्स'},
    'Display': {'en': 'Screen & Display', 'hi': 'स्क्रीन क्वालिटी', 'te': 'స్క్రీన్'},
    'Battery & Ports': {'en': 'Battery & Ports', 'hi': 'बैटरी और पोर्ट्स', 'te': 'బ్యాటరీ మరియు పోర్ట్‌లు'},
    'Battery Life': {'en': 'Battery Life', 'hi': 'बैटरी बैकअप', 'te': 'బ్యాటరీ సమయం'},
    'Driver': {'en': 'Sound Driver', 'hi': 'साउंड ड्राइवर', 'te': 'సౌండ్ డ్రైవర్'},
    'Connectivity': {'en': 'Connections', 'hi': 'कनेक्शन', 'te': 'కనెక్షన్లు'},
    'Weight': {'en': 'Weight', 'hi': 'वज़न', 'te': 'బరువు'},
    'Sensor': {'en': 'Sensor', 'hi': 'सेंसर', 'te': 'సెన్సార్'},
    'Sensors': {'en': 'Health & GPS Sensors', 'hi': 'हेल्थ और जीपीएस सेंसर', 'te': 'హెల్త్ మరియు GPS సెన్సార్లు'},
    'Total Output': {'en': 'Charging Power', 'hi': 'चार्जिंग पावर', 'te': 'ఛార్జింగ్ శక్తి'},
    'Laptop Vault': {'en': 'Laptop Pocket', 'hi': 'लैपटॉप पॉकेट', 'te': 'ల్యాప్‌టాప్ పాకెట్'},
}

# Multilingual product concept mapping for spoken Telugu / Hindi / transliterated voice searches
MULTILINGUAL_SEARCH_MAP = {
    'ల్యాప్‌టాప్': 'laptop',
    'ల్యాప్టాప్': 'laptop',
    'लैपटॉप': 'laptop',
    'laptops': 'laptop',
    'హెడ్‌ఫోన్': 'headphones',
    'హెడ్ఫోన్': 'headphones',
    'హెడ్‌ఫోన్లు': 'headphones',
    'ఇయర్‌బడ్స్': 'earbuds',
    'हेडफोन': 'headphones',
    'ईयरबड्स': 'earbuds',
    'मॉनिटर': 'monitor',
    'మానిటర్': 'monitor',
    'మౌస్': 'mouse',
    'माउस': 'mouse',
    'కీబోర్డ్': 'keyboard',
    'कीबोर्ड': 'keyboard',
    'కెమెరా': 'camera',
    'कैमरा': 'camera',
    'స్మార్ట్‌వాచ్': 'smartwatch',
    'వాచ్': 'watch',
    'स्मार्टवॉच': 'smartwatch',
    'घड़ी': 'watch',
    'బ్యాగ్': 'backpack',
    'बैग': 'backpack',
    'ఛార్జర్': 'charger',
    'चार्जर': 'charger',
    'స్పీకర్': 'speaker',
    'स्पीकर': 'speaker',
    'మైక్రోఫోన్': 'microphone',
    'माइक': 'microphone',
    'మొబైల్': 'smartphone',
    'ఫోన్లు': 'smartphone',
    'ఫోన్': 'smartphone',
    'मोबाइल': 'smartphone',
    'फोन': 'smartphone',
    'ఎయిర్ ప్యూరిఫయర్': 'purifier',
    'ల్యాంప్': 'lamp',
    'ట్రైపాడ్': 'tripod',
}

FRIENDLY_ERRORS = {
    'en': "Sorry, that information isn't available right now. Please try again in a moment.",
    'hi': 'माफ़ कीजिए, अभी यह जानकारी उपलब्ध नहीं है। कृपया थोड़ी देर बाद फिर से कोशिश करें।',
    'te': 'క్షమించండి, ప్రస్తుతం ఈ సమాచారం అందుబాటులో లేదు. దయచేసి మళ్లీ ప్రయత్నించండి.',
}


def normalize_language(lang):
    code = (lang or 'en').strip().lower()[:2]
    return code if code in SUPPORTED_LANGUAGES else 'en'


def detect_language_from_text(text, fallback='en'):
    raw = text or ''
    if re.search(r'[\u0C00-\u0C7F]', raw):
        return 'te'
    if re.search(r'[\u0900-\u097F]', raw):
        return 'hi'
    lower = raw.lower()
    if 'telugu' in lower or 'తెలుగు' in lower:
        return 'te'
    if 'hindi' in lower or 'हिन्दी' in lower or 'हिंदी' in lower:
        return 'hi'
    return normalize_language(fallback)


def get_friendly_error(language='en'):
    return FRIENDLY_ERRORS.get(normalize_language(language), FRIENDLY_ERRORS['en'])


def _call_gemini_grounded(*, system_instruction, verified_payload, timeout=5):
    """
    Use existing GEMINI_API_KEY configuration securely on the backend to convert
    verified database records into warm, simple spoken Telugu, Hindi, or English.
    Returns synthesized text or None if unavailable/offline.
    """
    gemini_key = os.getenv('GEMINI_API_KEY', '').strip()
    if not gemini_key:
        return None

    full_prompt = (
        f'{system_instruction}\n\n'
        'STRICT RULES:\n'
        '1. Use ONLY the verified JSON facts below. Never invent products, specs, prices, discounts, or stock counts.\n'
        '2. Speak like a warm, helpful human shopping guide for someone who may be new to online shopping.\n'
        '3. Avoid technical developer words (do not say SKU codes unless asked, JSON, database, HTTP, API).\n'
        '4. Output clean plain spoken sentences only (no markdown asterisks **, no bullet lists, no emojis).\n\n'
        f'VERIFIED FACTS JSON:\n{json.dumps(verified_payload, ensure_ascii=False)}'
    )
    try:
        url = (
            'https://generativelanguage.googleapis.com/v1beta/models/'
            f'gemini-2.0-flash:generateContent?key={gemini_key}'
        )
        req = urllib.request.Request(
            url,
            data=json.dumps({'contents': [{'parts': [{'text': full_prompt}]}]}).encode('utf-8'),
            headers={'Content-Type': 'application/json'},
            method='POST',
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = json.loads(resp.read().decode('utf-8'))
            text = payload['candidates'][0]['content']['parts'][0]['text'].strip()
            # Clean any accidental markdown asterisks/backticks for smoother TTS
            text = re.sub(r'[*`#_]+', '', text).strip()
            return text or None
    except Exception:
        return None


def _strip_for_speech(text):
    clean = re.sub(r'[*`#_~]+', '', text or '')
    clean = re.sub(r'\s+', ' ', clean).strip()
    return clean


def _format_specs_spoken(specs_dict, language):
    if not specs_dict:
        return ''
    parts = []
    for k, v in list(specs_dict.items())[:5]:
        localized_key = SPEC_LABELS_I18N.get(k, {}).get(language, k)
        parts.append(f'{localized_key}: {v}')
    return '; '.join(parts)


def _friendly_stock_phrase(stock, language):
    if stock <= 0:
        return {
            'en': 'This item is currently out of stock.',
            'hi': 'यह सामान अभी उपलब्ध नहीं है, स्टॉक खत्म हो गया है।',
            'te': 'ఈ వస్తువు ప్రస్తుతం స్టాక్‌లో లేదు.',
        }[language]
    if stock <= 10:
        return {
            'en': f'Only {stock} units are left in stock.',
            'hi': f'सिर्फ {stock} पीस बचे हैं।',
            'te': f'ఇప్పుడు కేవలం {stock} మాత్రమే అందుబాటులో ఉన్నాయి.',
        }[language]
    return {
        'en': f'It is in stock with {stock} available.',
        'hi': f'यह अभी उपलब्ध है, {stock} पीस स्टॉक में हैं।',
        'te': f'ఇది ప్రస్తుతం స్టాక్‌లో ఉంది, {stock} అందుబాటులో ఉన్నాయి.',
    }[language]


def build_voice_product_explanation(product, language='en'):
    """Generate a simple, clear, friendly spoken explanation of a product from actual DB records."""
    lang = normalize_language(language)
    tech_specs = _extract_technical_specs(product)
    specs_full = dict(product.specifications or {})
    best_for = specs_full.get('Best For') or ''
    things_to_know = specs_full.get('Things To Know') or ''
    care_tip = specs_full.get('Care & Usage Tips') or ''
    discount = float(product.discount_percent or 0)
    price = float(product.price)

    review_stats = ProductReview.objects.filter(product=product).aggregate(
        total=Count('review_id'),
        avg_score=Avg('sentiment_score'),
    )
    review_count = review_stats['total'] or 0

    # Find up to 2 compatible in-stock accessories
    accessories = []
    for cand in Product.objects.filter(is_active=True, stock__gt=0).select_related('category').exclude(pk=product.pk):
        score, _ = _match_complementary_score(product, cand)
        if score > 0:
            accessories.append((score, cand))
    accessories.sort(key=lambda x: (-x[0], -float(x[1].rating or 0)))
    top_accessories = [c for _, c in accessories[:2]]

    facts = {
        'name': product.name,
        'brand': product.brand or '',
        'category': product.category.name if product.category_id else '',
        'price_usd': price,
        'discount_percent': discount,
        'stock': int(product.stock),
        'rating_out_of_5': float(product.rating or 4.5),
        'description': product.description,
        'specifications': tech_specs,
        'suitable_for': best_for,
        'important_things_to_know': things_to_know,
        'care_tips': care_tip,
        'warranty': product.warranty_info or '',
        'review_count': review_count,
        'compatible_accessories': [{'name': a.name, 'price_usd': float(a.price)} for a in top_accessories],
    }

    lang_instruction = {
        'en': 'Write 4 to 6 short, warm, beginner-friendly English sentences explaining what this product is, its key hardware/features, price and discount, who it suits best, and warranty.',
        'hi': '4 से 6 छोटे, आसान और दोस्ताना हिन्दी वाक्यों (देवनागरी लिपि में) में बताएं कि यह प्रोडक्ट क्या है, इसके मुख्य फीचर्स (जैसे प्रोसेसर, मेमोरी, बैटरी, स्क्रीन), कीमत, छूट, यह किसके लिए सही है और वारंटी क्या है।',
        'te': '4 నుండి 6 సరళమైన, స్నేహపూర్వక తెలుగు వాక్యాలలో (తెలుగు లిపిలో) ఈ వస్తువు ఏమిటి, దీని ముఖ్యమైన ఫీచర్లు (ప్రాసెసర్, మెమరీ, స్టోరేజ్, స్క్రీన్, బ్యాటరీ), ధర, తగ్గింపు, ఇది విద్యార్థులకు/ఆఫీసు పనులకు ఎవరికి ఉపయోగపడుతుంది మరియు వారంటీ గురించి వివరించండి.',
    }[lang]

    gemini_text = _call_gemini_grounded(system_instruction=lang_instruction, verified_payload=facts)
    response_mode = 'GEMINI_MULTILINGUAL' if gemini_text else 'GROUNDED_TEMPLATE'

    # Verified deterministic template fallback per language
    spec_summary = _format_specs_spoken(tech_specs, lang)
    stock_sentence = _friendly_stock_phrase(product.stock, lang)
    acc_names = ', '.join(a.name for a in top_accessories)

    if not gemini_text:
        if lang == 'te':
            discount_part = f' ప్రస్తుతం దీనిపై {discount:.0f}% తగ్గింపు ఉంది.' if discount > 0 else ''
            best_part = f' ఇది {best_for} కోసం చాలా ఉపయోగపడుతుంది.' if best_for else ''
            spec_part = f' ముఖ్య ఫీచర్లు: {spec_summary}.' if spec_summary else ''
            know_part = f' గమనించాల్సిన విషయం: {things_to_know}' if things_to_know else ''
            warranty_part = f' వారంటీ: {product.warranty_info}' if product.warranty_info else ''
            acc_part = f' దీనితో పాటు {acc_names} వంటి వస్తువులు బాగా పనిచేస్తాయి.' if acc_names else ''
            spoken_text = (
                f'ఇది {product.name}. ధర {price:.2f} డాలర్లు.{discount_part} {stock_sentence} '
                f'{product.description}.{spec_part}{best_part}{know_part}{warranty_part}{acc_part}'
            ).strip()
        elif lang == 'hi':
            discount_part = f' अभी इस पर {discount:.0f}% की छूट उपलब्ध है।' if discount > 0 else ''
            best_part = f' यह {best_for} के लिए बहुत उपयोगी है।' if best_for else ''
            spec_part = f' मुख्य खासियतें: {spec_summary}।' if spec_summary else ''
            know_part = f' खरीदने से पहले जानें: {things_to_know}' if things_to_know else ''
            warranty_part = f' वारंटी: {product.warranty_info}' if product.warranty_info else ''
            acc_part = f' इसके साथ {acc_names} जैसे उपयोगी सामान भी उपलब्ध हैं।' if acc_names else ''
            spoken_text = (
                f'यह {product.name} है। इसकी कीमत {price:.2f} डॉलर है।{discount_part} {stock_sentence} '
                f'{product.description}।{spec_part}{best_part}{know_part}{warranty_part}{acc_part}'
            ).strip()
        else:
            discount_part = f' There is currently a {discount:.0f}% discount.' if discount > 0 else ''
            best_part = f' It is especially well suited for {best_for}.' if best_for else ''
            spec_part = f' Key specifications: {spec_summary}.' if spec_summary else ''
            know_part = f' Good to know before buying: {things_to_know}' if things_to_know else ''
            warranty_part = f' Warranty: {product.warranty_info}' if product.warranty_info else ''
            acc_part = f' Popular compatible add-ons include {acc_names}.' if acc_names else ''
            spoken_text = (
                f'This is the {product.name}, priced at {price:.2f} dollars.{discount_part} {stock_sentence} '
                f'{product.description}.{spec_part}{best_part}{know_part}{warranty_part}{acc_part}'
            ).strip()
    else:
        spoken_text = gemini_text

    return {
        'language': lang,
        'locale': LANGUAGE_META[lang]['bcp47'],
        'response_mode': response_mode,
        'display_title': product.name,
        'spoken_text': _strip_for_speech(spoken_text),
        'product': ProductSerializer(product).data,
        'suggested_accessories': ProductSerializer(top_accessories, many=True).data,
        'highlights': {
            'price': price,
            'discount_percent': discount,
            'stock': int(product.stock),
            'rating': float(product.rating or 4.5),
            'warranty_info': product.warranty_info or '',
            'specifications': tech_specs,
        },
    }


def build_cart_summary_speech(cart_items, language='en'):
    """Explain the shopping cart contents and total amount clearly in Telugu, Hindi, or English."""
    lang = normalize_language(language)
    items = list(cart_items or [])
    if not items:
        spoken = {
            'en': 'Your shopping cart is currently empty. Ask me to find a product or open the catalog to add items.',
            'hi': 'आपका शॉपिंग कार्ट अभी खाली है। आप मुझसे बोलकर कोई भी सामान खोज सकते हैं या कार्ट में जोड़ सकते हैं।',
            'te': 'మీ షాపింగ్ కార్ట్ ప్రస్తుతం ఖాళీగా ఉంది. మీరు నన్ను అడిగి కొత్త వస్తువులను కార్ట్‌లో వేసుకోవచ్చు.',
        }[lang]
        return {'spoken_text': spoken, 'item_count': 0, 'total': 0.0, 'response_mode': 'GROUNDED_TEMPLATE'}

    total = sum(float(i.get('price', 0)) * int(i.get('quantity', 1)) for i in items)
    total_qty = sum(int(i.get('quantity', 1)) for i in items)
    item_summaries = [
        f"{int(i.get('quantity', 1))} {i.get('name', 'item')} (${float(i.get('price', 0)):.2f})"
        for i in items
    ]
    joined = ', '.join(item_summaries[:5])

    gemini_text = _call_gemini_grounded(
        system_instruction=(
            f'Summarize this shopping cart in 2-3 clear spoken sentences in '
            f'{"Telugu script" if lang == "te" else ("Hindi Devanagari script" if lang == "hi" else "simple English")}. '
            'State how many items, what they are, and the exact total amount, then mention checkout is ready when they want.'
        ),
        verified_payload={'item_count': total_qty, 'total_usd': round(total, 2), 'items': items[:8]},
    )

    if not gemini_text:
        if lang == 'te':
            spoken = (
                f'మీ కార్ట్‌లో మొత్తం {total_qty} వస్తువులు ఉన్నాయి: {joined}. '
                f'మొత్తం బిల్లు {total:.2f} డాలర్లు. మీరు సిద్ధంగా ఉన్నప్పుడు చెక్అవుట్ పేజీకి వెళ్లి ఆర్డర్ పూర్తి చేయవచ్చు.'
            )
        elif lang == 'hi':
            spoken = (
                f'आपके कार्ट में कुल {total_qty} सामान हैं: {joined}। '
                f'कुल रकम {total:.2f} डॉलर है। तैयार होने पर आप चेकआउट पेज पर जाकर ऑर्डर पूरा कर सकते हैं।'
            )
        else:
            spoken = (
                f'You have {total_qty} item(s) in your cart: {joined}. '
                f'Your total amount is {total:.2f} dollars. When you are ready, press Proceed to Checkout.'
            )
    else:
        spoken = gemini_text

    return {
        'spoken_text': _strip_for_speech(spoken),
        'item_count': total_qty,
        'total': round(total, 2),
        'response_mode': 'GEMINI_MULTILINGUAL' if gemini_text else 'GROUNDED_TEMPLATE',
    }


def build_order_tracking_speech(customer, language='en'):
    """Read real order status and delivery summary for the authenticated customer."""
    lang = normalize_language(language)
    if not customer:
        spoken = {
            'en': 'Please sign in first so I can safely check and read out your personal order status.',
            'hi': 'कृपया पहले साइन इन करें ताकि मैं आपके ऑर्डर की जानकारी सुरक्षित रूप से पढ़कर सुना सकूं।',
            'te': 'మీ ఆర్డర్ వివరాలను సురక్షితంగా తెలుసుకోవడానికి దయచేసి ముందుగా సైన్ ఇన్ చేయండి.',
        }[lang]
        return {'spoken_text': spoken, 'orders': [], 'requires_login': True, 'response_mode': 'GROUNDED_TEMPLATE'}

    orders = list(
        Order.objects.filter(customer=customer)
        .prefetch_related('items__product', 'payments')
        .order_by('-order_date')[:4]
    )
    if not orders:
        spoken = {
            'en': 'You have not placed any orders yet. When you place an order, I can track and read updates here.',
            'hi': 'आपने अभी तक कोई ऑर्डर नहीं किया है। ऑर्डर करने के बाद मैं यहीं उसकी जानकारी सुनाऊंगा।',
            'te': 'మీరు ఇంకా ఎలాంటి ఆర్డర్లు చేయలేదు. మీరు ఆర్డర్ చేసిన తర్వాత నేను ఇక్కడ దాని స్థితిని చదివి వినిపిస్తాను.',
        }[lang]
        return {'spoken_text': spoken, 'orders': [], 'requires_login': False, 'response_mode': 'GROUNDED_TEMPLATE'}

    latest = orders[0]
    first_item = latest.items.first()
    item_desc = first_item.product.name if first_item else 'your products'
    latest_payment = latest.payments.first()
    pay_status = latest_payment.status if latest_payment else 'PENDING'

    order_payload = [
        {
            'order_id': o.order_id,
            'status': o.status,
            'total_usd': float(o.total_amount),
            'items': [f'{it.product.name} x{it.quantity}' for it in o.items.all()],
        }
        for o in orders
    ]
    gemini_text = _call_gemini_grounded(
        system_instruction=(
            f'Summarize these customer orders in 2-4 clear, friendly sentences in '
            f'{"Telugu script" if lang == "te" else ("Hindi Devanagari script" if lang == "hi" else "simple English")}. '
            'Highlight the latest order number, product name, total amount, and order status.'
        ),
        verified_payload={'order_count': len(orders), 'latest_orders': order_payload},
    )

    if not gemini_text:
        if lang == 'te':
            spoken = (
                f'మీ దగ్గర {len(orders)} ఆర్డర్లు ఉన్నాయి. మీ తాజా ఆర్డర్ నంబర్ {latest.order_id}, '
                f'ఇందులో {item_desc} ఉంది. మొత్తం విలువ {float(latest.total_amount):.2f} డాలర్లు, '
                f'మరియు ప్రస్తుత స్థితి {latest.status}, చెల్లింపు స్థితి {pay_status}.'
            )
        elif lang == 'hi':
            spoken = (
                f'आपके खाते में {len(orders)} ऑर्डर हैं। आपका सबसे नया ऑर्डर नंबर {latest.order_id} है, '
                f'जिसमें {item_desc} शामिल है। इसकी कुल कीमत {float(latest.total_amount):.2f} डॉलर है, '
                f'और अभी स्थिति {latest.status} तथा भुगतान {pay_status} है।'
            )
        else:
            spoken = (
                f'You have {len(orders)} recent order(s). Your latest is Order #{latest.order_id} '
                f'for {item_desc}, totaling {float(latest.total_amount):.2f} dollars. '
                f'Its current status is {latest.status} with payment {pay_status}.'
            )
    else:
        spoken = gemini_text

    return {
        'spoken_text': _strip_for_speech(spoken),
        'orders': order_payload,
        'requires_login': False,
        'response_mode': 'GEMINI_MULTILINGUAL' if gemini_text else 'GROUNDED_TEMPLATE',
    }


def build_insights_voice_summary(customer=None, cart_items=None, language='en'):
    """Generate a natural spoken walkthrough of AI Insights & Recommendations in Telugu, Hindi, or English."""
    lang = normalize_language(language)
    cart_ids = [i.get('prod_id') for i in (cart_items or []) if i.get('prod_id')]
    insights = generate_customer_ai_insights(customer=customer, cart_prod_ids=cart_ids)

    purchased = insights.get('purchased_product_insights', [])
    accessories = insights.get('complementary_accessories', [])
    similar = insights.get('similar_products', [])
    upgrades = insights.get('smart_upgrade_advisor', [])
    deals = insights.get('personalized_deals', [])

    compact_facts = {
        'is_cold_start': insights.get('is_cold_start'),
        'purchased': [
            {
                'name': p['name'],
                'price': p['price'],
                'useful_for': p['useful_for'],
                'specifications': dict(list((p.get('specifications') or {}).items())[:4]),
            }
            for p in purchased[:2]
        ],
        'compatible_accessories': [
            {'name': a['name'], 'price': a['price'], 'reason': a['compatibility_reason']}
            for a in accessories[:4]
        ],
        'similar_or_upgrades': [
            {'name': x['name'], 'price': x['price']}
            for x in (upgrades[:2] or similar[:2])
        ],
        'deals': [{'name': d['name'], 'discount_percent': d['discount_percent']} for d in deals[:2]],
    }

    gemini_text = _call_gemini_grounded(
        system_instruction=(
            f'Speak in clear, helpful {"Telugu script" if lang == "te" else ("Hindi Devanagari script" if lang == "hi" else "English")}. '
            'Explain what the customer purchased (or curated top gear if no purchases yet), its key benefits/work suitability, '
            'compatible accessories like bags or mice available in stock, and any similar options or offers.'
        ),
        verified_payload=compact_facts,
    )

    if not gemini_text:
        acc_text = ', '.join(f"{a['name']} (${a['price']:.2f})" for a in accessories[:3])
        if purchased:
            p0 = purchased[0]
            if lang == 'te':
                spoken = (
                    f'మీరు కొనుగోలు చేసిన {p0["name"]} గురించి వివరాలు: ఇది {p0["useful_for"]} కోసం చాలా బాగుంటుంది. '
                    + (f'దీనికి సరిపోయే బ్యాగులు, మౌస్ లేదా యాక్సెసరీలు స్టాక్‌లో ఉన్నాయి: {acc_text}. ' if acc_text else '')
                    + (f'అలాగే {deals[0]["name"]} పై {deals[0]["discount_percent"]:.0f}% తగ్గింపు ఉంది.' if deals else '')
                )
            elif lang == 'hi':
                spoken = (
                    f'आपके खरीदे हुए {p0["name"]} की जानकारी: यह {p0["useful_for"]} के लिए बहुत उपयोगी है। '
                    + (f'इसके साथ मेल खाने वाले बैग, माउस या एक्सेसरीज़ स्टॉक में उपलब्ध हैं: {acc_text}। ' if acc_text else '')
                    + (f'साथ ही {deals[0]["name"]} पर {deals[0]["discount_percent"]:.0f}% की छूट है।' if deals else '')
                )
            else:
                spoken = (
                    f'Here are your personalized insights for {p0["name"]}: it is ideal for {p0["useful_for"]}. '
                    + (f'Compatible in-stock accessories ready to pair include {acc_text}. ' if acc_text else '')
                    + (f'Also check our {deals[0]["discount_percent"]:.0f}% deal on {deals[0]["name"]}.' if deals else '')
                )
        else:
            top_picks = accessories[:2] or insights.get('next_best_purchase', [])[:3]
            pick_names = ', '.join(x['name'] for x in top_picks[:3])
            if lang == 'te':
                spoken = f'మీ దగ్గర ఇంకా పాత ఆర్డర్లు లేవు, కానీ ప్రస్తుతం ప్రజాదరణ పొందిన ఉత్తమ వస్తువులు ఇవి: {pick_names}.'
            elif lang == 'hi':
                spoken = f'अभी आपका कोई पुराना ऑर्डर नहीं है, लेकिन स्टोर के सबसे पसंदीदा सामान यह हैं: {pick_names}।'
            else:
                spoken = f'No previous orders were found yet, so here are our highest-rated in-stock picks to get started: {pick_names}.'
    else:
        spoken = gemini_text

    return {
        'language': lang,
        'locale': LANGUAGE_META[lang]['bcp47'],
        'spoken_text': _strip_for_speech(spoken),
        'response_mode': 'GEMINI_MULTILINGUAL' if gemini_text else 'GROUNDED_TEMPLATE',
        'insights_preview': compact_facts,
    }


def build_page_guide_speech(*, context_type, language='en', customer=None, cart_items=None):
    """Explain storefront pages (home, products, checkout, etc.) clearly for first-time shoppers."""
    lang = normalize_language(language)
    ctx = (context_type or 'home').strip().lower()

    if ctx == 'cart':
        return {**build_cart_summary_speech(cart_items, lang), 'language': lang, 'locale': LANGUAGE_META[lang]['bcp47']}
    if ctx == 'orders':
        return {**build_order_tracking_speech(customer, lang), 'language': lang, 'locale': LANGUAGE_META[lang]['bcp47']}
    if ctx == 'insights':
        return build_insights_voice_summary(customer=customer, cart_items=cart_items, language=lang)

    if ctx == 'checkout':
        msg = {
            'en': 'You are on Checkout. Enter your full name, phone number, city, and delivery address, choose Card, UPI, or Cash on Delivery, review your items, and tap Place Order when you are ready.',
            'hi': 'आप चेकआउट पेज पर हैं। अपना नाम, फोन नंबर, शहर और पता भरें, कार्ड, यूपीआई या कैश ऑन डिलीवरी चुनें, और सब कुछ जांचने के बाद प्लेस ऑर्डर बटन दबाएं।',
            'te': 'మీరు చెక్అవుట్ పేజీలో ఉన్నారు. మీ పేరు, ఫోన్ నంబర్, నగరం మరియు చిరునామా నమోదు చేసి, కార్డ్, UPI లేదా క్యాష్ ఆన్ డెలివరీ ఎంచుకొని, అంతా సరిచూశాక ఆర్డర్ చేయండి.',
        }[lang]
        return {'language': lang, 'locale': LANGUAGE_META[lang]['bcp47'], 'spoken_text': msg, 'response_mode': 'GROUNDED_TEMPLATE'}

    # Default 'home' or 'products'
    top_prods = list(Product.objects.filter(is_active=True, stock__gt=0).order_by('-rating')[:3])
    top_names = ', '.join(p.name for p in top_prods)
    msg = {
        'en': f'Welcome to Veloce Smart Store! You can browse audio, laptops, cameras, smart home gear, and wearables, or ask me by voice to search products, explain details, or check your cart. Top items right now include {top_names}.',
        'hi': f'वेलोचे स्मार्ट स्टोर में आपका स्वागत है! यहाँ आप लैपटॉप, हेडफोन, कैमरा, स्मार्ट होम और घड़ियाँ देख सकते हैं, या मुझसे बोलकर सामान खोजने, कीमत जानने और कार्ट सुनने को कह सकते हैं। अभी लोकप्रिय सामान हैं: {top_names}।',
        'te': f'వెలోచే స్మార్ట్ స్టోర్‌కు స్వాగతం! ఇక్కడ మీరు ల్యాప్‌టాప్‌లు, హెడ్‌ఫోన్లు, కెమెరాలు, స్మార్ట్ హోమ్ వస్తువులు చూడవచ్చు. అలాగే వాయిస్ ద్వారా వస్తువులు వెతకమని లేదా వివరించమని నన్ను అడగవచ్చు. ప్రస్తుతం ప్రజాదరణ పొందిన వస్తువులు: {top_names}.',
    }[lang]
    return {'language': lang, 'locale': LANGUAGE_META[lang]['bcp47'], 'spoken_text': msg, 'response_mode': 'GROUNDED_TEMPLATE'}


def translate_or_explain_text(*, text, target_language='en'):
    """Translate arbitrary verified store copy into Telugu, Hindi, or English via Gemini + clean fallback."""
    lang = normalize_language(target_language)
    clean_text = (text or '').strip()
    if not clean_text:
        return {'language': lang, 'spoken_text': get_friendly_error(lang), 'response_mode': 'GROUNDED_TEMPLATE'}

    if lang == 'en' and not re.search(r'[\u0C00-\u0C7F\u0900-\u097F]', clean_text):
        return {'language': 'en', 'spoken_text': _strip_for_speech(clean_text), 'response_mode': 'PASS_THROUGH'}

    lang_name = 'Telugu (తెలుగు script)' if lang == 'te' else ('Hindi (हिन्दी Devanagari script)' if lang == 'hi' else 'simple friendly English')
    translated = _call_gemini_grounded(
        system_instruction=f'Translate and simplify the following verified store information into natural spoken {lang_name}. Keep exact numbers, prices, and product names accurate.',
        verified_payload={'source_text': clean_text},
    )
    if translated:
        return {'language': lang, 'spoken_text': _strip_for_speech(translated), 'response_mode': 'GEMINI_MULTILINGUAL'}

    return {
        'language': lang,
        'spoken_text': _strip_for_speech(clean_text),
        'response_mode': 'FALLBACK_ORIGINAL',
    }


def _rewrite_query_to_english_keywords(text):
    """Map Telugu / Hindi / regional product keywords to English search tokens for TF-IDF lookup."""
    normalized = text or ''
    for src, en_tok in MULTILINGUAL_SEARCH_MAP.items():
        if src in normalized or src in normalized.lower():
            normalized = f'{normalized} {en_tok}'
    return normalized


def process_voice_command(
    *,
    query,
    language='en',
    customer=None,
    current_product_id=None,
    cart_items=None,
    session_key=None,
):
    """
    Process natural-language voice commands across Telugu, Hindi, and English.
    Supports product search, product explanation, add-to-cart action hints, cart reading,
    order tracking, AI insights reading, follow-ups, and sensitive action confirmation gates.
    """
    clean_query = (query or '').strip()
    lang = detect_language_from_text(clean_query, fallback=language)
    if not clean_query:
        return {
            'session_key': session_key or f'voice-{uuid.uuid4().hex[:12]}',
            'language': lang,
            'locale': LANGUAGE_META[lang]['bcp47'],
            'intent': 'EMPTY_INPUT',
            'spoken_text': {
                'en': 'I did not hear a command. Tap the microphone button or choose a quick topic below.',
                'hi': 'मुझे कोई आवाज नहीं सुनाई दी। कृपया माइक बटन दबाएं या नीचे दिए विकल्प चुनें।',
                'te': 'మీ మాట నాకు వినిపించలేదు. దయచేసి మైక్ బటన్ నొక్కి మళ్లీ మాట్లాడండి లేదా క్రింది ఆప్షన్ ఎంచుకోండి.',
            }[lang],
            'products': [],
            'requires_confirmation': False,
            'client_action': None,
            'response_mode': 'GROUNDED_TEMPLATE',
        }

    q_lower = clean_query.lower()

    # 1. Safety Gate: NEVER execute order placement, payment, or order cancellation automatically via STT
    cancel_triggers = ('cancel order', 'cancel my order', 'ఆర్డర్ రద్దు', 'ऑर्डर कैंसल', 'ऑर्डर रद्द')
    place_order_triggers = (
        'place order', 'place my order', 'confirm order', 'buy now', 'pay now', 'complete purchase',
        'ఆర్డర్ పెట్టు', 'డబ్బు చెల్లించు', 'ऑर्डर करो', 'पेमेंट करो', 'खरीदो अभी',
    )
    if any(t in q_lower or t in clean_query for t in cancel_triggers):
        return {
            'session_key': session_key or f'voice-{uuid.uuid4().hex[:12]}',
            'language': lang,
            'locale': LANGUAGE_META[lang]['bcp47'],
            'intent': 'SENSITIVE_CONFIRMATION',
            'requires_confirmation': True,
            'pending_action': {'type': 'CANCEL_ORDER', 'label': 'Cancel Order'},
            'spoken_text': {
                'en': 'Cancelling an order is an important action. Please check the Orders page and tap Cancel Order yourself to confirm.',
                'hi': 'ऑर्डर रद्द करना एक महत्वपूर्ण कदम है। कृपया पक्का करने के लिए माई ऑर्डर्स पेज पर जाकर खुद कन्फर्म बटन दबाएं।',
                'te': 'ఆర్డర్ రద్దు చేయడం ముఖ్యమైన చర్య. దయచేసి మీ ఆర్డర్ల పేజీలోకి వెళ్లి మీ చేతులతో నిర్ధారించండి.',
            }[lang],
            'products': [],
            'client_action': None,
            'response_mode': 'SAFETY_CONFIRMATION',
        }

    if any(t in q_lower or t in clean_query for t in place_order_triggers):
        return {
            'session_key': session_key or f'voice-{uuid.uuid4().hex[:12]}',
            'language': lang,
            'locale': LANGUAGE_META[lang]['bcp47'],
            'intent': 'SENSITIVE_CONFIRMATION',
            'requires_confirmation': True,
            'pending_action': {'type': 'PROCEED_CHECKOUT', 'label': 'Confirm Checkout'},
            'spoken_text': {
                'en': 'For your safety, I will never place an order or charge payment by voice alone. Please review your cart and confirm on the Checkout page.',
                'hi': 'आपकी सुरक्षा के लिए मैं सिर्फ आवाज सुनकर ऑर्डर या पेमेंट नहीं करूंगा। कृपया चेकआउट पेज पर जाकर कीमत और पता जांचकर खुद कन्फर्म करें।',
                'te': 'మీ భద్రత కోసం నేను కేవలం వాయిస్ ద్వారా ఆర్డర్ లేదా చెల్లింపు పూర్తి చేయను. దయచేసి చెక్అవుట్ పేజీకి వెళ్లి వివరాలను సరిచూసుకొని నిర్ధారించండి.',
            }[lang],
            'products': [],
            'client_action': None,
            'response_mode': 'SAFETY_CONFIRMATION',
        }

    # 2. Read Cart command
    if any(t in q_lower or t in clean_query for t in ('read my cart', 'my cart', 'cart summary', 'what is in cart', 'నా కార్ట్', 'కార్ట్ చదువు', 'కార్ట్', 'मेरा कार्ट', 'कार्ट पढ़ो', 'कार्ट')):
        # Avoid intercepting "add to cart"
        if not any(a in q_lower or a in clean_query for a in ('add', 'వేయి', 'डालो', 'जोड़ो')):
            cart_res = build_cart_summary_speech(cart_items, lang)
            return {
                'session_key': session_key or f'voice-{uuid.uuid4().hex[:12]}',
                'language': lang,
                'locale': LANGUAGE_META[lang]['bcp47'],
                'intent': 'READ_CART',
                'spoken_text': cart_res['spoken_text'],
                'products': [],
                'requires_confirmation': False,
                'client_action': {'type': 'OPEN_CART'} if ('open' in q_lower or 'go to' in q_lower or 'show' in q_lower) else None,
                'response_mode': cart_res['response_mode'],
            }

    # 3. Track Order command
    if any(t in q_lower or t in clean_query for t in ('track my order', 'track order', 'my orders', 'order status', 'నా ఆర్డర్', 'ఆర్డర్ ఎక్కడ', 'ఆర్డర్ స్థితి', 'मेरा ऑर्डर', 'ऑर्डर ट्रैक')):
        order_res = build_order_tracking_speech(customer, lang)
        return {
            'session_key': session_key or f'voice-{uuid.uuid4().hex[:12]}',
            'language': lang,
            'locale': LANGUAGE_META[lang]['bcp47'],
            'intent': 'TRACK_ORDER',
            'spoken_text': order_res['spoken_text'],
            'products': [],
            'requires_confirmation': False,
            'client_action': {'type': 'NAVIGATE', 'path': '/orders'} if ('open' in q_lower or 'show' in q_lower or 'go to' in q_lower) else None,
            'response_mode': order_res['response_mode'],
        }

    # 4. Add to Cart command (grounded in current_product_id or last referenced session product)
    if any(t in q_lower or t in clean_query for t in ('add this product', 'add to my cart', 'add to cart', 'కార్ట్‌లో వేయి', 'దీన్ని కార్ట్', 'कार्ट में डालो', 'कार्ट में जोड़ो')):
        target_prod = None
        if current_product_id:
            target_prod = Product.objects.filter(pk=current_product_id, is_active=True).select_related('category').first()
        if not target_prod and session_key:
            sess = AssistantSession.objects.filter(session_key=session_key).first()
            if sess:
                last_msg = sess.messages.filter(sender=AssistantMessage.SENDER_ASSISTANT).order_by('-created_at', '-message_id').first()
                if last_msg and last_msg.referenced_products:
                    target_prod = Product.objects.filter(pk=last_msg.referenced_products[0], is_active=True).select_related('category').first()

        if not target_prod:
            return {
                'session_key': session_key or f'voice-{uuid.uuid4().hex[:12]}',
                'language': lang,
                'locale': LANGUAGE_META[lang]['bcp47'],
                'intent': 'ADD_TO_CART_NEEDS_PRODUCT',
                'spoken_text': {
                    'en': 'Please open a product page or ask me to find a product first, then say add to cart.',
                    'hi': 'कृपया पहले कोई प्रोडक्ट खोलें या मुझसे खोजने को कहें, फिर कार्ट में डालने के लिए बोलें।',
                    'te': 'దయచేసి ముందుగా ఏదైనా వస్తువును తెరవండి లేదా వెతకమని అడగండి, ఆపై కార్ట్‌లో వేయమని చెప్పండి.',
                }[lang],
                'products': [],
                'requires_confirmation': False,
                'client_action': None,
                'response_mode': 'GROUNDED_TEMPLATE',
            }

        if target_prod.stock <= 0:
            return {
                'session_key': session_key or f'voice-{uuid.uuid4().hex[:12]}',
                'language': lang,
                'locale': LANGUAGE_META[lang]['bcp47'],
                'intent': 'ADD_TO_CART_OOS',
                'spoken_text': {
                    'en': f'Sorry, {target_prod.name} is currently out of stock and cannot be added to your cart.',
                    'hi': f'माफ़ कीजिए, {target_prod.name} अभी स्टॉक में नहीं है, इसलिए कार्ट में नहीं जोड़ा जा सकता।',
                    'te': f'క్షమించండి, {target_prod.name} ప్రస్తుతం స్టాక్‌లో లేదు, కాబట్టి కార్ట్‌లో వేయలేము.',
                }[lang],
                'products': ProductSerializer([target_prod], many=True).data,
                'requires_confirmation': False,
                'client_action': None,
                'response_mode': 'GROUNDED_TEMPLATE',
            }

        return {
            'session_key': session_key or f'voice-{uuid.uuid4().hex[:12]}',
            'language': lang,
            'locale': LANGUAGE_META[lang]['bcp47'],
            'intent': 'ADD_TO_CART',
            'spoken_text': {
                'en': f'Added {target_prod.name} priced at {float(target_prod.price):.2f} dollars to your cart.',
                'hi': f'{target_prod.name} को {float(target_prod.price):.2f} डॉलर में आपके कार्ट में जोड़ दिया गया है।',
                'te': f'{float(target_prod.price):.2f} డాలర్ల ధర గల {target_prod.name} మీ కార్ట్‌లో వేయబడింది.',
            }[lang],
            'products': ProductSerializer([target_prod], many=True).data,
            'requires_confirmation': False,
            'client_action': {'type': 'ADD_TO_CART', 'product': ProductSerializer(target_prod).data, 'quantity': 1},
            'response_mode': 'GROUNDED_TEMPLATE',
        }

    # 5. Price / Explain current product
    if current_product_id and any(t in q_lower or t in clean_query for t in ('price', 'explain', 'cost', 'details', 'features', 'ధర', 'వివరించు', 'గురించి', 'कीमत', 'दाम', 'समझाओ', 'बताओ')):
        prod = Product.objects.filter(pk=current_product_id, is_active=True).select_related('category').first()
        if prod:
            exp = build_voice_product_explanation(prod, lang)
            return {
                'session_key': session_key or f'voice-{uuid.uuid4().hex[:12]}',
                'language': lang,
                'locale': exp['locale'],
                'intent': 'EXPLAIN_PRODUCT',
                'spoken_text': exp['spoken_text'],
                'products': [exp['product']],
                'requires_confirmation': False,
                'client_action': None,
                'response_mode': exp['response_mode'],
            }

    # 6. AI Insights & Recommendations spoken summary
    if any(t in q_lower or t in clean_query for t in ('my recommendations', 'ai insights', 'my insights', 'సిఫార్సులు', 'सिफारिशें', 'सुझाव')):
        ins = build_insights_voice_summary(customer=customer, cart_items=cart_items, language=lang)
        return {
            'session_key': session_key or f'voice-{uuid.uuid4().hex[:12]}',
            'language': lang,
            'locale': ins['locale'],
            'intent': 'INSIGHTS_SUMMARY',
            'spoken_text': ins['spoken_text'],
            'products': [],
            'requires_confirmation': False,
            'client_action': {'type': 'NAVIGATE', 'path': '/assistant?tab=insights'} if 'open' in q_lower else None,
            'response_mode': ins['response_mode'],
        }

    # 7. Honest check for items we do NOT carry (e.g. standalone smartphones asked in EN/TE/HI)
    rewritten_q = _rewrite_query_to_english_keywords(clean_query)
    if 'smartphone' in rewritten_q.lower() and not any(w in rewritten_q.lower() for w in ('gimbal', 'earbuds', 'charger', 'accessory', 'stand')):
        active_in_stock = list(Product.objects.filter(is_active=True, stock__gt=0).select_related('category'))
        phone_gear = [
            p for p in active_in_stock
            if 'smartphone-accessory' in (p.compatibility_tags or [])
            or any(k in p.name.lower() for k in ('gimbal', 'earbuds', 'charger', 'magsafe'))
        ][:3]
        gear_names = ', '.join(f'{p.name} (${float(p.price):.2f})' for p in phone_gear)
        spoken_honest = {
            'en': f'We do not currently sell standalone smartphones, but we do have top-rated smartphone accessories in stock including {gear_names}.',
            'hi': f'हमारे स्टोर में अभी मोबाइल फोन हैंडसेट उपलब्ध नहीं हैं, लेकिन फोन के लिए बेहतरीन एक्सेसरीज़ स्टॉक में हैं जैसे {gear_names}।',
            'te': f'ప్రస్తుతం మా స్టోర్‌లో నేరుగా మొబైల్ ఫోన్లు అందుబాటులో లేవు, కానీ ఫోన్లకు ఉపయోగపడే మంచి యాక్సెసరీలు స్టాక్‌లో ఉన్నాయి: {gear_names}.',
        }[lang]
        return {
            'session_key': session_key or f'voice-{uuid.uuid4().hex[:12]}',
            'language': lang,
            'locale': LANGUAGE_META[lang]['bcp47'],
            'intent': 'CATALOG_GAP_HONEST',
            'spoken_text': spoken_honest,
            'products': ProductSerializer(phone_gear[:3], many=True).data,
            'requires_confirmation': False,
            'client_action': None,
            'response_mode': 'GROUNDED_TEMPLATE',
        }

    # 8. Delegate shopping search / comparisons / follow-ups to the live AI Assistant engine
    # Use a single unambiguous English search representation for TF-IDF while preserving session history
    assistant_res = process_shopping_query(
        query=rewritten_q,
        customer=customer,
        session_key=session_key,
    )
    en_reply = _strip_for_speech(assistant_res.get('reply', ''))
    localized = translate_or_explain_text(text=en_reply, target_language=lang)

    return {
        'session_key': assistant_res['session_key'],
        'language': lang,
        'locale': LANGUAGE_META[lang]['bcp47'],
        'intent': assistant_res.get('intent', 'VOICE_ASSISTANT'),
        'spoken_text': localized['spoken_text'],
        'products': assistant_res.get('products', []),
        'comparison': assistant_res.get('comparison'),
        'requires_confirmation': False,
        'client_action': None,
        'response_mode': localized['response_mode'],
    }
