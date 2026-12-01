from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import CategoryViewSet, InventoryLogListView, ProductViewSet

router = DefaultRouter()
router.register('categories', CategoryViewSet, basename='categories')
router.register('products', ProductViewSet, basename='products')

urlpatterns = [
    path('inventory/logs/', InventoryLogListView.as_view(), name='inventory-logs'),
    path('', include(router.urls)),
]
