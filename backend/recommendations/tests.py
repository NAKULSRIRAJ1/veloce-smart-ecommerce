from decimal import Decimal
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from customers.models import Customer
from orders.models import Order, OrderItem
from products.models import Category, Product
from recommendations.models import ProductInteraction


class RecommendationEngineTests(APITestCase):
    def setUp(self):
        self.cat_audio = Category.objects.create(name='Audio', description='Headphones and speakers')
        self.cat_desk = Category.objects.create(name='Computing', description='Keyboards and monitors')

        self.p1 = Product.objects.create(
            name='Wireless ANC Headphones',
            sku='REC-1',
            description='Bluetooth wireless noise cancelling audio headphones',
            price=Decimal('250.00'),
            stock=10,
            category=self.cat_audio,
        )
        self.p2 = Product.objects.create(
            name='Studio Wireless Earbuds',
            sku='REC-2',
            description='Compact bluetooth wireless audio earbuds noise cancelling',
            price=Decimal('180.00'),
            stock=10,
            category=self.cat_audio,
        )
        self.p3 = Product.objects.create(
            name='Mechanical Keyboard',
            sku='REC-3',
            description='Tactile aluminum desk keyboard',
            price=Decimal('140.00'),
            stock=10,
            category=self.cat_desk,
        )
        self.p4_oos = Product.objects.create(
            name='Out Of Stock Headphones',
            sku='REC-4',
            description='Wireless bluetooth headphones',
            price=Decimal('220.00'),
            stock=0,
            category=self.cat_audio,
        )

        self.u1 = User.objects.create_user(email='u1@test.com', name='User 1', password='Password123!')
        self.c1 = Customer.objects.create(user=self.u1, name='User 1', email='u1@test.com')

        self.u2 = User.objects.create_user(email='u2@test.com', name='User 2', password='Password123!')
        self.c2 = Customer.objects.create(user=self.u2, name='User 2', email='u2@test.com')

        self.u_cold = User.objects.create_user(email='cold@test.com', name='Cold User', password='Password123!')
        self.c_cold = Customer.objects.create(user=self.u_cold, name='Cold User', email='cold@test.com')

        # User 1 bought p1; User 2 bought p1 and p3 -> collaborative signal recommends p3 to User 1
        o1 = Order.objects.create(customer=self.c1, status=Order.STATUS_COMPLETED, total_amount=Decimal('250.00'))
        OrderItem.objects.create(order=o1, product=self.p1, quantity=1, price=self.p1.price)

        o2 = Order.objects.create(customer=self.c2, status=Order.STATUS_COMPLETED, total_amount=Decimal('390.00'))
        OrderItem.objects.create(order=o2, product=self.p1, quantity=1, price=self.p1.price)
        OrderItem.objects.create(order=o2, product=self.p3, quantity=1, price=self.p3.price)

        ProductInteraction.objects.create(customer=self.c1, product=self.p1, interaction_type='VIEW')

    def test_similar_products_content_based_excludes_oos(self):
        res = self.client.get(f'/api/recommendations/similar/{self.p1.prod_id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        returned_ids = [item['product']['prod_id'] for item in res.data['results']]
        self.assertNotIn(self.p1.prod_id, returned_ids)
        self.assertNotIn(self.p4_oos.prod_id, returned_ids)
        # p2 shares audio/wireless/noise cancelling TF-IDF tokens with p1, so it ranks first
        self.assertEqual(returned_ids[0], self.p2.prod_id)

    def test_hybrid_personalized_and_cold_start(self):
        self.client.force_authenticate(user=self.u1)
        res = self.client.get('/api/recommendations/personalized/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['mode'], 'FULL_HYBRID')
        returned_ids = [item['product']['prod_id'] for item in res.data['results']]
        self.assertNotIn(self.p4_oos.prod_id, returned_ids)
        self.assertTrue(len(returned_ids) >= 2)

        # Cold-start user falls back cleanly to trend mode
        self.client.force_authenticate(user=self.u_cold)
        cold_res = self.client.get('/api/recommendations/personalized/')
        self.assertEqual(cold_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cold_res.data['mode'], 'COLD_START_TREND')
        self.assertTrue(len(cold_res.data['results']) > 0)
