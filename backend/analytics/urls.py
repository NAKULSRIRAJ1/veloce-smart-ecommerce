from django.urls import path
from .views import (
    CustomerTrendsAnalyticsView,
    ExportSalesCSVView,
    InventoryAnalyticsView,
    OverviewAnalyticsView,
    RecentActivityAnalyticsView,
    RevenueAnalyticsView,
    TopProductsAnalyticsView,
)

urlpatterns = [
    path('overview/', OverviewAnalyticsView.as_view(), name='analytics-overview'),
    path('revenue/', RevenueAnalyticsView.as_view(), name='analytics-revenue'),
    path('top-products/', TopProductsAnalyticsView.as_view(), name='analytics-top-products'),
    path('customer-trends/', CustomerTrendsAnalyticsView.as_view(), name='analytics-customer-trends'),
    path('inventory/', InventoryAnalyticsView.as_view(), name='analytics-inventory'),
    path('activity/', RecentActivityAnalyticsView.as_view(), name='analytics-activity'),
    path('export-csv/', ExportSalesCSVView.as_view(), name='analytics-export-csv'),
]
