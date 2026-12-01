from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet

from config.permissions import is_management_user
from customers.models import Customer
from .models import Order
from .serializers import OrderCreateSerializer, OrderSerializer
from .services import cancel_order, create_order, update_order_status


class OrderViewSet(ModelViewSet):
    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'patch', 'head', 'options']

    def get_queryset(self):
        user = self.request.user
        is_mgr = is_management_user(user)
        qs = Order.objects.select_related('customer').prefetch_related('items__product', 'payments')

        if not is_mgr:
            customer = getattr(user, 'customer_profile', None)
            if not customer:
                return Order.objects.none()
            qs = qs.filter(customer=customer)

        status_filter = self.request.query_params.get('status', '').strip().upper()
        search = self.request.query_params.get('search', '').strip()
        if status_filter:
            qs = qs.filter(status=status_filter)
        if search:
            if search.isdigit():
                qs = qs.filter(Q(order_id=int(search)) | Q(customer__name__icontains=search))
            else:
                qs = qs.filter(
                    Q(customer__name__icontains=search)
                    | Q(customer__email__icontains=search)
                )
        return qs.order_by('-order_date', '-order_id')

    def create(self, request, *args, **kwargs):
        serializer = OrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        customer = getattr(request.user, 'customer_profile', None)
        if not customer:
            customer = Customer.objects.filter(email=request.user.email).first()
        if not customer:
            raise ValidationError('A customer profile is required to place orders.')

        data = serializer.validated_data
        order = create_order(
            customer=customer,
            items_data=data['items'],
            shipping_data={
                'shipping_name': data['shipping_name'],
                'shipping_address': data['shipping_address'],
                'shipping_city': data['shipping_city'],
                'shipping_phone': data['shipping_phone'],
            },
            payment_method=data['payment_method'],
        )
        fresh = Order.objects.select_related('customer').prefetch_related('items__product', 'payments').get(pk=order.pk)
        return Response(OrderSerializer(fresh).data, status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        if not is_management_user(request.user):
            raise PermissionDenied('Only store managers or administrators can update order status.')
        order = self.get_object()
        new_status = request.data.get('status')
        if not new_status:
            raise ValidationError('Status field is required.')
        updated = update_order_status(order, new_status)
        fresh = Order.objects.select_related('customer').prefetch_related('items__product', 'payments').get(pk=updated.pk)
        return Response(OrderSerializer(fresh).data)

    @action(detail=True, methods=['post'], url_path='cancel')
    def cancel(self, request, pk=None):
        order = self.get_object()
        updated = cancel_order(order, request.user)
        fresh = Order.objects.select_related('customer').prefetch_related('items__product', 'payments').get(pk=updated.pk)
        return Response(OrderSerializer(fresh).data, status=status.HTTP_200_OK)
