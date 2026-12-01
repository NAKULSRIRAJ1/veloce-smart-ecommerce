import csv
from django.http import HttpResponse
from rest_framework.response import Response
from rest_framework.views import APIView

from config.permissions import IsManagerOrAdmin
from orders.models import Order
from .services import (
    get_customer_trends,
    get_inventory_analytics,
    get_monthly_revenue_and_orders,
    get_overview_metrics,
    get_recent_activity,
    get_top_products_and_categories,
)


class OverviewAnalyticsView(APIView):
    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        return Response(get_overview_metrics(start_date=start_date, end_date=end_date))


class RevenueAnalyticsView(APIView):
    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        return Response(get_monthly_revenue_and_orders(start_date=start_date, end_date=end_date))


class TopProductsAnalyticsView(APIView):
    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        limit = int(request.query_params.get('limit', 10))
        return Response(get_top_products_and_categories(start_date=start_date, end_date=end_date, limit=limit))


class CustomerTrendsAnalyticsView(APIView):
    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        return Response(get_customer_trends(start_date=start_date, end_date=end_date))


class InventoryAnalyticsView(APIView):
    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        return Response(get_inventory_analytics())


class RecentActivityAnalyticsView(APIView):
    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        limit = min(int(request.query_params.get('limit', 12)), 30)
        return Response(get_recent_activity(limit=limit))


class ExportSalesCSVView(APIView):
    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        response = HttpResponse(content_type='text/csv')
        response['Content-Disposition'] = 'attachment; filename="sales-report.csv"'
        writer = csv.writer(response)
        writer.writerow([
            'Order ID',
            'Order Date',
            'Customer Name',
            'Customer Email',
            'Order Status',
            'Total Amount',
            'Payment Method',
            'Payment Status',
            'Sample Data',
        ])

        orders = Order.objects.select_related('customer').prefetch_related('payments').order_by('-order_date')
        for order in orders:
            payment = order.payments.order_by('-created_at').first()
            writer.writerow([
                order.order_id,
                order.order_date.strftime('%Y-%m-%d %H:%M:%S'),
                order.customer.name,
                order.customer.email,
                order.status,
                f'{order.total_amount:.2f}',
                payment.method if payment else 'N/A',
                payment.status if payment else 'N/A',
                'Yes' if order.is_sample else 'No',
            ])
        return response
