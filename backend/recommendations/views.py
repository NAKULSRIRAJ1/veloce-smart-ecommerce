from django.db.models import Avg, Count
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from config.permissions import is_management_user
from products.models import Product
from products.serializers import ProductSerializer
from .models import ProductInteraction, RecommendationLog
from .serializers import (
    ProductInteractionInputSerializer,
    RecommendationItemSerializer,
    RecommendationLogSerializer,
)
from .services import (
    get_hybrid_recommendations,
    get_similar_products_content,
    get_trending_recommendations,
)


class PersonalizedRecommendationsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        limit = min(int(request.query_params.get('limit', 8)), 24)
        customer = None
        if request.user and request.user.is_authenticated:
            customer = getattr(request.user, 'customer_profile', None)

        payload = get_hybrid_recommendations(customer=customer, limit=limit, log_results=bool(customer))
        serialized_items = RecommendationItemSerializer(payload['results'], many=True).data
        return Response({
            'mode': payload['mode'],
            'weights': payload['weights'],
            'count': len(serialized_items),
            'results': serialized_items,
        })


class SimilarProductsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, product_id):
        limit = min(int(request.query_params.get('limit', 6)), 16)
        if not Product.objects.filter(pk=product_id).exists():
            return Response({'detail': 'Product not found.'}, status=status.HTTP_404_NOT_FOUND)

        results = get_similar_products_content(product_id=product_id, limit=limit)
        serialized = RecommendationItemSerializer(results, many=True).data
        return Response({
            'algorithm': RecommendationLog.ALGO_CONTENT,
            'count': len(serialized),
            'results': serialized,
        })


class TrendingRecommendationsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        limit = min(int(request.query_params.get('limit', 8)), 24)
        customer = None
        if request.user and request.user.is_authenticated:
            customer = getattr(request.user, 'customer_profile', None)

        results = get_trending_recommendations(limit=limit, customer=customer, log_results=False)
        serialized = RecommendationItemSerializer(results, many=True).data
        return Response({
            'algorithm': RecommendationLog.ALGO_TREND,
            'count': len(serialized),
            'results': serialized,
        })


class RecommendationHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        is_mgr = is_management_user(user)
        qs = RecommendationLog.objects.select_related('customer', 'product', 'product__category')

        if not is_mgr:
            customer = getattr(user, 'customer_profile', None)
            if not customer:
                return Response({'logs': [], 'algorithm_summary': [], 'most_recommended': []})
            qs = qs.filter(customer=customer)

        algo_filter = request.query_params.get('algorithm', '').strip().upper()
        if algo_filter:
            qs = qs.filter(algorithm_type=algo_filter)

        recent_logs = qs.order_by('-rec_date', '-rec_id')[:50]

        algo_summary = list(
            qs.values('algorithm_type')
            .annotate(count=Count('rec_id'), avg_score=Avg('score'))
            .order_by('-count')
        )

        most_recommended = list(
            qs.values('product_id', 'product__name', 'product__sku', 'product__category__name')
            .annotate(rec_count=Count('rec_id'), avg_score=Avg('score'))
            .order_by('-rec_count')[:10]
        )

        return Response({
            'logs': RecommendationLogSerializer(recent_logs, many=True).data,
            'algorithm_summary': [
                {
                    'algorithm_type': row['algorithm_type'],
                    'count': row['count'],
                    'avg_score': round(float(row['avg_score'] or 0), 4),
                }
                for row in algo_summary
            ],
            'most_recommended': [
                {
                    'prod_id': row['product_id'],
                    'name': row['product__name'],
                    'sku': row['product__sku'],
                    'category': row['product__category__name'],
                    'rec_count': row['rec_count'],
                    'avg_score': round(float(row['avg_score'] or 0), 4),
                }
                for row in most_recommended
            ],
        })


class ProductInteractionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        customer = getattr(request.user, 'customer_profile', None)
        if not customer:
            return Response({'detail': 'Skipped interaction tracking for non-customer user.'}, status=status.HTTP_200_OK)

        serializer = ProductInteractionInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        prod_id = serializer.validated_data['prod_id']
        itype = serializer.validated_data['interaction_type']

        try:
            product = Product.objects.get(pk=prod_id, is_active=True)
        except Product.DoesNotExist:
            return Response({'detail': 'Product not found.'}, status=status.HTTP_404_NOT_FOUND)

        interaction = ProductInteraction.objects.create(
            customer=customer,
            product=product,
            interaction_type=itype,
        )
        return Response(
            {
                'interaction_id': interaction.interaction_id,
                'prod_id': prod_id,
                'interaction_type': itype,
            },
            status=status.HTTP_201_CREATED,
        )


class RecentlyViewedProductsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        customer = getattr(request.user, 'customer_profile', None)
        if not customer:
            return Response({'results': []})

        recent_interactions = (
            ProductInteraction.objects.filter(
                customer=customer,
                interaction_type=ProductInteraction.TYPE_VIEW,
                product__is_active=True,
            )
            .select_related('product', 'product__category')
            .order_by('-created_at')[:40]
        )

        seen = set()
        unique_products = []
        for inter in recent_interactions:
            if inter.product_id not in seen:
                seen.add(inter.product_id)
                unique_products.append(inter.product)
            if len(unique_products) >= 8:
                break

        return Response({'results': ProductSerializer(unique_products, many=True).data})
