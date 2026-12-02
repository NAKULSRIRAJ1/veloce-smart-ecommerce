from django.urls import path
from .insights_views import (
    CompatibilityCheckView,
    CustomerAIInsightsView,
    SmartAssistantChatView,
)
from .views import (
    AssistantHistoryView,
    DemandForecastView,
    ProductReviewListCreateView,
    SentimentAnalyticsView,
    SentimentAnalyzePreviewView,
)
from .voice_views import (
    VoiceAssistantView,
    VoiceExplainProductView,
    VoicePreferencesView,
    VoiceTranslateView,
)

urlpatterns = [
    path('assistant/chat/', SmartAssistantChatView.as_view(), name='ai-assistant-chat'),
    path('assistant/history/', AssistantHistoryView.as_view(), name='ai-assistant-history'),
    path('insights/', CustomerAIInsightsView.as_view(), name='ai-customer-insights'),
    path('compatibility/', CompatibilityCheckView.as_view(), name='ai-compatibility-check'),
    path('voice/preferences/', VoicePreferencesView.as_view(), name='ai-voice-preferences'),
    path('voice/explain-product/', VoiceExplainProductView.as_view(), name='ai-voice-explain-product'),
    path('voice/assistant/', VoiceAssistantView.as_view(), name='ai-voice-assistant'),
    path('voice/translate/', VoiceTranslateView.as_view(), name='ai-voice-translate'),
    path('forecasting/', DemandForecastView.as_view(), name='ai-demand-forecasting'),
    path('reviews/', ProductReviewListCreateView.as_view(), name='ai-reviews'),
    path('sentiment/analytics/', SentimentAnalyticsView.as_view(), name='ai-sentiment-analytics'),
    path('sentiment/analyze/', SentimentAnalyzePreviewView.as_view(), name='ai-sentiment-analyze'),
]
