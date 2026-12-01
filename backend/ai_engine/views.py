from decimal import Decimal
from django.db import transaction
from django.db.models import Avg, Count, Q
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from config.permissions import IsManagerOrAdmin
from customers.models import Customer
from products.models import Product
from .assistant_service import process_shopping_query
from .forecasting_service import get_forecast_dashboard_data
from .models import AssistantSession, ProductReview
from .sentiment_service import classify_review_sentiment, get_sentiment_analytics
from .serializers import (
    AssistantChatInputSerializer,
    AssistantMessageSerializer,
    DemandForecastSerializer,
    ProductReviewCreateSerializer,
    ProductReviewSerializer,
)


class AssistantChatView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = AssistantChatInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        customer = None
        if request.user and request.user.is_authenticated:
            customer = getattr(request.user, 'customer_profile', None)

        result = process_shopping_query(
            query=serializer.validated_data['query'],
            customer=customer,
            session_key=serializer.validated_data.get('session_key') or None,
        )
        return Response(result, status=status.HTTP_200_OK)


class AssistantHistoryView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        session_key = request.query_params.get('session_key', '').strip()
        if not session_key:
            return Response({'messages': []})
        session = AssistantSession.objects.filter(session_key=session_key).first()
        if not session:
            return Response({'messages': []})
        messages = session.messages.all()[:50]
        return Response({'messages': AssistantMessageSerializer(messages, many=True).data})


class DemandForecastView(APIView):
    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        refresh = request.query_params.get('refresh', 'false').lower() == 'true'
        data = get_forecast_dashboard_data(force_refresh=refresh)
        return Response({
            'summary': data['summary'],
            'timeline': data['timeline'],
            'forecasts': DemandForecastSerializer(data['forecasts'], many=True).data,
        })


class ProductReviewListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsAuthenticated()]
        return [AllowAny()]

    def get(self, request):
        qs = ProductReview.objects.select_related('customer', 'product')
        prod_id = request.query_params.get('product', '').strip()
        sentiment = request.query_params.get('sentiment', '').strip().upper()

        if prod_id and prod_id.isdigit():
            qs = qs.filter(product_id=int(prod_id))
        if sentiment in {
            ProductReview.SENTIMENT_POSITIVE,
            ProductReview.SENTIMENT_NEUTRAL,
            ProductReview.SENTIMENT_NEGATIVE,
        }:
            qs = qs.filter(sentiment_label=sentiment)

        summary = qs.aggregate(
            total=Count('review_id'),
            positive=Count('review_id', filter=Q(sentiment_label=ProductReview.SENTIMENT_POSITIVE)),
            neutral=Count('review_id', filter=Q(sentiment_label=ProductReview.SENTIMENT_NEUTRAL)),
            negative=Count('review_id', filter=Q(sentiment_label=ProductReview.SENTIMENT_NEGATIVE)),
            avg_rating=Avg('rating'),
        )
        reviews = qs.order_by('-created_at')[:50]
        return Response({
            'summary': {
                'total': summary['total'] or 0,
                'positive': summary['positive'] or 0,
                'neutral': summary['neutral'] or 0,
                'negative': summary['negative'] or 0,
                'avg_rating': round(float(summary['avg_rating'] or 0), 2),
            },
            'results': ProductReviewSerializer(reviews, many=True).data,
        })

    @transaction.atomic
    def post(self, request):
        serializer = ProductReviewCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        customer = getattr(request.user, 'customer_profile', None)
        if not customer:
            customer = Customer.objects.filter(email=request.user.email).first()
        if not customer:
            raise ValidationError('Only customer accounts can submit product reviews.')

        prod_id = serializer.validated_data['prod_id']
        try:
            product = Product.objects.select_for_update().get(pk=prod_id, is_active=True)
        except Product.DoesNotExist:
            return Response({'detail': 'Product not found.'}, status=status.HTTP_404_NOT_FOUND)

        rating = serializer.validated_data['rating']
        title = serializer.validated_data.get('title', '').strip()
        comment = serializer.validated_data['comment'].strip()

        nlp_result = classify_review_sentiment(f'{title} {comment}', rating=rating)
        review = ProductReview.objects.create(
            product=product,
            customer=customer,
            rating=rating,
            title=title,
            comment=comment,
            sentiment_label=nlp_result['sentiment_label'],
            sentiment_score=nlp_result['sentiment_score'],
            confidence=nlp_result['confidence'],
            key_phrases=nlp_result['key_phrases'],
            is_sample=False,
        )

        # Keep Product.rating synchronized with verified review averages
        avg_val = product.reviews.aggregate(avg=Avg('rating'))['avg']
        if avg_val is not None:
            product.rating = Decimal(str(round(float(avg_val), 2)))
            product.save(update_fields=['rating', 'updated_at'])

        return Response(ProductReviewSerializer(review).data, status=status.HTTP_201_CREATED)


class SentimentAnalyticsView(APIView):
    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        analytics = get_sentiment_analytics()
        return Response({
            'summary': analytics['summary'],
            'distribution': analytics['distribution'],
            'monthly_trends': analytics['monthly_trends'],
            'complaint_topics': analytics['complaint_topics'],
            'negative_keywords': analytics['negative_keywords'],
            'positive_highlights': analytics['positive_highlights'],
            'product_sentiment': analytics['product_sentiment'],
            'recent_reviews': ProductReviewSerializer(analytics['recent_reviews'], many=True).data,
        })


class SentimentAnalyzePreviewView(APIView):
    permission_classes = [IsManagerOrAdmin]

    def post(self, request):
        text = str(request.data.get('text', '')).strip()
        rating = request.data.get('rating')
        if not text:
            raise ValidationError('Please provide review text to analyze.')
        rating_int = int(rating) if rating is not None and str(rating).isdigit() else None
        return Response(classify_review_sentiment(text, rating=rating_int))
