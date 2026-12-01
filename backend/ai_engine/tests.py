from decimal import Decimal
from django.utils import timezone
from datetime import timedelta
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from customers.models import Customer
from orders.models import Order, OrderItem
from products.models import Category, Product
from ai_engine.models import AssistantMessage, DemandForecast, ProductReview


class AIEngineModuleTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser(
            email='admin@ai.test',
            name='AI Admin',
            password='AdminPassword123!',
        )
        self.cust_user = User.objects.create_user(
            email='shopper@ai.test',
            name='Shopper',
            password='CustomerPass123!',
            role='CUSTOMER',
        )
        self.customer = Customer.objects.create(
            user=self.cust_user,
            name='Shopper',
            email='shopper@ai.test',
            city='Bengaluru',
        )
        self.cat_audio = Category.objects.create(name='Audio & Acoustics', description='Headphones and speakers')
        self.cat_desk = Category.objects.create(name='Computing & Workspace', description='Monitors and keyboards')

        self.p_headphones = Product.objects.create(
            name='Aether Studio ANC Headphones',
            sku='AI-AUD-1',
            description='Wireless noise cancelling studio headphones with 45h battery',
            price=Decimal('299.00'),
            stock=4,
            category=self.cat_audio,
            rating=Decimal('4.90'),
        )
        self.p_earbuds = Product.objects.create(
            name='Pulse Pro Wireless Earbuds',
            sku='AI-AUD-2',
            description='Compact bluetooth wireless earbuds with spatial audio',
            price=Decimal('179.00'),
            stock=25,
            category=self.cat_audio,
            rating=Decimal('4.70'),
        )
        self.p_monitor = Product.objects.create(
            name='Luminary 4K Monitor',
            sku='AI-MON-1',
            description='27-inch IPS 4K USB-C creator monitor',
            price=Decimal('549.00'),
            stock=12,
            category=self.cat_desk,
            rating=Decimal('4.85'),
        )

        # Create historical orders over last 30 days for demand forecasting
        for days_ago in [25, 18, 12, 6, 2]:
            order = Order.objects.create(
                customer=self.customer,
                status=Order.STATUS_COMPLETED,
                total_amount=Decimal('598.00'),
            )
            Order.objects.filter(pk=order.pk).update(order_date=timezone.now() - timedelta(days=days_ago))
            OrderItem.objects.create(
                order=order,
                product=self.p_headphones,
                quantity=2,
                price=self.p_headphones.price,
            )

    def test_ai_shopping_assistant_budget_compare_and_qa(self):
        # Budget recommendation query
        res = self.client.post('/api/ai/assistant/chat/', {
            'query': 'wireless audio under $250',
            'session_key': 'test-sess-1',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['intent'], 'RECOMMEND')
        returned_ids = [p['prod_id'] for p in res.data['products']]
        self.assertIn(self.p_earbuds.prod_id, returned_ids)
        self.assertNotIn(self.p_monitor.prod_id, returned_ids)

        # Side-by-side comparison query
        cmp_res = self.client.post('/api/ai/assistant/chat/', {
            'query': 'Compare Aether Studio ANC Headphones vs Pulse Pro Wireless Earbuds',
            'session_key': 'test-sess-1',
        }, format='json')
        self.assertEqual(cmp_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cmp_res.data['intent'], 'COMPARE')
        self.assertEqual(len(cmp_res.data['comparison']), 2)

        # Product stock/price Q&A
        qa_res = self.client.post('/api/ai/assistant/chat/', {
            'query': 'Is Luminary 4K Monitor in stock?',
            'session_key': 'test-sess-1',
        }, format='json')
        self.assertEqual(qa_res.status_code, status.HTTP_200_OK)
        self.assertEqual(qa_res.data['intent'], 'PRODUCT_QA')
        self.assertIn('12 units available', qa_res.data['reply'])

        # Conversation persisted in database
        self.assertTrue(AssistantMessage.objects.filter(session__session_key='test-sess-1').count() >= 6)

    def test_demand_forecasting_admin_permissions_and_predictions(self):
        # Customer blocked from forecasting endpoint
        self.client.force_authenticate(user=self.cust_user)
        forbidden = self.client.get('/api/ai/forecasting/')
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

        # Admin triggers ML forecasting
        self.client.force_authenticate(user=self.admin)
        res = self.client.get('/api/ai/forecasting/?refresh=true')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['summary']['products_analyzed'], 3)
        self.assertTrue(DemandForecast.objects.count() == 3)

        hp_forecast = next(f for f in res.data['forecasts'] if f['product'] == self.p_headphones.prod_id)
        self.assertGreater(hp_forecast['predicted_30d_units'], 0)
        self.assertIn(hp_forecast['shortage_risk'], ['CRITICAL', 'WARNING'])

    def test_review_sentiment_classification_and_admin_analytics(self):
        self.client.force_authenticate(user=self.cust_user)

        pos_res = self.client.post('/api/ai/reviews/', {
            'prod_id': self.p_headphones.prod_id,
            'rating': 5,
            'title': 'Incredible clarity',
            'comment': 'Amazing build quality and crystal clear audio performance, battery life lasts all week.',
        }, format='json')
        self.assertEqual(pos_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(pos_res.data['sentiment_label'], ProductReview.SENTIMENT_POSITIVE)

        neg_res = self.client.post('/api/ai/reviews/', {
            'prod_id': self.p_earbuds.prod_id,
            'rating': 1,
            'title': 'Poor Bluetooth and battery',
            'comment': 'Terrible battery life and Bluetooth keeps disconnecting randomly. Overpriced and defective.',
        }, format='json')
        self.assertEqual(neg_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(neg_res.data['sentiment_label'], ProductReview.SENTIMENT_NEGATIVE)

        # Admin sentiment analytics
        self.client.force_authenticate(user=self.admin)
        analytics_res = self.client.get('/api/ai/sentiment/analytics/')
        self.assertEqual(analytics_res.status_code, status.HTTP_200_OK)
        self.assertEqual(analytics_res.data['summary']['total_reviews'], 2)
        self.assertEqual(analytics_res.data['summary']['positive_count'], 1)
        self.assertEqual(analytics_res.data['summary']['negative_count'], 1)
        self.assertTrue(len(analytics_res.data['complaint_topics']) >= 1)
