from rest_framework import serializers
from .models import Payment


class PaymentSerializer(serializers.ModelSerializer):
    order_status = serializers.CharField(source='order.status', read_only=True)
    customer_name = serializers.CharField(source='order.customer.name', read_only=True)
    customer_email = serializers.CharField(source='order.customer.email', read_only=True)

    class Meta:
        model = Payment
        fields = [
            'payment_id',
            'order',
            'order_status',
            'customer_name',
            'customer_email',
            'amount',
            'method',
            'status',
            'transaction_ref',
            'is_sample',
            'created_at',
            'updated_at',
        ]


class PaymentProcessSerializer(serializers.Serializer):
    order_id = serializers.IntegerField(min_value=1)
    method = serializers.ChoiceField(choices=[c[0] for c in Payment.METHOD_CHOICES])
