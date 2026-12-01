from django.urls import path
from .views import (
    PersonalizedRecommendationsView,
    ProductInteractionView,
    RecentlyViewedProductsView,
    RecommendationHistoryView,
    SimilarProductsView,
    TrendingRecommendationsView,
)

urlpatterns = [
    path('personalized/', PersonalizedRecommendationsView.as_view(), name='rec-personalized'),
    path('similar/<int:product_id>/', SimilarProductsView.as_view(), name='rec-similar'),
    path('trending/', TrendingRecommendationsView.as_view(), name='rec-trending'),
    path('history/', RecommendationHistoryView.as_view(), name='rec-history'),
    path('interactions/', ProductInteractionView.as_view(), name='rec-interactions'),
    path('recently-viewed/', RecentlyViewedProductsView.as_view(), name='rec-recently-viewed'),
]
