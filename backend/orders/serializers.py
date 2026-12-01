from rest_framework import serializers
from payments.models import Payment
from .models import Order, OrderItem


class OrderItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    product_image = serializers.CharField(source='product.image_url', read_only=True)
    line_total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = OrderItem
        fields = [
            'item_id',
            'product',
            'product_name',
            'product_sku',
            'product_image',
            'quantity',
            'price',
            'line_total',
        ]


class OrderPaymentSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = ['payment_id', 'amount', 'method', 'status', 'transaction_ref', 'created_at']


class OrderSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source='customer.name', read_only=True)
    customer_email = serializers.CharField(source='customer.email', read_only=True)
    items = OrderItemSerializer(many=True, read_only=True)
    payment = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'order_id',
            'customer',
            'customer_name',
            'customer_email',
            'order_date',
            'status',
            'total_amount',
            'shipping_name',
            'shipping_address',
            'shipping_city',
            'shipping_phone',
            'stock_deducted',
            'stock_restored',
            'is_sample',
            'items',
            'payment',
        ]

    def get_payment(self, obj):
        payment = obj.payments.order_by('-created_at').first()
        if not payment:
            return None
        return OrderPaymentSummarySerializer(payment).data


class OrderCreateItemInputSerializer(serializers.Serializer):
    prod_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1)


class OrderCreateSerializer(serializers.Serializer):
    items = OrderCreateItemInputSerializer(many=True, min_length=1)
    shipping_name = serializers.CharField(max_length=150)
    shipping_address = serializers.CharField()
    shipping_city = serializers.CharField(max_length=100)
    shipping_phone = serializers.CharField(max_length=30)
    payment_method = serializers.ChoiceField(
        choices=[c[0] for c in Payment.METHOD_CHOICES],
        default=Payment.METHOD_CARD,
    )
