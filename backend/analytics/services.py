from datetime import datetime
from decimal import Decimal
from django.conf import settings
from django.db.models import Avg, Count, DecimalField, F, Q, Sum, Value
from django.db.models.functions import Coalesce, TruncMonth
from django.utils.dateparse import parse_date

from customers.models import Customer
from orders.models import Order, OrderItem
from payments.models import Payment
from products.models import Category, Product


def _apply_date_filter(qs, field_name, start_date=None, end_date=None):
    if start_date:
        parsed_start = parse_date(start_date)
        if parsed_start:
            qs = qs.filter(**{f'{field_name}__date__gte': parsed_start})
    if end_date:
        parsed_end = parse_date(end_date)
        if parsed_end:
            qs = qs.filter(**{f'{field_name}__date__lte': parsed_end})
    return qs


def get_overview_metrics(start_date=None, end_date=None):
    orders_qs = _apply_date_filter(Order.objects.all(), 'order_date', start_date, end_date)
    payments_qs = _apply_date_filter(Payment.objects.all(), 'created_at', start_date, end_date)

    # Business rule: Recognized revenue includes only PAID payments on non-CANCELLED orders
    valid_paid_payments = payments_qs.filter(status=Payment.STATUS_PAID).exclude(
        order__status=Order.STATUS_CANCELLED
    )
    total_revenue = valid_paid_payments.aggregate(
        total=Coalesce(Sum('amount'), Value(Decimal('0.00'), output_field=DecimalField(max_digits=12, decimal_places=2)))
    )['total']

    total_orders = orders_qs.count()
    completed_orders = orders_qs.filter(status=Order.STATUS_COMPLETED).count()
    pending_orders = orders_qs.filter(status=Order.STATUS_PENDING).count()
    cancelled_orders = orders_qs.filter(status=Order.STATUS_CANCELLED).count()

    avg_order_value = orders_qs.exclude(status=Order.STATUS_CANCELLED).aggregate(
        avg=Coalesce(Avg('total_amount'), Value(Decimal('0.00'), output_field=DecimalField(max_digits=12, decimal_places=2)))
    )['avg']

    threshold = getattr(settings, 'LOW_STOCK_THRESHOLD', 10)
    total_products = Product.objects.filter(is_active=True).count()
    low_stock_products = Product.objects.filter(is_active=True, stock__gt=0, stock__lte=threshold).count()
    out_of_stock_products = Product.objects.filter(is_active=True, stock=0).count()
    total_customers = Customer.objects.count()

    payment_dist_raw = (
        payments_qs.values('status')
        .annotate(count=Count('payment_id'), amount=Coalesce(Sum('amount'), Value(Decimal('0.00'))))
        .order_by('status')
    )
    payment_distribution = [
        {'status': row['status'], 'count': row['count'], 'amount': float(row['amount'])}
        for row in payment_dist_raw
    ]

    return {
        'total_revenue': float(total_revenue),
        'total_orders': total_orders,
        'completed_orders': completed_orders,
        'pending_orders': pending_orders,
        'cancelled_orders': cancelled_orders,
        'total_customers': total_customers,
        'total_products': total_products,
        'low_stock_products': low_stock_products,
        'out_of_stock_products': out_of_stock_products,
        'avg_order_value': round(float(avg_order_value), 2),
        'payment_status_distribution': payment_distribution,
        'revenue_rule': 'Sum of PAID payments excluding CANCELLED orders and REFUNDED transactions.',
    }


