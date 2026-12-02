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

        # Follow-up contextual query
        follow_res = self.client.post('/api/ai/assistant/chat/', {
            'query': 'are those in stock?',
            'session_key': 'test-sess-1',
        }, format='json')
        self.assertEqual(follow_res.status_code, status.HTTP_200_OK)
        self.assertEqual(follow_res.data['intent'], 'FOLLOWUP_STOCK')

        # Irrelevant off-topic query handled gracefully without returning random products
        off_res = self.client.post('/api/ai/assistant/chat/', {
            'query': 'what is the weather in Tokyo tomorrow?',
            'session_key': 'test-sess-1',
        }, format='json')
        self.assertEqual(off_res.status_code, status.HTTP_200_OK)
        self.assertEqual(off_res.data['intent'], 'OUT_OF_SCOPE')
        self.assertEqual(len(off_res.data['products']), 0)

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
        self.assertIn(hp_forecast['shortage_risk'], ['CRITICAL', 'LOW'])
        self.assertTrue(len(hp_forecast['explanation']) > 10)

        # Sparse-data product handled cleanly without negative values
        mon_forecast = next(f for f in res.data['forecasts'] if f['product'] == self.p_monitor.prod_id)
        self.assertTrue(mon_forecast['insufficient_data'])
        self.assertGreaterEqual(mon_forecast['predicted_7d_units'], 0)
        self.assertGreaterEqual(mon_forecast['recommended_restock_qty'], 0)

    def test_review_sentiment_classification_and_admin_analytics(self):
        from ai_engine.sentiment_service import classify_review_sentiment

        # Malformed / empty review fallback
        malformed = classify_review_sentiment('!!! ??? 123')
        self.assertEqual(malformed['sentiment_label'], ProductReview.SENTIMENT_NEUTRAL)
        self.assertLessEqual(malformed['confidence'], 0.5)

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

    def test_personal_ai_insights_workflow_isolation_cold_start_and_compatibility(self):
        # Create rich catalog items for laptop, compatible accessories (including one OOS), upgrade/budget peers, and camera mismatch
        laptop = Product.objects.create(
            name='AeroBook 14 Creator Ultrabook',
            sku='CMP-LPT-204',
            brand='AeroBook',
            description='Ultra-thin magnesium alloy laptop with 16-core processor, 32GB unified memory, and OLED display',
            price=Decimal('1299.00'),
            stock=8,
            category=self.cat_desk,
            rating=Decimal('4.90'),
            warranty_info='2-year Creator Care warranty',
            compatibility_tags=['laptop', 'thunderbolt4', 'usb-c', 'laptop-accessory', 'carry-16in'],
            discount_percent=Decimal('5.00'),
            specifications={
                'Processor': '16-core creator SoC',
                'Memory': '32GB unified RAM',
                'Storage': '1TB NVMe SSD',
                'Best For': 'Engineering and 4K video editing',
                'Things To Know': '32GB unified memory is non-upgradable after purchase.',
                'Care & Usage Tips': 'Use a 140W GaN charger for peak fast charging.',
            },
        )
        hub = Product.objects.create(
            name='Thunderbolt 4 Pro Desk Hub',
            sku='CMP-HUB-205',
            brand='Veloce Dock',
            description='12-in-1 aluminum workstation dock',
            price=Decimal('219.00'),
            stock=14,
            category=self.cat_desk,
            rating=Decimal('4.80'),
            compatibility_tags=['thunderbolt4', 'usb-c', 'laptop-accessory', 'accessory'],
            discount_percent=Decimal('10.00'),
        )
        mouse = Product.objects.create(
            name='Precision Ergonomic Wireless Mouse',
            sku='CMP-MSE-202',
            brand='Veloce Peripherals',
            description='8000 DPI wireless creator mouse',
            price=Decimal('99.00'),
            stock=20,
            category=self.cat_desk,
            rating=Decimal('4.75'),
            compatibility_tags=['usb-c', 'laptop-accessory', 'accessory'],
        )
        stand = Product.objects.create(
            name='Machined Aluminum Laptop Stand',
            sku='CMP-STD-206',
            brand='Forma Desk',
            description='Elevated ergonomic desk riser',
            price=Decimal('69.00'),
            stock=18,
            category=self.cat_desk,
            rating=Decimal('4.60'),
            compatibility_tags=['laptop-accessory', 'accessory'],
        )
        oos_accessory = Product.objects.create(
            name='Unavailable USB-C Cooling Dock',
            sku='CMP-OOS-999',
            brand='TestBrand',
            description='Temporarily out of stock accessory',
            price=Decimal('59.00'),
            stock=0,
            category=self.cat_desk,
            rating=Decimal('4.50'),
            compatibility_tags=['laptop-accessory', 'usb-c', 'accessory'],
        )
        cam_cat = Category.objects.create(name='Photography & Optics', description='Cameras and lenses')
        camera = Product.objects.create(
            name='Fujinon-Style X100 Mirrorless Camera',
            sku='PHO-CAM-401',
            brand='Fujinon-Style Optics',
            description='Fixed 23mm f/2 prime camera',
            price=Decimal('1399.00'),
            stock=5,
            category=cam_cat,
            compatibility_tags=['camera', 'camera-accessory'],
        )
        lens = Product.objects.create(
            name='Cinema 35mm f/1.4 Prime Lens',
            sku='PHO-LNS-402',
            brand='Veloce Cinema Optics',
            description='Interchangeable prime lens',
            price=Decimal('649.00'),
            stock=6,
            category=cam_cat,
            compatibility_tags=['camera-accessory', 'lens', 'accessory'],
        )

        # Fresh user with zero orders verifies cold-start + isolation from self.customer
        user_b = User.objects.create_user(
            email='coldstart@ai.test',
            name='Cold Start Shopper',
            password='CustomerPass123!',
            role='CUSTOMER',
        )
        Customer.objects.create(
            user=user_b,
            name='Cold Start Shopper',
            email='coldstart@ai.test',
            city='Pune',
        )

        # Buyer purchases AeroBook 14 Creator Ultrabook
        laptop_order = Order.objects.create(
            customer=self.customer,
            status=Order.STATUS_COMPLETED,
            total_amount=laptop.price,
        )
        OrderItem.objects.create(
            order=laptop_order,
            product=laptop,
            quantity=1,
            price=laptop.price,
        )

        self.client.force_authenticate(user=self.cust_user)
        insights_res = self.client.post('/api/ai/insights/', {'budget': 300}, format='json')
        self.assertEqual(insights_res.status_code, status.HTTP_200_OK)
        data = insights_res.data

        self.assertFalse(data['is_cold_start'])
        purchased_ids = {p['prod_id']: p for p in data['purchased_product_insights']}
        self.assertIn(laptop.prod_id, purchased_ids)
        laptop_insight = purchased_ids[laptop.prod_id]
        self.assertEqual(laptop_insight['brand'], 'AeroBook')
        self.assertEqual(laptop_insight['specifications']['Processor'], '16-core creator SoC')
        self.assertIn('2-year Creator Care warranty', laptop_insight['warranty_info'])

        # Compatible in-stock accessories recommended; OOS accessory excluded
        comp_ids = [a['prod_id'] for a in data['complementary_accessories']]
        self.assertIn(hub.prod_id, comp_ids)
        self.assertIn(mouse.prod_id, comp_ids)
        self.assertNotIn(oos_accessory.prod_id, comp_ids)

        # Smart bundles contain only in-stock items
        self.assertTrue(len(data['smart_bundles']) >= 1)
        for bundle in data['smart_bundles']:
            for b_item in bundle['items']:
                self.assertGreater(b_item['stock'], 0)

        # Budget optimizer honors budget ceiling
        self.assertLessEqual(data['budget_optimizer']['total_cost'], 300.0)
        self.assertTrue(len(data['budget_optimizer']['items']) >= 1)

        # Personalized deals strictly expose real DB discounts (> 0)
        deal_ids = [d['prod_id'] for d in data['personalized_deals']]
        self.assertIn(hub.prod_id, deal_ids)
        self.assertNotIn(mouse.prod_id, deal_ids)

        # Recent recurring headphone orders in setUp are well within cycle -> honest NO_ITEMS_DUE status
        self.assertEqual(data['smart_restock_reminders']['status'], 'NO_ITEMS_DUE')

        # Ask About My Purchase uses owned specs & warranty
        ask_res = self.client.post('/api/ai/assistant/chat/', {
            'query': 'Explain specifications, warranty, things to know, and compatible accessories for my AeroBook 14 Creator Ultrabook',
            'session_key': 'advisor-sess-1',
        }, format='json')
        self.assertEqual(ask_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ask_res.data['intent'], 'PERSONAL_PURCHASE_QA')
        self.assertIn('16-core creator SoC', ask_res.data['reply'])
        self.assertIn('2-year Creator Care warranty', ask_res.data['reply'])

        # Compatibility endpoint verifies both positive and incompatible hardware pairs
        ok_compat = self.client.get(f'/api/ai/compatibility/?purchased_id={laptop.prod_id}&target_id={hub.prod_id}')
        self.assertEqual(ok_compat.status_code, status.HTTP_200_OK)
        self.assertTrue(ok_compat.data['compatible'])

        bad_compat = self.client.get(f'/api/ai/compatibility/?purchased_id={camera.prod_id}&target_id={lens.prod_id}')
        self.assertEqual(bad_compat.status_code, status.HTTP_200_OK)
        self.assertFalse(bad_compat.data['compatible'])
        self.assertEqual(bad_compat.data['status'], 'INCOMPATIBLE')

        # Customer B isolation + cold-start strategy verification
        self.client.force_authenticate(user=user_b)
        cold_res = self.client.post('/api/ai/insights/', {'cart_ids': [stand.prod_id]}, format='json')
        self.assertEqual(cold_res.status_code, status.HTTP_200_OK)
        self.assertTrue(cold_res.data['is_cold_start'])
        self.assertEqual(len(cold_res.data['purchased_product_insights']), 0)
        self.assertIn('Cold-Start', cold_res.data['cold_start_strategy'])
        self.assertEqual(cold_res.data['smart_restock_reminders']['status'], 'INSUFFICIENT_HISTORY')

    def test_veloce_voice_multilingual_te_hi_en_and_safety_gates(self):
        import re
        from unittest.mock import patch

        laptop = Product.objects.create(
            name='AeroBook 14 Creator Ultrabook',
            sku='VCE-LPT-1',
            brand='AeroBook',
            description='Lightweight laptop with 16-core processor, 32GB memory, 1TB SSD, OLED screen',
            price=Decimal('1299.00'),
            stock=6,
            category=self.cat_desk,
            rating=Decimal('4.90'),
            warranty_info='2-year hardware warranty',
            compatibility_tags=['laptop', 'usb-c', 'laptop-accessory'],
            discount_percent=Decimal('5.00'),
            specifications={
                'Processor': '16-core creator SoC',
                'Memory': '32GB unified RAM',
                'Storage': '1TB NVMe SSD',
                'Display': '14.2-inch OLED',
                'Best For': 'students and office work',
            },
        )
        oos_item = Product.objects.create(
            name='Sold Out Travel Dock',
            sku='VCE-OOS-1',
            description='Out of stock dock',
            price=Decimal('49.00'),
            stock=0,
            category=self.cat_desk,
        )

        # Force deterministic grounded multilingual templates cleanly without external Gemini calls
        with patch('ai_engine.voice_service._call_gemini_grounded', return_value=None):
            # 1. Preferences persistence for authenticated customer
            self.client.force_authenticate(user=self.cust_user)
            pref_patch = self.client.patch(
                '/api/ai/voice/preferences/',
                {'preferred_language': 'te', 'voice_speed': 0.9},
                format='json',
            )
            self.assertEqual(pref_patch.status_code, status.HTTP_200_OK)
            self.assertEqual(pref_patch.data['preferred_language'], 'te')
            self.customer.refresh_from_db()
            self.assertEqual(self.customer.preferred_language, 'te')
            self.assertAlmostEqual(self.customer.voice_speed, 0.9, places=2)

            # 2. Product explanations across Telugu, Hindi, and English
            for lang, script_regex in [('te', r'[\u0C00-\u0C7F]'), ('hi', r'[\u0900-\u097F]'), ('en', r'1299\.00')]:
                exp_res = self.client.post(
                    '/api/ai/voice/explain-product/',
                    {'prod_id': laptop.prod_id, 'language': lang},
                    format='json',
                )
                self.assertEqual(exp_res.status_code, status.HTTP_200_OK)
                self.assertEqual(exp_res.data['language'], lang)
                self.assertRegex(exp_res.data['spoken_text'], script_regex)

            # 3. Cart summary across Telugu, Hindi, and English
            sample_cart = [{'prod_id': laptop.prod_id, 'name': laptop.name, 'price': 1299.0, 'quantity': 1}]
            for lang, regex in [('te', r'[\u0C00-\u0C7F]'), ('hi', r'[\u0900-\u097F]'), ('en', r'1299\.00')]:
                cart_res = self.client.post(
                    '/api/ai/voice/assistant/',
                    {'mode': 'cart', 'language': lang, 'cart_items': sample_cart},
                    format='json',
                )
                self.assertEqual(cart_res.status_code, status.HTTP_200_OK)
                self.assertRegex(cart_res.data['spoken_text'], regex)

            # 4. Multilingual voice search & price commands
            te_phone_cmd = self.client.post(
                '/api/ai/voice/assistant/',
                {'query': 'నాకు మొబైల్ ఫోన్లు చూపించు', 'language': 'te'},
                format='json',
            )
            self.assertEqual(te_phone_cmd.status_code, status.HTTP_200_OK)
            self.assertEqual(te_phone_cmd.data['intent'], 'CATALOG_GAP_HONEST')
            self.assertTrue(bool(re.search(r'[\u0C00-\u0C7F]', te_phone_cmd.data['spoken_text'])))

            hi_hp_cmd = self.client.post(
                '/api/ai/voice/assistant/',
                {'query': 'मुझे अच्छे हेडफोन दिखाओ', 'language': 'hi'},
                format='json',
            )
            self.assertEqual(hi_hp_cmd.status_code, status.HTTP_200_OK)
            self.assertGreaterEqual(len(hi_hp_cmd.data['products']), 1)

            price_cmd = self.client.post(
                '/api/ai/voice/assistant/',
                {'query': 'What is the price of this product?', 'language': 'en', 'current_product_id': laptop.prod_id},
                format='json',
            )
            self.assertEqual(price_cmd.status_code, status.HTTP_200_OK)
            self.assertEqual(price_cmd.data['intent'], 'EXPLAIN_PRODUCT')
            self.assertIn('1299.00', price_cmd.data['spoken_text'])

            # 5. Add to cart + OOS check
            add_ok = self.client.post(
                '/api/ai/voice/assistant/',
                {'query': 'Add this product to my cart', 'language': 'en', 'current_product_id': laptop.prod_id},
                format='json',
            )
            self.assertEqual(add_ok.status_code, status.HTTP_200_OK)
            self.assertEqual(add_ok.data['intent'], 'ADD_TO_CART')
            self.assertEqual(add_ok.data['client_action']['type'], 'ADD_TO_CART')

            add_oos = self.client.post(
                '/api/ai/voice/assistant/',
                {'query': 'Add this product to my cart', 'language': 'te', 'current_product_id': oos_item.prod_id},
                format='json',
            )
            self.assertEqual(add_oos.data['intent'], 'ADD_TO_CART_OOS')
            self.assertIsNone(add_oos.data['client_action'])

            # 6. Sensitive confirmation gate NEVER places/cancels orders automatically
            before_count = Order.objects.count()
            place_cmd = self.client.post(
                '/api/ai/voice/assistant/',
                {'query': 'Place order and pay now', 'language': 'en'},
                format='json',
            )
            self.assertEqual(place_cmd.status_code, status.HTTP_200_OK)
            self.assertTrue(place_cmd.data['requires_confirmation'])
            self.assertEqual(place_cmd.data['intent'], 'SENSITIVE_CONFIRMATION')
            self.assertEqual(Order.objects.count(), before_count)

            cancel_te_cmd = self.client.post(
                '/api/ai/voice/assistant/',
                {'query': 'ఆర్డర్ రద్దు చెయ్యి', 'language': 'te'},
                format='json',
            )
            self.assertTrue(cancel_te_cmd.data['requires_confirmation'])

            # 7. Order tracking requires login when unauthenticated, works when authenticated
            track_ok = self.client.post(
                '/api/ai/voice/assistant/',
                {'query': 'Track my order', 'language': 'hi'},
                format='json',
            )
            self.assertEqual(track_ok.data['intent'], 'TRACK_ORDER')
            self.assertRegex(track_ok.data['spoken_text'], r'[\u0900-\u097F]')

            # AI Insights voice summary
            ins_voice = self.client.post(
                '/api/ai/voice/assistant/',
                {'mode': 'insights', 'language': 'te'},
                format='json',
            )
            self.assertEqual(ins_voice.status_code, status.HTTP_200_OK)
            self.assertRegex(ins_voice.data['spoken_text'], r'[\u0C00-\u0C7F]')

            # Unauthenticated user cannot see order history via voice
            self.client.force_authenticate(user=None)
            anon_track = self.client.post(
                '/api/ai/voice/assistant/',
                {'query': 'Track my order', 'language': 'en'},
                format='json',
            )
            self.assertEqual(anon_track.data['intent'], 'TRACK_ORDER')
            self.assertIn('sign in', anon_track.data['spoken_text'].lower())

            # Unrecognized query handled gracefully
            garbage = self.client.post(
                '/api/ai/voice/assistant/',
                {'query': 'blorp zzz xyz123', 'language': 'en'},
                format='json',
            )
            self.assertEqual(garbage.status_code, status.HTTP_200_OK)
