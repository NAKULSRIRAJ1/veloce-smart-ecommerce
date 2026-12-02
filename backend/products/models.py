from django.db import models
from django.db.models import Q


class Category(models.Model):
    category_id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=120, unique=True)
    description = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'categories'
        ordering = ['name']
        verbose_name_plural = 'Categories'

    def __str__(self):
        return self.name


class Product(models.Model):
    prod_id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=200, db_index=True)
    sku = models.CharField(max_length=64, unique=True, db_index=True)
    description = models.TextField(blank=True, default='')
    price = models.DecimalField(max_digits=12, decimal_places=2)
    stock = models.PositiveIntegerField(default=0, db_index=True)
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name='products',
        db_column='category_id',
    )
    image_url = models.URLField(max_length=500, blank=True, default='')
    rating = models.DecimalField(max_digits=3, decimal_places=2, default=4.50)
    brand = models.CharField(max_length=120, blank=True, default='')
    specifications = models.JSONField(default=dict, blank=True)
    warranty_info = models.CharField(max_length=255, blank=True, default='')
    compatibility_tags = models.JSONField(default=list, blank=True)
    discount_percent = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    is_active = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'products'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['category', 'price'], name='idx_products_cat_price'),
            models.Index(fields=['stock'], name='idx_products_stock'),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(price__gte=0), name='chk_products_price_nonneg'),
            models.CheckConstraint(condition=Q(stock__gte=0), name='chk_products_stock_nonneg'),
            models.CheckConstraint(
                condition=Q(discount_percent__gte=0) & Q(discount_percent__lte=90),
                name='chk_products_discount_range',
            ),
        ]

    def __str__(self):
        return f'{self.name} ({self.sku})'


class InventoryLog(models.Model):
    REASON_RESTOCK = 'RESTOCK'
    REASON_ORDER_DEDUCTION = 'ORDER_DEDUCTION'
    REASON_CANCELLATION_RESTORE = 'CANCELLATION_RESTORE'
    REASON_MANUAL_ADJUSTMENT = 'MANUAL_ADJUSTMENT'
    REASON_CHOICES = [
        (REASON_RESTOCK, 'Restock'),
        (REASON_ORDER_DEDUCTION, 'Order Deduction'),
        (REASON_CANCELLATION_RESTORE, 'Cancellation Restore'),
        (REASON_MANUAL_ADJUSTMENT, 'Manual Adjustment'),
    ]

    log_id = models.AutoField(primary_key=True)
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='inventory_logs',
        db_column='prod_id',
    )
    change_amount = models.IntegerField()
    previous_stock = models.PositiveIntegerField()
    new_stock = models.PositiveIntegerField()
    reason = models.CharField(max_length=40, choices=REASON_CHOICES)
    note = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = 'inventory_logs'
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.product.sku}: {self.change_amount:+d} ({self.reason})'