def get_monthly_revenue_and_orders(start_date=None, end_date=None):
    orders_qs = _apply_date_filter(Order.objects.all(), 'order_date', start_date, end_date)
    payments_qs = _apply_date_filter(
        Payment.objects.filter(status=Payment.STATUS_PAID).exclude(order__status=Order.STATUS_CANCELLED),
        'order__order_date',
        start_date,
        end_date,
    )

    revenue_by_month = {
        row['month'].strftime('%Y-%m'): float(row['revenue'])
        for row in payments_qs.annotate(month=TruncMonth('order__order_date'))
        .values('month')
        .annotate(revenue=Coalesce(Sum('amount'), Value(Decimal('0.00'))))
        .order_by('month')
        if row['month']
    }

    orders_by_month = (
        orders_qs.annotate(month=TruncMonth('order_date'))
        .values('month')
        .annotate(
            total_orders=Count('order_id'),
            completed_orders=Count('order_id', filter=Q(status=Order.STATUS_COMPLETED)),
            cancelled_orders=Count('order_id', filter=Q(status=Order.STATUS_CANCELLED)),
            active_order_value=Coalesce(
                Sum('total_amount', filter=~Q(status=Order.STATUS_CANCELLED)),
                Value(Decimal('0.00')),
            ),
        )
        .order_by('month')
    )

    series = []
    for row in orders_by_month:
        if not row['month']:
            continue
        key = row['month'].strftime('%Y-%m')
        label = row['month'].strftime('%b %Y')
        series.append({
            'month': key,
            'label': label,
            'revenue': revenue_by_month.get(key, 0.0),
            'orders': row['total_orders'],
            'completed_orders': row['completed_orders'],
            'cancelled_orders': row['cancelled_orders'],
            'gross_value': float(row['active_order_value']),
        })

    return {'monthly_series': series}


def get_top_products_and_categories(start_date=None, end_date=None, limit=10):
    items_qs = OrderItem.objects.exclude(order__status=Order.STATUS_CANCELLED).exclude(
        order__payments__status=Payment.STATUS_REFUNDED
    )
    items_qs = _apply_date_filter(items_qs, 'order__order_date', start_date, end_date)

    top_products_raw = (
        items_qs.values(
            'product_id',
            'product__name',
            'product__sku',
            'product__category__name',
            'product__stock',
        )
        .annotate(
            units_sold=Coalesce(Sum('quantity'), Value(0)),
            revenue=Coalesce(
                Sum(F('quantity') * F('price'), output_field=DecimalField(max_digits=12, decimal_places=2)),
                Value(Decimal('0.00')),
            ),
        )
        .order_by('-units_sold', '-revenue')[:limit]
    )

    top_products = [
        {
            'prod_id': row['product_id'],
            'name': row['product__name'],
            'sku': row['product__sku'],
            'category': row['product__category__name'],
            'stock': row['product__stock'],
            'units_sold': row['units_sold'],
            'revenue': float(row['revenue']),
        }
        for row in top_products_raw
    ]

    trending_categories_raw = (
        items_qs.values('product__category_id', 'product__category__name')
        .annotate(
            units_sold=Coalesce(Sum('quantity'), Value(0)),
            revenue=Coalesce(
                Sum(F('quantity') * F('price'), output_field=DecimalField(max_digits=12, decimal_places=2)),
                Value(Decimal('0.00')),
            ),
            order_count=Count('order_id', distinct=True),
        )
        .order_by('-revenue', '-units_sold')
    )

    trending_categories = [
        {
            'category_id': row['product__category_id'],
            'category': row['product__category__name'],
            'units_sold': row['units_sold'],
            'revenue': float(row['revenue']),
            'order_count': row['order_count'],
        }
        for row in trending_categories_raw
    ]

    return {
        'top_products': top_products,
        'trending_categories': trending_categories,
    }


