from django.urls import path
from .views import (
    AssistantChatView,
    AssistantHistoryView,
    DemandForecastView,
    ProductReviewListCreateView,
    SentimentAnalyticsView,
    SentimentAnalyzePreviewView,
)

urlpatterns = [
    path('assistant/chat/', AssistantChatView.as_view(), name='ai-assistant-chat'),
    path('assistant/history/', AssistantHistoryView.as_view(), name='ai-assistant-history'),
    path('forecasting/', DemandForecastView.as_view(), name='ai-demand-forecasting'),
    path('reviews/', ProductReviewListCreateView.as_view(), name='ai-reviews'),
    path('sentiment/analytics/', SentimentAnalyticsView.as_view(), name='ai-sentiment-analytics'),
    path('sentiment/analyze/', SentimentAnalyzePreviewView.as_view(), name='ai-sentiment-analyze'),
]
