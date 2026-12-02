from rest_framework import serializers
from .models import AssistantMessage, DemandForecast, ProductReview


class AssistantChatInputSerializer(serializers.Serializer):
    query = serializers.CharField(max_length=1000)
    session_key = serializers.CharField(max_length=64, required=False, allow_blank=True)


class AssistantMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = AssistantMessage
        fields = [
            'message_id',
            'sender',
            'content',
            'intent',
            'referenced_products',
            'metadata',
            'created_at',
        ]


class DemandForecastSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    category_name = serializers.CharField(source='product.category.name', read_only=True)
    live_stock = serializers.IntegerField(source='product.stock', read_only=True)
    price = serializers.DecimalField(source='product.price', max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = DemandForecast
        fields = [
            'forecast_id',
            'product',
            'product_name',
            'product_sku',
            'category_name',
            'price',
            'live_stock',
            'predicted_7d_units',
            'predicted_30d_units',
            'daily_velocity',
            'historical_30d_units',
            'current_stock_snapshot',
            'projected_stockout_days',
            'recommended_restock_qty',
            'shortage_risk',
            'trend_direction',
            'confidence_score',
            'insufficient_data',
            'explanation',
            'model_name',
            'generated_at',
        ]


class ProductReviewSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source='customer.name', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_sku = serializers.CharField(source='product.sku', read_only=True)

    class Meta:
        model = ProductReview
        fields = [
            'review_id',
            'product',
            'product_name',
            'product_sku',
            'customer',
            'customer_name',
            'rating',
            'title',
            'comment',
            'sentiment_label',
            'sentiment_score',
            'confidence',
            'key_phrases',
            'is_sample',
            'created_at',
        ]


class ProductReviewCreateSerializer(serializers.Serializer):
    prod_id = serializers.IntegerField(min_value=1)
    rating = serializers.IntegerField(min_value=1, max_value=5)
    title = serializers.CharField(max_length=180, required=False, allow_blank=True, default='')
    comment = serializers.CharField(min_length=5, max_length=2000)
