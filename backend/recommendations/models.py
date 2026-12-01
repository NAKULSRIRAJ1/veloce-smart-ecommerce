from django.db import models
from customers.models import Customer
from products.models import Product


class RecommendationLog(models.Model):
    ALGO_CONTENT = 'CONTENT'
    ALGO_COLLABORATIVE = 'COLLABORATIVE'
    ALGO_TREND = 'TREND'
    ALGO_HYBRID = 'HYBRID'
    ALGO_CHOICES = [
        (ALGO_CONTENT, 'Content-Based'),
        (ALGO_COLLABORATIVE, 'Collaborative Filtering'),
        (ALGO_TREND, 'Trend-Based'),
        (ALGO_HYBRID, 'Hybrid'),
    ]

    rec_id = models.AutoField(primary_key=True)
    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='recommendation_logs',
        db_column='cust_id',
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='recommendation_logs',
        db_column='prod_id',
    )
    algorithm_type = models.CharField(max_length=30, choices=ALGO_CHOICES, db_index=True)
    score = models.FloatField(default=0.0)
    is_sample = models.BooleanField(default=False, db_index=True)
    rec_date = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = 'recommendation_logs'
        ordering = ['-rec_date']
        indexes = [
            models.Index(fields=['customer', 'algorithm_type'], name='idx_reclog_cust_algo'),
            models.Index(fields=['rec_date'], name='idx_reclog_date'),
        ]

    def __str__(self):
        return f'{self.algorithm_type} -> {self.product.name} ({self.score:.3f})'


class ProductInteraction(models.Model):
    TYPE_VIEW = 'VIEW'
    TYPE_ADD_TO_CART = 'ADD_TO_CART'
    TYPE_PURCHASE = 'PURCHASE'
    TYPE_CHOICES = [
        (TYPE_VIEW, 'View'),
        (TYPE_ADD_TO_CART, 'Add to Cart'),
        (TYPE_PURCHASE, 'Purchase'),
    ]

    interaction_id = models.AutoField(primary_key=True)
    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        related_name='interactions',
        db_column='cust_id',
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='interactions',
        db_column='prod_id',
    )
    interaction_type = models.CharField(max_length=20, choices=TYPE_CHOICES, db_index=True)
    is_sample = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = 'product_interactions'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['customer', 'product'], name='idx_inter_cust_prod'),
            models.Index(fields=['interaction_type', 'created_at'], name='idx_inter_type_date'),
        ]

    def __str__(self):
        return f'Cust #{self.customer_id} {self.interaction_type} Prod #{self.product_id}'
