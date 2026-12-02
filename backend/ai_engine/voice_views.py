from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from customers.models import Customer
from products.models import Product
from .voice_service import (
    LANGUAGE_META,
    build_page_guide_speech,
    build_voice_product_explanation,
    get_friendly_error,
    normalize_language,
    process_voice_command,
    translate_or_explain_text,
)


def _resolve_customer(request):
    user = getattr(request, 'user', None)
    if not user or not user.is_authenticated:
        return None
    return Customer.objects.filter(user=user).first()


class VoicePreferencesView(APIView):
    """
    GET / PATCH /api/ai/voice/preferences/
    Reads and persists the authenticated customer's preferred_language ('en', 'hi', 'te')
    and speech speed ('voice_speed'), while returning graceful defaults for guests.
    """

    permission_classes = [AllowAny]

    def get(self, request):
        customer = _resolve_customer(request)
        lang = customer.preferred_language if customer else normalize_language(request.query_params.get('language'))
        speed = float(customer.voice_speed) if customer else 1.0
        return Response({
            'authenticated': bool(customer),
            'preferred_language': normalize_language(lang),
            'voice_speed': speed,
            'supported_languages': LANGUAGE_META,
        })

    def patch(self, request):
        lang = normalize_language(request.data.get('preferred_language') or request.data.get('language'))
        raw_speed = request.data.get('voice_speed', 1.0)
        try:
            speed = max(0.7, min(1.4, float(raw_speed)))
        except (TypeError, ValueError):
            speed = 1.0

        customer = _resolve_customer(request)
        if customer:
            customer.preferred_language = lang
            customer.voice_speed = round(speed, 2)
            customer.save(update_fields=['preferred_language', 'voice_speed'])

        return Response({
            'authenticated': bool(customer),
            'preferred_language': lang,
            'voice_speed': round(speed, 2),
            'supported_languages': LANGUAGE_META,
        })


class VoiceExplainProductView(APIView):
    """
    POST /api/ai/voice/explain-product/
    Generate a friendly multilingual spoken explanation from verified Product DB specs.
    """

    permission_classes = [AllowAny]

    def post(self, request):
        prod_id = request.data.get('prod_id')
        customer = _resolve_customer(request)
        default_lang = customer.preferred_language if customer else 'en'
        language = normalize_language(request.data.get('language') or default_lang)

        if not prod_id:
            return Response(
                {'detail': get_friendly_error(language)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            product = Product.objects.select_related('category').get(pk=int(prod_id), is_active=True)
        except (ValueError, Product.DoesNotExist):
            return Response(
                {'detail': get_friendly_error(language)},
                status=status.HTTP_404_NOT_FOUND,
            )

        payload = build_voice_product_explanation(product, language=language)
        return Response(payload, status=status.HTTP_200_OK)


class VoiceAssistantView(APIView):
    """
    POST /api/ai/voice/assistant/
    Handle multilingual spoken commands, page/cart/order/insights readouts, and follow-up voice chat.
    """

    permission_classes = [AllowAny]

    def post(self, request):
        customer = _resolve_customer(request)
        default_lang = customer.preferred_language if customer else 'en'
        language = normalize_language(request.data.get('language') or default_lang)
        mode = (request.data.get('mode') or '').strip().lower()
        cart_items = request.data.get('cart_items') or []

        # Structured page / context guide mode (e.g., Home, Cart, Checkout, Orders, AI Insights)
        if mode in {'home', 'products', 'cart', 'checkout', 'orders', 'insights'}:
            payload = build_page_guide_speech(
                context_type=mode,
                language=language,
                customer=customer,
                cart_items=cart_items,
            )
            payload['intent'] = f'PAGE_GUIDE_{mode.upper()}'
            payload['products'] = []
            payload['requires_confirmation'] = False
            payload['client_action'] = None
            return Response(payload, status=status.HTTP_200_OK)

        query = (request.data.get('query') or '').strip()
        current_product_id = request.data.get('current_product_id')
        session_key = request.data.get('session_key')

        try:
            curr_pid = int(current_product_id) if current_product_id else None
        except (TypeError, ValueError):
            curr_pid = None

        payload = process_voice_command(
            query=query,
            language=language,
            customer=customer,
            current_product_id=curr_pid,
            cart_items=cart_items,
            session_key=session_key,
        )
        return Response(payload, status=status.HTTP_200_OK)


class VoiceTranslateView(APIView):
    """
    POST /api/ai/voice/translate/
    Localize verified catalog or insights text into Telugu, Hindi, or English for speech output.
    """

    permission_classes = [AllowAny]

    def post(self, request):
        customer = _resolve_customer(request)
        default_lang = customer.preferred_language if customer else 'en'
        target_language = normalize_language(request.data.get('target_language') or request.data.get('language') or default_lang)
        text = request.data.get('text') or ''
        payload = translate_or_explain_text(text=text, target_language=target_language)
        return Response(payload, status=status.HTTP_200_OK)
