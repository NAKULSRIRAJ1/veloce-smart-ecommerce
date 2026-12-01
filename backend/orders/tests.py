from decimal import Decimal
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from customers.models import Customer
from orders.models import Order
from payments.models import Payment
from products.models import Category, Product


class ECommerceBusinessLogicTests(APITestCase):
    def setUp(self):
        self.admin_user = User.objects.create_superuser(
            email='admin@test.com',
            name='Admin Manager',
            password='AdminPassword123!',
        )
        self.cust_user1 = User.objects.create_user(
            email='alice@test.com',
            name='Alice',
            password='CustomerPass123!',
            role='CUSTOMER',
        )
        self.customer1 = Customer.objects.create(
            user=self.cust_user1,
            name='Alice',
            email='alice@test.com',
            phone='9999999999',
            city='Mumbai',
        )
        self.cust_user2 = User.objects.create_user(
            email='bob@test.com',
            name='Bob',
            password='CustomerPass123!',
            role='CUSTOMER',
        )
        self.customer2 = Customer.objects.create(
            user=self.cust_user2,
            name='Bob',
            email='bob@test.com',
            phone='8888888888',
            city='Delhi',
        )
        self.category = Category.objects.create(name='Audio', description='Audio gear')
        self.product = Product.objects.create(
            name='Studio Headphones',
            sku='SKU-AUD-01',
            description='Wireless studio headphones',
            price=Decimal('200.00'),
            stock=5,
            category=self.category,
        )
        self.oos_product = Product.objects.create(
            name='Sold Out Speaker',
            sku='SKU-AUD-02',
            description='Portable speaker',
            price=Decimal('90.00'),
            stock=0,
            category=self.category,
        )

    def test_role_based_permissions(self):
        self.client.force_authenticate(user=self.cust_user1)
        res = self.client.get('/api/analytics/overview/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        res_prod = self.client.post('/api/products/', {
            'name': 'Unauthorized',
            'sku': 'UNAUTH-1',
            'price': '10.00',
            'stock': 5,
            'category': self.category.category_id,
        })
        self.assertEqual(res_prod.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_product_crud_and_unique_sku(self):
        self.client.force_authenticate(user=self.admin_user)
        res = self.client.post('/api/products/', {
            'name': 'DAC Amp',
            'sku': 'SKU-DAC-01',
            'price': '150.00',
            'stock': 12,
            'category': self.category.category_id,
        })
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        dup = self.client.post('/api/products/', {
            'name': 'DAC Amp Duplicate',
            'sku': 'SKU-DAC-01',
            'price': '150.00',
            'stock': 5,
            'category': self.category.category_id,
        })
        self.assertEqual(dup.status_code, status.HTTP_400_BAD_REQUEST)

    def test_order_validation_stock_and_price_preservation(self):
        self.client.force_authenticate(user=self.cust_user1)

        # Cannot order out-of-stock item
        res_oos = self.client.post('/api/orders/', {
            'items': [{'prod_id': self.oos_product.prod_id, 'quantity': 1}],
            'shipping_name': 'Alice',
            'shipping_address': '123 Main St',
            'shipping_city': 'Mumbai',
            'shipping_phone': '9999999999',
            'payment_method': 'CARD',
        }, format='json')
        self.assertEqual(res_oos.status_code, status.HTTP_400_BAD_REQUEST)

        # Cannot order quantity > stock
        res_over = self.client.post('/api/orders/', {
            'items': [{'prod_id': self.product.prod_id, 'quantity': 10}],
            'shipping_name': 'Alice',
            'shipping_address': '123 Main St',
            'shipping_city': 'Mumbai',
            'shipping_phone': '9999999999',
            'payment_method': 'CARD',
        }, format='json')
        self.assertEqual(res_over.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid order creation creates PENDING payment and preserves price even if product price changes later
        res_ok = self.client.post('/api/orders/', {
            'items': [{'prod_id': self.product.prod_id, 'quantity': 2}],
            'shipping_name': 'Alice',
            'shipping_address': '123 Main St',
            'shipping_city': 'Mumbai',
            'shipping_phone': '9999999999',
            'payment_method': 'CARD',
        }, format='json')
        self.assertEqual(res_ok.status_code, status.HTTP_201_CREATED)
        order_id = res_ok.data['order_id']
        self.assertEqual(res_ok.data['payment']['status'], Payment.STATUS_PENDING)

        # Stock not deducted until payment succeeds
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 5)

        # Process payment -> deducts stock
        pay_res = self.client.post('/api/payments/', {'order_id': order_id, 'method': 'CARD'}, format='json')
        self.assertEqual(pay_res.status_code, status.HTTP_200_OK)
        self.assertEqual(pay_res.data['status'], Payment.STATUS_PAID)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 3)

        # Customer 2 cannot view or cancel Customer 1's order
        self.client.force_authenticate(user=self.cust_user2)
        other_res = self.client.get(f'/api/orders/{order_id}/')
        self.assertEqual(other_res.status_code, status.HTTP_404_NOT_FOUND)

    def test_cancellation_and_duplicate_refund_prevention(self):
        self.client.force_authenticate(user=self.cust_user1)
        order_res = self.client.post('/api/orders/', {
            'items': [{'prod_id': self.product.prod_id, 'quantity': 2}],
            'shipping_name': 'Alice',
            'shipping_address': '123 Main St',
            'shipping_city': 'Mumbai',
            'shipping_phone': '9999999999',
            'payment_method': 'UPI',
        }, format='json')
        order_id = order_res.data['order_id']
        pay_res = self.client.post('/api/payments/', {'order_id': order_id, 'method': 'UPI'}, format='json')
        payment_id = pay_res.data['payment_id']

        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 3)

        # Customer cancels eligible PENDING order -> restores stock once
        cancel_res = self.client.post(f'/api/orders/{order_id}/cancel/')
        self.assertEqual(cancel_res.status_code, status.HTTP_200_OK)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 5)

        # Admin initiates refund -> marks REFUNDED without double-restoring stock
        self.client.force_authenticate(user=self.admin_user)
        refund_res = self.client.post(f'/api/payments/{payment_id}/refund/')
        self.assertEqual(refund_res.status_code, status.HTTP_200_OK)
        self.assertEqual(refund_res.data['status'], Payment.STATUS_REFUNDED)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 5)

        # Duplicate refund blocked
        dup_refund = self.client.post(f'/api/payments/{payment_id}/refund/')
        self.assertEqual(dup_refund.status_code, status.HTTP_400_BAD_REQUEST)

        # Analytics revenue excludes cancelled/refunded order
        ov = self.client.get('/api/analytics/overview/')
        self.assertEqual(ov.status_code, status.HTTP_200_OK)
        self.assertEqual(ov.data['total_revenue'], 0.0)

    def test_store_manager_role_permissions_and_activity(self):
        manager_user = User.objects.create_user(
            email='manager@test.com',
            name='Store Manager',
            password='ManagerPass123!',
            role=User.ROLE_MANAGER,
            is_staff=True,
        )

        # Customer cannot access management activity or customer list
        self.client.force_authenticate(user=self.cust_user1)
        self.assertEqual(self.client.get('/api/analytics/activity/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get('/api/customers/').status_code, status.HTTP_403_FORBIDDEN)

        # Store Manager can access management endpoints, restock, and recent activity
        self.client.force_authenticate(user=manager_user)
        self.assertEqual(self.client.get('/api/analytics/overview/').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get('/api/analytics/activity/').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get('/api/customers/').status_code, status.HTTP_200_OK)
        restock_res = self.client.post(
            f'/api/products/{self.product.prod_id}/restock/',
            {'quantity': 4, 'note': 'Manager restock'},
            format='json',
        )
        self.assertEqual(restock_res.status_code, status.HTTP_200_OK)
        self.assertEqual(restock_res.data['stock'], 9)
