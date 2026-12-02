from datetime import timedelta
import numpy as np
import pandas as pd
from django.db import transaction
from django.utils import timezone
from sklearn.linear_model import Ridge

from orders.models import Order, OrderItem
from products.models import Product
from .models import DemandForecast


def _forecast_single_product(product, daily_series, lookback_days=120):
    """
    Fit a Ridge regression trend model + recency-weighted velocity estimator
    on a product's daily historical sales series to predict next 7d and 30d demand.
    Always guards against negative forecasts, negative restock, and sparse history.
    """
    total_units = float(daily_series.sum())
    non_zero_days = int((daily_series > 0).sum())
    historical_30d = int(daily_series.iloc[-30:].sum())
    recent_14d_avg = float(daily_series.iloc[-14:].mean())
    prior_30d_avg = (
        float(daily_series.iloc[-60:-30].mean())
        if len(daily_series) >= 60
        else float(daily_series.mean())
    )

    if total_units == 0:
        risk = DemandForecast.RISK_CRITICAL if product.stock == 0 else (
            DemandForecast.RISK_LOW if product.stock <= 5 else DemandForecast.RISK_HEALTHY
        )
        restock = 10 if product.stock == 0 else (5 if product.stock <= 5 else 0)
        explanation = (
            f'Insufficient sales history (0 units sold in last {lookback_days} days). '
            + (
                'Product is currently out of stock; suggested minimum restock of 10 units.'
                if product.stock == 0
                else f'Current stock is {product.stock} units ({risk} status).'
            )
        )
        return {
            'predicted_7d_units': 0.0,
            'predicted_30d_units': 0.0,
            'daily_velocity': 0.0,
            'historical_30d_units': 0,
            'current_stock_snapshot': max(0, int(product.stock)),
            'projected_stockout_days': 0.0 if product.stock == 0 else None,
            'recommended_restock_qty': max(0, restock),
            'shortage_risk': risk,
            'trend_direction': DemandForecast.TREND_STABLE,
            'confidence_score': 0.32,
            'insufficient_data': True,
            'explanation': explanation,
        }

    # Build time-series features for Ridge regression on rolling 7-day demand
    rolling_7 = daily_series.rolling(window=7, min_periods=1).mean().values
    X = np.column_stack([
        np.arange(len(rolling_7), dtype=np.float64),
        np.arange(len(rolling_7), dtype=np.float64) ** 0.5,
    ])
    y = rolling_7.astype(np.float64)

    model = Ridge(alpha=5.0)
    model.fit(X, y)

    future_7_idx = np.arange(len(rolling_7), len(rolling_7) + 7, dtype=np.float64)
    future_30_idx = np.arange(len(rolling_7), len(rolling_7) + 30, dtype=np.float64)

    X_7 = np.column_stack([future_7_idx, future_7_idx ** 0.5])
    X_30 = np.column_stack([future_30_idx, future_30_idx ** 0.5])

    ridge_7_daily = np.clip(model.predict(X_7), 0.0, None)
    ridge_30_daily = np.clip(model.predict(X_30), 0.0, None)

    long_avg = float(daily_series.mean())
    blended_recent_vel = 0.65 * recent_14d_avg + 0.35 * long_avg

    pred_7d = max(0.0, round(float(0.55 * ridge_7_daily.sum() + 0.45 * (blended_recent_vel * 7.0)), 2))
    pred_30d = max(0.0, round(float(0.55 * ridge_30_daily.sum() + 0.45 * (blended_recent_vel * 30.0)), 2))
    daily_vel = max(0.0, round(pred_30d / 30.0, 3))

    slope_ratio = (recent_14d_avg - prior_30d_avg) / max(prior_30d_avg, 0.05)
    if slope_ratio > 0.15:
        trend = DemandForecast.TREND_GROWING
    elif slope_ratio < -0.15:
        trend = DemandForecast.TREND_DECLINING
    else:
        trend = DemandForecast.TREND_STABLE

    if daily_vel > 0:
        stockout_days = round(max(0.0, product.stock / daily_vel), 1)
    else:
        stockout_days = None

    if product.stock == 0 or (pred_7d > 0 and product.stock < pred_7d):
        risk = DemandForecast.RISK_CRITICAL
    elif (pred_30d > 0 and product.stock < pred_30d) or product.stock <= 5:
        risk = DemandForecast.RISK_LOW
    else:
        risk = DemandForecast.RISK_HEALTHY

    # Recommended restock includes a 20% safety buffer over 30-day demand
    target_stock = int(np.ceil(pred_30d * 1.2))
    restock_qty = max(0, target_stock - product.stock)

    insufficient_data = non_zero_days < 3
    r2 = max(0.0, float(model.score(X, y))) if np.std(y) > 0 else 0.45
    density_bonus = min(0.45, non_zero_days / 25.0)
    confidence = round(min(0.96, max(0.38, 0.38 + 0.35 * r2 + density_bonus * 0.4)), 3)
    if insufficient_data:
        confidence = min(confidence, 0.55)

    stockout_note = (
        f'Projected stockout in ~{stockout_days} days.'
        if stockout_days is not None
        else 'Sufficient stock for baseline demand.'
    )
    sparse_note = ' (Limited order history; conservative estimate.)' if insufficient_data else ''
    restock_note = (
        f' Recommend +{restock_qty} units (20% safety buffer).'
        if restock_qty > 0
        else ' Current stock meets 30-day safety target.'
    )
    explanation = (
        f'{int(total_units)} units sold across {non_zero_days} active day(s) '
        f'({historical_30d} in last 30d; {daily_vel:.2f}/day velocity, {trend.lower()} trend). '
        f'{stockout_note}{restock_note}{sparse_note}'
    )

    return {
        'predicted_7d_units': pred_7d,
        'predicted_30d_units': pred_30d,
        'daily_velocity': daily_vel,
        'historical_30d_units': historical_30d,
        'current_stock_snapshot': max(0, int(product.stock)),
        'projected_stockout_days': stockout_days,
        'recommended_restock_qty': restock_qty,
        'shortage_risk': risk,
        'trend_direction': trend,
        'confidence_score': confidence,
        'insufficient_data': insufficient_data,
        'explanation': explanation,
    }


