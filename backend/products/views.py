from django.conf import settings
from django.core.cache import cache
from django.db.models import Count, Q, Sum, Value
from django.db.models.deletion import ProtectedError
from django.db.models.functions import Coalesce
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet

from config.permissions import IsManagerOrAdmin, IsManagerOrAdminOrReadOnly, is_management_user
from orders.models import Order
from .models import Category, InventoryLog, Product
from .serializers import (
    CategorySerializer,
    InventoryLogSerializer,
    ProductSerializer,
    adjust_product_stock,
)


class CategoryViewSet(ModelViewSet):
    serializer_class = CategorySerializer
    permission_classes = [IsManagerOrAdminOrReadOnly]
    pagination_class = None

    def get_queryset(self):
        return Category.objects.annotate(
            product_count=Count('products', filter=Q(products__is_active=True))
        ).order_by('name')

    def destroy(self, request, *args, **kwargs):
        category = self.get_object()
        try:
            category.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except ProtectedError:
            return Response(
                {'detail': 'Cannot delete category that still has products assigned.'},
                status=status.HTTP_400_BAD_REQUEST,
            )


class ProductViewSet(ModelViewSet):
    serializer_class = ProductSerializer
    permission_classes = [IsManagerOrAdminOrReadOnly]

    def get_queryset(self):
        is_mgr = is_management_user(self.request.user)
        qs = Product.objects.select_related('category').annotate(
            sold_count=Coalesce(
                Sum('order_items__quantity', filter=~Q(order_items__order__status=Order.STATUS_CANCELLED)),
                Value(0),
            )
        )
        if not is_mgr and self.request.query_params.get('include_inactive') != 'true':
            qs = qs.filter(is_active=True)

        search = self.request.query_params.get('search', '').strip()
        category = self.request.query_params.get('category', '').strip()
        min_price = self.request.query_params.get('min_price', '').strip()
        max_price = self.request.query_params.get('max_price', '').strip()
        stock_status = self.request.query_params.get('stock_status', '').strip().upper()
        sort = self.request.query_params.get('sort', 'newest').strip().lower()

        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(description__icontains=search)
                | Q(sku__icontains=search)
                | Q(category__name__icontains=search)
            )
        if category:
            if category.isdigit():
                qs = qs.filter(category_id=int(category))
            else:
                qs = qs.filter(category__name__iexact=category)
        if min_price:
            try:
                qs = qs.filter(price__gte=float(min_price))
            except ValueError:
                pass
        if max_price:
            try:
                qs = qs.filter(price__lte=float(max_price))
            except ValueError:
                pass

        threshold = getattr(settings, 'LOW_STOCK_THRESHOLD', 10)
        if stock_status == 'IN_STOCK':
            qs = qs.filter(stock__gt=0)
        elif stock_status == 'LOW_STOCK':
            qs = qs.filter(stock__gt=0, stock__lte=threshold)
        elif stock_status == 'OUT_OF_STOCK':
            qs = qs.filter(stock=0)

        sort_map = {
            'price_asc': 'price',
            'price_desc': '-price',
            'popularity': '-sold_count',
            'newest': '-created_at',
            'name_asc': 'name',
            'stock_asc': 'stock',
        }
        return qs.order_by(sort_map.get(sort, '-created_at'), '-prod_id')

    def perform_create(self, serializer):
        product = serializer.save()
        if product.stock > 0:
            InventoryLog.objects.create(
                product=product,
                change_amount=product.stock,
                previous_stock=0,
                new_stock=product.stock,
                reason=InventoryLog.REASON_RESTOCK,
                note='Initial product creation stock',
            )

    def perform_update(self, serializer):
        prev_stock = self.get_object().stock
        product = serializer.save()
        diff = product.stock - prev_stock
        if diff != 0:
            InventoryLog.objects.create(
                product=product,
                change_amount=diff,
                previous_stock=prev_stock,
                new_stock=product.stock,
                reason=InventoryLog.REASON_MANUAL_ADJUSTMENT,
                note='Updated via product edit',
            )

    def destroy(self, request, *args, **kwargs):
        product = self.get_object()
        try:
            product.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except ProtectedError:
            return Response(
                {'detail': 'Product has existing order history and cannot be deleted. Set it inactive instead.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

    @action(detail=True, methods=['post'], permission_classes=[IsManagerOrAdmin], url_path='restock')
    def restock(self, request, pk=None):
        product = self.get_object()
        quantity = request.data.get('quantity')
        note = str(request.data.get('note', 'Management restock')).strip()
        try:
            qty = int(quantity)
        except (TypeError, ValueError):
            return Response({'detail': 'Quantity must be a valid integer.'}, status=status.HTTP_400_BAD_REQUEST)
        if qty == 0:
            return Response({'detail': 'Quantity change cannot be zero.'}, status=status.HTTP_400_BAD_REQUEST)

        reason = InventoryLog.REASON_RESTOCK if qty > 0 else InventoryLog.REASON_MANUAL_ADJUSTMENT
        updated = adjust_product_stock(product, qty, reason, note=note)
        cache.delete('rec_trend_scores_v1')
        return Response(ProductSerializer(updated).data, status=status.HTTP_200_OK)


class InventoryLogListView(ListAPIView):
    serializer_class = InventoryLogSerializer
    permission_classes = [IsManagerOrAdmin]

    def get_queryset(self):
        qs = InventoryLog.objects.select_related('product')
        prod_id = self.request.query_params.get('product')
        if prod_id and prod_id.isdigit():
            qs = qs.filter(product_id=int(prod_id))
        return qs.order_by('-created_at')
