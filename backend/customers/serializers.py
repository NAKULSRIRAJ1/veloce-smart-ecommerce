from django.db import transaction
from rest_framework import serializers
from accounts.models import User
from .models import Customer


class CustomerSerializer(serializers.ModelSerializer):
    total_orders = serializers.IntegerField(read_only=True, default=0)
    total_spent = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True, default=0)

    class Meta:
        model = Customer
        fields = [
            'cust_id',
            'name',
            'email',
            'phone',
            'city',
            'preferred_language',
            'voice_speed',
            'created_at',
            'total_orders',
            'total_spent',
        ]
        read_only_fields = ['cust_id', 'created_at']

    def validate_email(self, value):
        normalized = value.strip().lower()
        qs = Customer.objects.filter(email=normalized)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError('A customer with this email already exists.')
        return normalized

    @transaction.atomic
    def update(self, instance, validated_data):
        for attr, value in validated_data.items():
            setattr(instance, attr, value.strip() if isinstance(value, str) else value)
        instance.save()
        if instance.user:
            instance.user.name = instance.name
            instance.user.email = instance.email
            instance.user.save(update_fields=['name', 'email'])
        return instance
