from django.db import models
from django.db.models import Q
from customers.models import Customer
from products.models import Product


class Order(models.Model):
    STATUS_PENDING = 'PENDING'
    STATUS_COMPLETED = 'COMPLETED'
    STATUS_CANCELLED = 'CANCELLED'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'Pending'),
        (STATUS_COMPLETED, 'Completed'),
        (STATUS_CANCELLED, 'Cancelled'),
    ]

    order_id = models.AutoField(primary_key=True)
    customer = models.ForeignKey(
        Customer,
        on_delete=models.PROTECT,
        related_name='orders',
        db_column='cust_id',
    )
    order_date = models.DateTimeField(auto_now_add=True, db_index=True)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
        db_index=True,
    )
    total_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    shipping_name = models.CharField(max_length=150, blank=True, default='')
    shipping_address = models.TextField(blank=True, default='')
    shipping_city = models.CharField(max_length=100, blank=True, default='')
    shipping_phone = models.CharField(max_length=30, blank=True, default='')
    stock_deducted = models.BooleanField(default=False)
    stock_restored = models.BooleanField(default=False)
    is_sample = models.BooleanField(default=False, db_index=True)

    class Meta:
        db_table = 'orders'
        ordering = ['-order_date']
        indexes = [
            models.Index(fields=['customer', 'order_date'], name='idx_orders_cust_date'),
            models.Index(fields=['status', 'order_date'], name='idx_orders_status_date'),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(total_amount__gte=0), name='chk_orders_total_nonneg'),
        ]

    def __str__(self):
        return f'Order #{self.order_id} ({self.status})'


class OrderItem(models.Model):
    item_id = models.AutoField(primary_key=True)
    order = models.ForeignKey(
        Order,
        on_delete=models.CASCADE,
        related_name='items',
        db_column='order_id',
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name='order_items',
        db_column='prod_id',
    )
    quantity = models.PositiveIntegerField()
    price = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        db_table = 'order_items'
        indexes = [
            models.Index(fields=['order'], name='idx_order_items_order'),
            models.Index(fields=['product'], name='idx_order_items_product'),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gt=0), name='chk_order_items_qty_pos'),
            models.CheckConstraint(condition=Q(price__gte=0), name='chk_order_items_price_nonneg'),
        ]

    @property
    def line_total(self):
        return self.price * self.quantity

    def __str__(self):
        return f'Order #{self.order_id} - {self.product.name} x{self.quantity}'
