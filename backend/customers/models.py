from django.conf import settings
from django.db import models


class Customer(models.Model):
    LANG_EN = 'en'
    LANG_HI = 'hi'
    LANG_TE = 'te'
    LANGUAGE_CHOICES = [
        (LANG_EN, 'English'),
        (LANG_HI, 'Hindi'),
        (LANG_TE, 'Telugu'),
    ]

    cust_id = models.AutoField(primary_key=True)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='customer_profile',
        null=True,
        blank=True,
    )
    name = models.CharField(max_length=150)
    email = models.EmailField(unique=True, db_index=True)
    phone = models.CharField(max_length=30, blank=True, default='')
    city = models.CharField(max_length=100, blank=True, default='', db_index=True)
    preferred_language = models.CharField(
        max_length=10,
        choices=LANGUAGE_CHOICES,
        default=LANG_EN,
    )
    voice_speed = models.FloatField(default=1.0)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = 'customers'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['email'], name='idx_customers_email'),
            models.Index(fields=['city'], name='idx_customers_city'),
        ]

    def __str__(self):
        return f'{self.name} ({self.email})'
