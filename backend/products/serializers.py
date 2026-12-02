from django.conf import settings
from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from .models import Category, InventoryLog, Product


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ['category_id', 'name', 'description', 'product_count', 'created_at']
        read_only_fields = ['category_id', 'created_at']


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source='category.name', read_only=True)
    sold_count = serializers.IntegerField(read_only=True, default=0)
    stock_status = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            'prod_id',
            'name',
            'sku',
            'description',
            'price',
            'stock',
            'stock_status',
            'category',
            'category_name',
            'image_url',
            'rating',
            'brand',
            'specifications',
            'warranty_info',
            'compatibility_tags',
            'discount_percent',
            'is_active',
            'sold_count',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['prod_id', 'created_at', 'updated_at']

    def get_stock_status(self, obj):
        if obj.stock <= 0:
            return 'OUT_OF_STOCK'
        if obj.stock <= getattr(settings, 'LOW_STOCK_THRESHOLD', 10):
            return 'LOW_STOCK'
        return 'IN_STOCK'

    def validate_price(self, value):
        if value < 0:
            raise serializers.ValidationError('Price cannot be negative.')
        return value

    def validate_stock(self, value):
        if value < 0:
            raise serializers.ValidationError('Stock cannot be negative.')
        return value

    def validate_discount_percent(self, value):
        if value < 0 or value > 90:
            raise serializers.ValidationError('Discount percent must be between 0 and 90.')
        return value

    def validate_sku(self, value):
        sku = value.strip().upper()
        qs = Product.objects.filter(sku=sku)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError('A product with this SKU already exists.')
        return sku


class InventoryLogSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    sku = serializers.CharField(source='product.sku', read_only=True)

    class Meta:
        model = InventoryLog
        fields = [
            'log_id',
            'product',
            'product_name',
            'sku',
            'change_amount',
            'previous_stock',
            'new_stock',
            'reason',
            'note',
            'created_at',
        ]


def adjust_product_stock(product, change_amount, reason, note=''):
    """Atomically adjust product stock and write an inventory audit entry."""
    with transaction.atomic():
        locked = Product.objects.select_for_update().get(pk=product.pk)
        new_stock = locked.stock + change_amount
        if new_stock < 0:
            raise ValidationError(f'Insufficient stock for {locked.name}. Available: {locked.stock}.')
        prev = locked.stock
        locked.stock = new_stock
        locked.save(update_fields=['stock', 'updated_at'])
        InventoryLog.objects.create(
            product=locked,
            change_amount=change_amount,
            previous_stock=prev,
            new_stock=new_stock,
            reason=reason,
            note=note[:255],
        )
        return locked
