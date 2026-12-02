import uuid
from decimal import Decimal
from django.core.cache import cache
from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError

from config.permissions import is_management_user
from payments.models import Payment
from products.models import InventoryLog, Product
from recommendations.models import ProductInteraction
from .models import Order, OrderItem


def _deduct_order_stock(order):
    """Deduct inventory for an order exactly once inside an active atomic transaction."""
    locked_order = Order.objects.select_for_update().get(pk=order.pk)
    if locked_order.stock_deducted:
        return locked_order

    items = list(locked_order.items.select_related('product').all())
    prod_ids = [item.product_id for item in items]
    products = {
        p.prod_id: p
        for p in Product.objects.select_for_update().filter(prod_id__in=prod_ids)
    }

    for item in items:
        product = products[item.product_id]
        if not product.is_active:
            raise ValidationError(f'Product "{product.name}" is no longer available.')
        if product.stock < item.quantity:
            raise ValidationError(
                f'Insufficient stock for "{product.name}". Available: {product.stock}, requested: {item.quantity}.'
            )

    for item in items:
        product = products[item.product_id]
        prev_stock = product.stock
        product.stock = prev_stock - item.quantity
        product.save(update_fields=['stock', 'updated_at'])
        InventoryLog.objects.create(
            product=product,
            change_amount=-item.quantity,
            previous_stock=prev_stock,
            new_stock=product.stock,
            reason=InventoryLog.REASON_ORDER_DEDUCTION,
            note=f'Order #{locked_order.order_id}',
        )
        ProductInteraction.objects.create(
            customer=locked_order.customer,
            product=product,
            interaction_type=ProductInteraction.TYPE_PURCHASE,
            is_sample=locked_order.is_sample,
        )

    locked_order.stock_deducted = True
    locked_order.save(update_fields=['stock_deducted'])
    return locked_order


def _restore_order_stock(order):
    """Restore inventory once for an order whose stock was previously deducted."""
    locked_order = Order.objects.select_for_update().get(pk=order.pk)
    if not locked_order.stock_deducted or locked_order.stock_restored:
        return locked_order

    items = list(locked_order.items.all())
    prod_ids = [item.product_id for item in items]
    products = {
        p.prod_id: p
        for p in Product.objects.select_for_update().filter(prod_id__in=prod_ids)
    }

    for item in items:
        product = products[item.product_id]
        prev_stock = product.stock
        product.stock = prev_stock + item.quantity
        product.save(update_fields=['stock', 'updated_at'])
        InventoryLog.objects.create(
            product=product,
            change_amount=item.quantity,
            previous_stock=prev_stock,
            new_stock=product.stock,
            reason=InventoryLog.REASON_CANCELLATION_RESTORE,
            note=f'Restored from Order #{locked_order.order_id}',
        )

    locked_order.stock_restored = True
    locked_order.save(update_fields=['stock_restored'])
    return locked_order


@transaction.atomic
def create_order(*, customer, items_data, shipping_data, payment_method=Payment.METHOD_CARD):
    if not items_data:
        raise ValidationError('Order must contain at least one item.')

    allowed_methods = {m[0] for m in Payment.METHOD_CHOICES}
    method = str(payment_method).upper()
    if method not in allowed_methods:
        raise ValidationError(f'Invalid payment method. Choose from: {", ".join(sorted(allowed_methods))}.')

    merged_quantities = {}
    for entry in items_data:
        prod_id = entry.get('prod_id') or entry.get('product_id')
        qty = entry.get('quantity')
        try:
            prod_id = int(prod_id)
            qty = int(qty)
        except (TypeError, ValueError):
            raise ValidationError('Each order item must have a valid product ID and integer quantity.')
        if qty <= 0:
            raise ValidationError('Item quantity must be greater than zero.')
        merged_quantities[prod_id] = merged_quantities.get(prod_id, 0) + qty

    products = {
        p.prod_id: p
        for p in Product.objects.select_for_update().filter(prod_id__in=merged_quantities.keys())
    }

    if len(products) != len(merged_quantities):
        raise ValidationError('One or more selected products do not exist.')

    total_amount = Decimal('0.00')
    order_items_to_create = []

    for prod_id, qty in merged_quantities.items():
        product = products[prod_id]
        if not product.is_active:
            raise ValidationError(f'"{product.name}" is currently unavailable.')
        if product.stock <= 0:
            raise ValidationError(f'"{product.name}" is out of stock.')
        if product.stock < qty:
            raise ValidationError(
                f'Insufficient stock for "{product.name}". Only {product.stock} left.'
            )
        line_total = product.price * qty
        total_amount += line_total
        order_items_to_create.append((product, qty, product.price))

    order = Order.objects.create(
        customer=customer,
        status=Order.STATUS_PENDING,
        total_amount=total_amount,
        shipping_name=shipping_data.get('shipping_name', customer.name),
        shipping_address=shipping_data.get('shipping_address', ''),
        shipping_city=shipping_data.get('shipping_city', customer.city),
        shipping_phone=shipping_data.get('shipping_phone', customer.phone),
        stock_deducted=False,
        stock_restored=False,
    )

    OrderItem.objects.bulk_create([
        OrderItem(order=order, product=prod, quantity=qty, price=unit_price)
        for prod, qty, unit_price in order_items_to_create
    ])

    Payment.objects.create(
        order=order,
        amount=total_amount,
        method=method,
        status=Payment.STATUS_PENDING,
        transaction_ref=f'PEND-{uuid.uuid4().hex[:10].upper()}',
    )

    cache.delete('rec_trend_scores_v1')
    return order


@transaction.atomic
def cancel_order(order, actor_user):
    locked_order = Order.objects.select_for_update().select_related('customer').get(pk=order.pk)
    is_mgr = is_management_user(actor_user)

    if not is_mgr and locked_order.customer.user_id != actor_user.id:
        raise PermissionDenied('You do not have permission to cancel this order.')

    if locked_order.status == Order.STATUS_CANCELLED:
        raise ValidationError('This order is already cancelled.')

    if not is_mgr and locked_order.status == Order.STATUS_COMPLETED:
        raise ValidationError('Completed orders cannot be cancelled directly. Please request a refund via support.')

    _restore_order_stock(locked_order)
    locked_order.status = Order.STATUS_CANCELLED
    locked_order.save(update_fields=['status'])
    cache.delete('rec_trend_scores_v1')
    return locked_order


@transaction.atomic
def update_order_status(order, new_status):
    locked_order = Order.objects.select_for_update().get(pk=order.pk)
    valid_statuses = {s[0] for s in Order.STATUS_CHOICES}
    target = str(new_status).upper()
    if target not in valid_statuses:
        raise ValidationError(f'Invalid status. Choose from: {", ".join(sorted(valid_statuses))}.')

    if locked_order.status == Order.STATUS_CANCELLED and target != Order.STATUS_CANCELLED:
        raise ValidationError('Cancelled orders cannot be reopened.')

    if target == locked_order.status:
        return locked_order

    if target == Order.STATUS_COMPLETED:
        _deduct_order_stock(locked_order)
        locked_order.status = Order.STATUS_COMPLETED
        locked_order.save(update_fields=['status'])
    elif target == Order.STATUS_CANCELLED:
        _restore_order_stock(locked_order)
        locked_order.status = Order.STATUS_CANCELLED
        locked_order.save(update_fields=['status'])
    else:
        locked_order.status = target
        locked_order.save(update_fields=['status'])

    return locked_order
