from django.db import models
from django.db.models import Q
from customers.models import Customer
from products.models import Product


class AssistantSession(models.Model):
    session_id = models.AutoField(primary_key=True)
    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='assistant_sessions',
        db_column='cust_id',
    )
    session_key = models.CharField(max_length=64, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'ai_assistant_sessions'
        ordering = ['-updated_at']

    def __str__(self):
        return f'Assistant Session #{self.session_id}'


class AssistantMessage(models.Model):
    SENDER_USER = 'USER'
    SENDER_ASSISTANT = 'ASSISTANT'
    SENDER_CHOICES = [
        (SENDER_USER, 'User'),
        (SENDER_ASSISTANT, 'Assistant'),
    ]

    message_id = models.AutoField(primary_key=True)
    session = models.ForeignKey(
        AssistantSession,
        on_delete=models.CASCADE,
        related_name='messages',
        db_column='session_id',
    )
    sender = models.CharField(max_length=20, choices=SENDER_CHOICES)
    content = models.TextField()
    intent = models.CharField(max_length=40, blank=True, default='')
    referenced_products = models.JSONField(default=list, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = 'ai_assistant_messages'
        ordering = ['created_at', 'message_id']


class DemandForecast(models.Model):
    RISK_HEALTHY = 'HEALTHY'
    RISK_LOW = 'LOW'
    RISK_CRITICAL = 'CRITICAL'
    RISK_CHOICES = [
        (RISK_HEALTHY, 'Healthy'),
        (RISK_LOW, 'Low Stock Risk'),
        (RISK_CRITICAL, 'Critical Shortage'),
    ]

    TREND_GROWING = 'GROWING'
    TREND_STABLE = 'STABLE'
    TREND_DECLINING = 'DECLINING'
    TREND_CHOICES = [
        (TREND_GROWING, 'Growing'),
        (TREND_STABLE, 'Stable'),
        (TREND_DECLINING, 'Declining'),
    ]

    forecast_id = models.AutoField(primary_key=True)
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='demand_forecasts',
        db_column='prod_id',
    )
    predicted_7d_units = models.FloatField(default=0.0)
    predicted_30d_units = models.FloatField(default=0.0)
    daily_velocity = models.FloatField(default=0.0)
    historical_30d_units = models.IntegerField(default=0)
    current_stock_snapshot = models.PositiveIntegerField(default=0)
    projected_stockout_days = models.FloatField(null=True, blank=True)
    recommended_restock_qty = models.PositiveIntegerField(default=0)
    shortage_risk = models.CharField(max_length=20, choices=RISK_CHOICES, default=RISK_HEALTHY, db_index=True)
    trend_direction = models.CharField(max_length=20, choices=TREND_CHOICES, default=TREND_STABLE)
    confidence_score = models.FloatField(default=0.0)
    insufficient_data = models.BooleanField(default=False)
    explanation = models.TextField(blank=True, default='')
    model_name = models.CharField(max_length=80, default='Ridge-Velocity-TimeSeries-v1')
    generated_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = 'ai_demand_forecasts'
        ordering = ['-generated_at', '-predicted_30d_units']
        indexes = [
            models.Index(fields=['product', 'generated_at'], name='idx_forecast_prod_date'),
            models.Index(fields=['shortage_risk'], name='idx_forecast_risk'),
        ]

    def __str__(self):
        return f'Forecast {self.product.sku}: 7d={self.predicted_7d_units:.1f}, 30d={self.predicted_30d_units:.1f}'


class ProductReview(models.Model):
    SENTIMENT_POSITIVE = 'POSITIVE'
    SENTIMENT_NEUTRAL = 'NEUTRAL'
    SENTIMENT_NEGATIVE = 'NEGATIVE'
    SENTIMENT_CHOICES = [
        (SENTIMENT_POSITIVE, 'Positive'),
        (SENTIMENT_NEUTRAL, 'Neutral'),
        (SENTIMENT_NEGATIVE, 'Negative'),
    ]

    review_id = models.AutoField(primary_key=True)
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='reviews',
        db_column='prod_id',
    )
    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        related_name='reviews',
        db_column='cust_id',
    )
    rating = models.PositiveSmallIntegerField()
    title = models.CharField(max_length=180, blank=True, default='')
    comment = models.TextField()
    sentiment_label = models.CharField(max_length=20, choices=SENTIMENT_CHOICES, db_index=True)
    sentiment_score = models.FloatField(default=0.0)
    confidence = models.FloatField(default=0.0)
    key_phrases = models.JSONField(default=list, blank=True)
    is_sample = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = 'product_reviews'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['product', 'sentiment_label'], name='idx_reviews_prod_sent'),
            models.Index(fields=['sentiment_label', 'created_at'], name='idx_reviews_sent_date'),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(rating__gte=1) & Q(rating__lte=5), name='chk_review_rating_1_5'),
        ]

    def __str__(self):
        return f'Review #{self.review_id} ({self.sentiment_label}) - {self.product.name}'
