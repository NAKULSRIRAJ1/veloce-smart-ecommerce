from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.viewsets import GenericViewSet
from rest_framework.mixins import ListModelMixin, RetrieveModelMixin

from config.permissions import IsManagerOrAdmin, is_management_user
from .models import Payment
from .serializers import PaymentProcessSerializer, PaymentSerializer
from .services import process_demo_payment, refund_payment


class PaymentViewSet(ListModelMixin, RetrieveModelMixin, GenericViewSet):
    serializer_class = PaymentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        is_mgr = is_management_user(user)
        qs = Payment.objects.select_related('order', 'order__customer')

        if not is_mgr:
            customer = getattr(user, 'customer_profile', None)
            if not customer:
                return Payment.objects.none()
            qs = qs.filter(order__customer=customer)

        status_filter = self.request.query_params.get('status', '').strip().upper()
        method_filter = self.request.query_params.get('method', '').strip().upper()
        search = self.request.query_params.get('search', '').strip()

        if status_filter:
            qs = qs.filter(status=status_filter)
        if method_filter:
            qs = qs.filter(method=method_filter)
        if search:
            if search.isdigit():
                qs = qs.filter(
                    Q(payment_id=int(search))
                    | Q(order_id=int(search))
                    | Q(transaction_ref__icontains=search)
                )
            else:
                qs = qs.filter(
                    Q(transaction_ref__icontains=search)
                    | Q(order__customer__name__icontains=search)
                    | Q(order__customer__email__icontains=search)
                )
        return qs.order_by('-created_at', '-payment_id')

    def create(self, request, *args, **kwargs):
        serializer = PaymentProcessSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payment = process_demo_payment(
            order_id=serializer.validated_data['order_id'],
            method=serializer.validated_data['method'],
            actor_user=request.user,
        )
        fresh = Payment.objects.select_related('order', 'order__customer').get(pk=payment.pk)
        return Response(PaymentSerializer(fresh).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], permission_classes=[IsManagerOrAdmin], url_path='refund')
    def refund(self, request, pk=None):
        payment = refund_payment(payment_id=pk)
        fresh = Payment.objects.select_related('order', 'order__customer').get(pk=payment.pk)
        return Response(PaymentSerializer(fresh).data, status=status.HTTP_200_OK)
