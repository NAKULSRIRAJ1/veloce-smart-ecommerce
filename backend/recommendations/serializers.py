from rest_framework import serializers
from products.serializers import ProductSerializer
from .models import ProductInteraction, RecommendationLog


class RecommendationItemSerializer(serializers.Serializer):
    product = ProductSerializer()
    score = serializers.FloatField()
    algorithm = serializers.CharField()
    reason = serializers.CharField()
    breakdown = serializers.DictField(required=False)


class RecommendationLogSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source='customer.name', read_only=True, default='Guest')
    customer_email = serializers.CharField(source='customer.email', read_only=True, default='')
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    category_name = serializers.CharField(source='product.category.name', read_only=True)

    class Meta:
        model = RecommendationLog
        fields = [
            'rec_id',
            'customer',
            'customer_name',
            'customer_email',
            'product',
            'product_name',
            'product_sku',
            'category_name',
            'algorithm_type',
            'score',
            'is_sample',
            'rec_date',
        ]


class ProductInteractionInputSerializer(serializers.Serializer):
    prod_id = serializers.IntegerField(min_value=1)
    interaction_type = serializers.ChoiceField(choices=[c[0] for c in ProductInteraction.TYPE_CHOICES])
