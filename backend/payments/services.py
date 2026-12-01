import uuid
from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError

from config.permissions import is_management_user
from orders.models import Order
from orders.services import _deduct_order_stock, _restore_order_stock
from .models import Payment


@transaction.atomic
def process_demo_payment(*, order_id, method, actor_user):
    """
    Simulate payment confirmation for an order inside an atomic DB transaction.
    Never stores sensitive card/UPI credentials; generates a simulated transaction reference.
    """
    try:
        order = Order.objects.select_for_update().select_related('customer').get(pk=order_id)
    except Order.DoesNotExist:
        raise ValidationError('Order not found.')

    is_mgr = is_management_user(actor_user)
    if not is_mgr and order.customer.user_id != actor_user.id:
        raise PermissionDenied('You cannot process payment for another customer\'s order.')

    if order.status == Order.STATUS_CANCELLED:
        raise ValidationError('Cannot pay for a cancelled order.')

    allowed_methods = {m[0] for m in Payment.METHOD_CHOICES}
    selected_method = str(method).upper()
    if selected_method not in allowed_methods:
        raise ValidationError(f'Invalid payment method. Choose from: {", ".join(sorted(allowed_methods))}.')

    payment = order.payments.select_for_update().order_by('-created_at').first()
    if payment:
        if payment.status == Payment.STATUS_PAID:
            raise ValidationError('Payment has already been completed for this order.')
        if payment.status == Payment.STATUS_REFUNDED:
            raise ValidationError('This order\'s payment has already been refunded.')
    else:
        payment = Payment.objects.create(
            order=order,
            amount=order.total_amount,
            method=selected_method,
            status=Payment.STATUS_PENDING,
        )

    # Deduct stock atomically as part of the successful payment workflow
    _deduct_order_stock(order)

    payment.method = selected_method
    payment.status = Payment.STATUS_PAID
    payment.transaction_ref = f'SIM-{selected_method}-{uuid.uuid4().hex[:8].upper()}'
    payment.save(update_fields=['method', 'status', 'transaction_ref', 'updated_at'])

    return payment


@transaction.atomic
def refund_payment(*, payment_id):
    """
    Admin-only refund workflow.
    Prevents duplicate refunds, updates payment status to REFUNDED,
    cancels the order, and restores stock at most once.
    """
    try:
        payment = Payment.objects.select_for_update().select_related('order').get(pk=payment_id)
    except Payment.DoesNotExist:
        raise ValidationError('Payment record not found.')

    if payment.status == Payment.STATUS_REFUNDED:
        raise ValidationError('Duplicate refund blocked: this payment has already been refunded.')

    if payment.status != Payment.STATUS_PAID:
        raise ValidationError('Only PAID transactions are eligible for a refund.')

    payment.status = Payment.STATUS_REFUNDED
    payment.save(update_fields=['status', 'updated_at'])

    order = Order.objects.select_for_update().get(pk=payment.order_id)
    _restore_order_stock(order)
    if order.status != Order.STATUS_CANCELLED:
        order.status = Order.STATUS_CANCELLED
        order.save(update_fields=['status'])

    return payment
