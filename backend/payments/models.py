from django.db import models
from django.db.models import Q
from orders.models import Order


class Payment(models.Model):
    METHOD_CASH = 'CASH'
    METHOD_UPI = 'UPI'
    METHOD_CARD = 'CARD'
    METHOD_CHOICES = [
        (METHOD_CASH, 'Cash'),
        (METHOD_UPI, 'UPI'),
        (METHOD_CARD, 'Card'),
    ]

    STATUS_PENDING = 'PENDING'
    STATUS_PAID = 'PAID'
    STATUS_REFUNDED = 'REFUNDED'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'Pending'),
        (STATUS_PAID, 'Paid'),
        (STATUS_REFUNDED, 'Refunded'),
    ]

    payment_id = models.AutoField(primary_key=True)
    order = models.ForeignKey(
        Order,
        on_delete=models.PROTECT,
        related_name='payments',
        db_column='order_id',
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    method = models.CharField(max_length=20, choices=METHOD_CHOICES, default=METHOD_CARD)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
        db_index=True,
    )
    transaction_ref = models.CharField(max_length=100, blank=True, default='')
    is_sample = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'payments'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['order', 'status'], name='idx_payments_order_status'),
            models.Index(fields=['method'], name='idx_payments_method'),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gte=0), name='chk_payments_amount_nonneg'),
        ]

    def __str__(self):
        return f'Payment #{self.payment_id} - Order #{self.order_id} ({self.status})'
