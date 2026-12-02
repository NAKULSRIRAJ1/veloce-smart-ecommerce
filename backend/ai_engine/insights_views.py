import uuid
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from customers.models import Customer
from products.models import Product
from .insights_service import (
    check_product_compatibility,
    generate_customer_ai_insights,
    try_answer_personal_advisor_query,
)
from .models import AssistantMessage, AssistantSession
from .views import AssistantChatView


def _resolve_authenticated_customer(request):
    user = getattr(request, 'user', None)
    if not user or not user.is_authenticated:
        return None
    return Customer.objects.filter(user=user).first()


class CustomerAIInsightsView(APIView):
    """
    GET / POST /api/ai/insights/
    Generates grounded AI Insights & Personal Shopping Recommendations strictly scoped to request.user.
    Unauthenticated guests receive an explicitly labeled cold-start discovery payload with zero customer history.
    """

    permission_classes = [AllowAny]

    def _handle(self, request):
        customer = _resolve_authenticated_customer(request)

        if request.method == 'POST':
            raw_cart = request.data.get('cart_ids') or []
            raw_budget = request.data.get('budget')
        else:
            cart_param = request.query_params.get('cart_ids', '')
            raw_cart = [x.strip() for x in cart_param.split(',') if x.strip()] if cart_param else []
            raw_budget = request.query_params.get('budget')

        payload = generate_customer_ai_insights(
            customer=customer,
            cart_prod_ids=raw_cart,
            budget=raw_budget,
        )
        return Response(payload, status=status.HTTP_200_OK)

    def get(self, request):
        return self._handle(request)

    def post(self, request):
        return self._handle(request)


class CompatibilityCheckView(APIView):
    """
    GET /api/ai/compatibility/?purchased_id=...&target_id=...
    Checks DB hardware/tag/specification compatibility between an owned/anchor item and a target product.
    """

    permission_classes = [AllowAny]

    def get(self, request):
        purchased_id = request.query_params.get('purchased_id')
        target_id = request.query_params.get('target_id')
        if not purchased_id or not target_id:
            return Response(
                {'detail': 'Both purchased_id and target_id query parameters are required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            purchased = Product.objects.select_related('category').get(pk=int(purchased_id), is_active=True)
            target = Product.objects.select_related('category').get(pk=int(target_id), is_active=True)
        except (ValueError, Product.DoesNotExist):
            return Response({'detail': 'One or both selected products were not found.'}, status=status.HTTP_404_NOT_FOUND)

        verdict = check_product_compatibility(purchased, target)
        verdict['purchased_product'] = {'prod_id': purchased.prod_id, 'name': purchased.name, 'sku': purchased.sku}
        verdict['target_product'] = {'prod_id': target.prod_id, 'name': target.name, 'sku': target.sku, 'stock': target.stock}
        return Response(verdict, status=status.HTTP_200_OK)


class SmartAssistantChatView(AssistantChatView):
    """
    Extends AssistantChatView with grounded personal purchase, warranty, and compatibility advisor Q&A
    while delegating all standard catalog, budget, comparison, and follow-up queries to AssistantChatView.
    """

    def post(self, request, *args, **kwargs):
        query = (request.data.get('query') or '').strip()
        customer = _resolve_authenticated_customer(request)
        personal_result = try_answer_personal_advisor_query(query=query, customer=customer)

        if personal_result is None:
            return super().post(request, *args, **kwargs)

        session_key = (request.data.get('session_key') or '').strip() or uuid.uuid4().hex[:16]
        session, _ = AssistantSession.objects.get_or_create(
            session_key=session_key,
            defaults={'customer': customer},
        )
        if customer and session.customer_id is None:
            session.customer = customer
            session.save(update_fields=['customer', 'updated_at'])

        AssistantMessage.objects.create(
            session=session,
            sender='USER',
            content=query,
            intent='USER_QUERY',
        )
        AssistantMessage.objects.create(
            session=session,
            sender='ASSISTANT',
            content=personal_result['reply'],
            intent=personal_result['intent'],
            referenced_products=personal_result['products'],
            metadata={'source': 'personal_advisor'},
        )

        return Response(
            {
                'session_key': session.session_key,
                'intent': personal_result['intent'],
                'reply': personal_result['reply'],
                'products': personal_result['products'],
                'comparison': personal_result['comparison'],
            },
            status=status.HTTP_200_OK,
        )