def get_customer_trends(start_date=None, end_date=None):
    orders_qs = _apply_date_filter(
        Order.objects.exclude(status=Order.STATUS_CANCELLED),
        'order_date',
        start_date,
        end_date,
    )

    frequent_customers_raw = (
        orders_qs.values('customer_id', 'customer__name', 'customer__email', 'customer__city')
        .annotate(
            order_count=Count('order_id'),
            total_spent=Coalesce(Sum('total_amount'), Value(Decimal('0.00'))),
            avg_order_value=Coalesce(Avg('total_amount'), Value(Decimal('0.00'))),
        )
        .order_by('-order_count', '-total_spent')[:10]
    )

    frequent_customers = [
        {
            'cust_id': row['customer_id'],
            'name': row['customer__name'],
            'email': row['customer__email'],
            'city': row['customer__city'],
            'order_count': row['order_count'],
            'total_spent': float(row['total_spent']),
            'avg_order_value': round(float(row['avg_order_value']), 2),
        }
        for row in frequent_customers_raw
    ]

    monthly_purchase_trends_raw = (
        orders_qs.annotate(month=TruncMonth('order_date'))
        .values('month')
        .annotate(
            active_customers=Count('customer_id', distinct=True),
            orders=Count('order_id'),
        )
        .order_by('month')
    )

    purchase_trends = [
        {
            'month': row['month'].strftime('%Y-%m'),
            'label': row['month'].strftime('%b %Y'),
            'active_customers': row['active_customers'],
            'orders': row['orders'],
            'orders_per_customer': round(row['orders'] / row['active_customers'], 2) if row['active_customers'] else 0,
        }
        for row in monthly_purchase_trends_raw
        if row['month']
    ]

    total_customers = Customer.objects.count()
    repeat_customers = (
        orders_qs.values('customer_id')
        .annotate(cnt=Count('order_id'))
        .filter(cnt__gte=2)
        .count()
    )

    return {
        'frequent_customers': frequent_customers,
        'purchase_trends': purchase_trends,
        'total_customers': total_customers,
        'repeat_customers': repeat_customers,
    }


def get_inventory_analytics():
    threshold = getattr(settings, 'LOW_STOCK_THRESHOLD', 10)
    products = Product.objects.select_related('category').filter(is_active=True).order_by('stock', 'name')

    low_stock = []
    out_of_stock = []
    healthy_count = 0

    for p in products:
        entry = {
            'prod_id': p.prod_id,
            'name': p.name,
            'sku': p.sku,
            'category': p.category.name,
            'stock': p.stock,
            'price': float(p.price),
        }
        if p.stock == 0:
            out_of_stock.append(entry)
        elif p.stock <= threshold:
            low_stock.append(entry)
        else:
            healthy_count += 1

    return {
        'low_stock_threshold': threshold,
        'healthy_count': healthy_count,
        'low_stock_count': len(low_stock),
        'out_of_stock_count': len(out_of_stock),
        'low_stock_products': low_stock,
        'out_of_stock_products': out_of_stock,
    }



def get_recent_activity(limit=12):
    """Aggregate recent live operational events across Orders, Payments, and Inventory."""
    from products.models import InventoryLog
    from ai_engine.models import ProductReview

    events = []

    for order in Order.objects.select_related('customer').order_by('-order_date')[:6]:
        events.append({
            'id': f'order-{order.order_id}',
            'type': 'ORDER',
            'title': f'Order #{order.order_id} ({order.status})',
            'detail': f'{order.customer.name} · ${float(order.total_amount):,.2f}',
            'status': order.status,
            'timestamp': order.order_date,
        })

    for pay in Payment.objects.select_related('order', 'order__customer').order_by('-created_at')[:5]:
        events.append({
            'id': f'pay-{pay.payment_id}',
            'type': 'PAYMENT',
            'title': f'Payment #{pay.payment_id} ({pay.method} · {pay.status})',
            'detail': f'Order #{pay.order_id} · ${float(pay.amount):,.2f}',
            'status': pay.status,
            'timestamp': pay.created_at,
        })

    for log in InventoryLog.objects.select_related('product').order_by('-created_at')[:5]:
        sign = '+' if log.change_amount > 0 else ''
        events.append({
            'id': f'inv-{log.log_id}',
            'type': 'INVENTORY',
            'title': f'{log.product.name} ({sign}{log.change_amount} stock)',
            'detail': f'{log.reason} · {log.previous_stock} → {log.new_stock} units',
            'status': log.reason,
            'timestamp': log.created_at,
        })

    for rev in ProductReview.objects.select_related('product', 'customer').order_by('-created_at')[:4]:
        events.append({
            'id': f'rev-{rev.review_id}',
            'type': 'REVIEW',
            'title': f'Review on {rev.product.name} ({rev.sentiment_label})',
            'detail': f'{rev.customer.name} rated {rev.rating}/5',
            'status': rev.sentiment_label,
            'timestamp': rev.created_at,
        })

    events.sort(key=lambda e: e['timestamp'], reverse=True)
    return {
        'events': [
            {
                **e,
                'timestamp': e['timestamp'].isoformat() if e['timestamp'] else None,
            }
            for e in events[:limit]
        ]
    }
