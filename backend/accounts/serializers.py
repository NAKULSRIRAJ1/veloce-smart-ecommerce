from django.contrib.auth import authenticate
from django.db import transaction
from rest_framework import serializers
from customers.models import Customer
from .models import User


class UserProfileSerializer(serializers.ModelSerializer):
    cust_id = serializers.SerializerMethodField()
    phone = serializers.SerializerMethodField()
    city = serializers.SerializerMethodField()
    preferred_language = serializers.SerializerMethodField()
    voice_speed = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'email', 'name', 'role', 'cust_id', 'phone', 'city', 'preferred_language', 'voice_speed', 'date_joined']
        read_only_fields = ['id', 'email', 'role', 'cust_id', 'date_joined']

    def get_cust_id(self, obj):
        profile = getattr(obj, 'customer_profile', None)
        return profile.cust_id if profile else None

    def get_phone(self, obj):
        profile = getattr(obj, 'customer_profile', None)
        return profile.phone if profile else ''

    def get_city(self, obj):
        profile = getattr(obj, 'customer_profile', None)
        return profile.city if profile else ''

    def get_preferred_language(self, obj):
        profile = getattr(obj, 'customer_profile', None)
        return profile.preferred_language if profile else 'en'

    def get_voice_speed(self, obj):
        profile = getattr(obj, 'customer_profile', None)
        return profile.voice_speed if profile else 1.0


class RegisterSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True, default='')
    city = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')

    def validate_email(self, value):
        normalized = value.strip().lower()
        if User.objects.filter(email=normalized).exists() or Customer.objects.filter(email=normalized).exists():
            raise serializers.ValidationError('An account with this email already exists.')
        return normalized

    @transaction.atomic
    def create(self, validated_data):
        user = User.objects.create_user(
            email=validated_data['email'],
            name=validated_data['name'].strip(),
            password=validated_data['password'],
            role=User.ROLE_CUSTOMER,
        )
        Customer.objects.create(
            user=user,
            name=user.name,
            email=user.email,
            phone=validated_data.get('phone', '').strip(),
            city=validated_data.get('city', '').strip(),
        )
        return user


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        email = attrs.get('email', '').strip().lower()
        password = attrs.get('password', '')
        user = authenticate(email=email, password=password)
        if not user:
            raise serializers.ValidationError('Invalid email or password.')
        if not user.is_active:
            raise serializers.ValidationError('This account has been deactivated.')
        attrs['user'] = user
        return attrs


class ProfileUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)
    city = serializers.CharField(max_length=100, required=False, allow_blank=True)

    @transaction.atomic
    def update(self, instance, validated_data):
        if 'name' in validated_data:
            instance.name = validated_data['name'].strip()
            instance.save(update_fields=['name'])
        customer = getattr(instance, 'customer_profile', None)
        if customer:
            if 'name' in validated_data:
                customer.name = instance.name
            if 'phone' in validated_data:
                customer.phone = validated_data['phone'].strip()
            if 'city' in validated_data:
                customer.city = validated_data['city'].strip()
            customer.save()
        return instance