@transaction.atomic
def generate_and_store_forecasts(lookback_days=120):
    """
    Train/run ML demand forecasting across all active products from historical
    OrderItem records and persist latest DemandForecast rows in PostgreSQL.
    """
    now = timezone.now()
    start_date = (now - timedelta(days=lookback_days - 1)).date()
    end_date = now.date()

    products = list(Product.objects.select_related('category').filter(is_active=True).order_by('prod_id'))
    if not products:
        return []

    order_rows = list(
        OrderItem.objects.exclude(order__status=Order.STATUS_CANCELLED)
        .filter(order__order_date__date__gte=start_date)
        .values_list('product_id', 'order__order_date', 'quantity')
    )

    date_index = pd.date_range(start=start_date, end=end_date, freq='D')
    prod_daily = {p.prod_id: pd.Series(0.0, index=date_index) for p in products}

    for pid, order_dt, qty in order_rows:
        if pid in prod_daily and order_dt is not None:
            day_key = pd.Timestamp(order_dt.date())
            if day_key in prod_daily[pid].index:
                prod_daily[pid].loc[day_key] += float(qty)

    DemandForecast.objects.all().delete()
    forecasts_to_create = []
    for product in products:
        metrics = _forecast_single_product(product, prod_daily[product.prod_id], lookback_days=lookback_days)
        forecasts_to_create.append(DemandForecast(product=product, **metrics))

    DemandForecast.objects.bulk_create(forecasts_to_create)
    return list(
        DemandForecast.objects.select_related('product', 'product__category')
        .order_by('-predicted_30d_units', 'projected_stockout_days')
    )


def get_forecast_dashboard_data(force_refresh=False):
    """
    Return persisted DemandForecast metrics plus store-wide historical vs.
    forecasted 30-day unit trajectory for manager & admin charts.
    """
    forecasts = list(
        DemandForecast.objects.select_related('product', 'product__category')
        .order_by('-predicted_30d_units', 'product__stock')
    )
    if force_refresh or not forecasts:
        forecasts = generate_and_store_forecasts()

    now = timezone.now()
    hist_start = (now - timedelta(days=83)).date()
    order_rows = list(
        OrderItem.objects.exclude(order__status=Order.STATUS_CANCELLED)
        .filter(order__order_date__date__gte=hist_start)
        .values_list('order__order_date', 'quantity')
    )

    weekly_hist = {}
    for order_dt, qty in order_rows:
        if order_dt is None:
            continue
        week_start = order_dt.date() - timedelta(days=order_dt.date().weekday())
        key = week_start.strftime('%Y-%m-%d')
        weekly_hist[key] = weekly_hist.get(key, 0) + int(qty)

    timeline = []
    current_week = hist_start - timedelta(days=hist_start.weekday())
    end_week = now.date() - timedelta(days=now.date().weekday())
    while current_week <= end_week:
        key = current_week.strftime('%Y-%m-%d')
        timeline.append({
            'period': current_week.strftime('%b %d'),
            'actual_units': weekly_hist.get(key, 0),
            'predicted_units': None,
        })
        current_week += timedelta(days=7)

    total_7d = round(sum(f.predicted_7d_units for f in forecasts), 1)
    total_30d = round(sum(f.predicted_30d_units for f in forecasts), 1)
    weekly_projected_avg = round(total_30d / 4.28, 1) if total_30d > 0 else 0.0

    for w in range(1, 5):
        future_date = end_week + timedelta(days=7 * w)
        timeline.append({
            'period': f"{future_date.strftime('%b %d')} (Est)",
            'actual_units': None,
            'predicted_units': round(total_7d if w == 1 else weekly_projected_avg, 1),
        })

    critical_items = [f for f in forecasts if f.shortage_risk == DemandForecast.RISK_CRITICAL]
    low_items = [f for f in forecasts if f.shortage_risk == DemandForecast.RISK_LOW]

    return {
        'summary': {
            'total_predicted_7d_units': total_7d,
            'total_predicted_30d_units': total_30d,
            'critical_shortage_count': len(critical_items),
            'low_shortage_count': len(low_items),
            'products_analyzed': len(forecasts),
            'last_generated_at': forecasts[0].generated_at if forecasts else None,
            'model_name': forecasts[0].model_name if forecasts else 'Ridge-Velocity-TimeSeries-v1',
        },
        'timeline': timeline,
        'forecasts': forecasts,
    }
