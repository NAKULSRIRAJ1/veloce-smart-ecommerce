from django.db import transaction
from django.db.models import Count, DecimalField, Q, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet

from config.permissions import IsManagerOrAdmin
from orders.models import Order
from .models import Customer
from .serializers import CustomerSerializer


class CustomerViewSet(ModelViewSet):
    """Manager & Admin CRUD and profile/order-history inspection for customers."""

    serializer_class = CustomerSerializer
    permission_classes = [IsManagerOrAdmin]
    http_method_names = ['get', 'put', 'patch', 'delete', 'head', 'options']

    def get_queryset(self):
        qs = Customer.objects.annotate(
            total_orders=Count('orders', distinct=True),
            total_spent=Coalesce(
                Sum('orders__total_amount', filter=Q(orders__status=Order.STATUS_COMPLETED)),
                Value(0, output_field=DecimalField(max_digits=12, decimal_places=2)),
            ),
        )
        search = self.request.query_params.get('search', '').strip()
        city = self.request.query_params.get('city', '').strip()

        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(email__icontains=search)
                | Q(phone__icontains=search)
                | Q(city__icontains=search)
            )
        if city:
            qs = qs.filter(city__iexact=city)
        return qs.order_by('-created_at')

    @action(detail=True, methods=['get'], url_path='orders')
    def orders(self, request, pk=None):
        customer = self.get_object()
        from orders.serializers import OrderSerializer

        orders_qs = customer.orders.prefetch_related('items__product', 'payments').order_by('-order_date')
        serializer = OrderSerializer(orders_qs, many=True)
        return Response(serializer.data)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        customer = self.get_object()
        # Business rule: prevent deleting customers with existing orders to preserve financial audit trail
        if customer.orders.exists():
            return Response(
                {'detail': 'Cannot delete customer with existing order history. Financial records must be preserved.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user = customer.user
        customer.delete()
        if user and not user.is_superuser:
            user.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
