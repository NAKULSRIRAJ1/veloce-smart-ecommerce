import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/ProtectedRoute';

import CustomerLayout from './layouts/CustomerLayout';
import AdminLayout from './layouts/AdminLayout';

// Eagerly load primary entry pages; lazy-load secondary & management bundles for faster TTI
import HomePage from './pages/customer/HomePage';
import { LoginPage, RegisterPage } from './pages/customer/AuthPages';

const ProductListPage = lazy(() => import('./pages/customer/ProductListPage'));
const ProductDetailPage = lazy(() => import('./pages/customer/ProductDetailPage'));
const CartPage = lazy(() => import('./pages/customer/CartPage'));
const CheckoutPage = lazy(() => import('./pages/customer/CheckoutPage'));
const OrdersPage = lazy(() => import('./pages/customer/OrdersPage'));
const ProfilePage = lazy(() => import('./pages/customer/ProfilePage'));
const AssistantPage = lazy(() => import('./pages/customer/AssistantHubPage'));

const AdminOverviewPage = lazy(() => import('./pages/admin/AdminOverviewPage'));
const AdminProductsPage = lazy(() => import('./pages/admin/AdminProductsPage'));
const AdminCategoriesPage = lazy(() => import('./pages/admin/AdminCategoriesPage'));
const AdminCustomersPage = lazy(() => import('./pages/admin/AdminCustomersPage'));
const AdminOrdersPage = lazy(() => import('./pages/admin/AdminOrdersPage'));
const AdminPaymentsPage = lazy(() => import('./pages/admin/AdminPaymentsPage'));
const AdminInventoryPage = lazy(() => import('./pages/admin/AdminInventoryPage'));
const AdminRecommendationsPage = lazy(() => import('./pages/admin/AdminRecommendationsPage'));
const AdminForecastingPage = lazy(() => import('./pages/admin/AdminForecastingPage'));
const AdminSentimentPage = lazy(() => import('./pages/admin/AdminSentimentPage'));
const ManagementAIAnalyticsPage = lazy(() => import('./pages/admin/ManagementAIAnalyticsPage'));
const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminAnalyticsPage'));
const AdminSettingsPage = lazy(() => import('./pages/admin/AdminSettingsPage'));

function RouteLoader() {
  return (
    <div className="container" style={{ padding: '48px 24px' }}>
      <div className="skeleton" style={{ height: 240, width: '100%' }} />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <CartProvider>
          <BrowserRouter>
            <Suspense fallback={<RouteLoader />}>
              <Routes>
                {/* Customer Storefront Routes */}
                <Route element={<CustomerLayout />}>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/products" element={<ProductListPage />} />
                  <Route path="/products/:id" element={<ProductDetailPage />} />
                  <Route path="/assistant" element={<AssistantPage />} />
                  <Route path="/cart" element={<CartPage />} />
                  <Route path="/login" element={<LoginPage portalType="customer" />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/manager/login" element={<LoginPage portalType="manager" />} />
                  <Route path="/admin/login" element={<LoginPage portalType="admin" />} />
                  <Route
                    path="/checkout"
                    element={
                      <ProtectedRoute>
                        <CheckoutPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/orders"
                    element={
                      <ProtectedRoute>
                        <OrdersPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/profile"
                    element={
                      <ProtectedRoute>
                        <ProfilePage />
                      </ProtectedRoute>
                    }
                  />
                </Route>

                {/* Store Manager Dashboard Routes (/manager/*) */}
                <Route
                  path="/manager"
                  element={
                    <ProtectedRoute allowedRoles={['MANAGER', 'ADMIN']} loginPath="/manager/login">
                      <AdminLayout portalType="manager" />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<Navigate to="/manager/dashboard" replace />} />
                  <Route path="dashboard" element={<AdminOverviewPage />} />
                  <Route path="products" element={<AdminProductsPage />} />
                  <Route path="categories" element={<AdminCategoriesPage />} />
                  <Route path="customers" element={<AdminCustomersPage />} />
                  <Route path="orders" element={<AdminOrdersPage />} />
                  <Route path="payments" element={<AdminPaymentsPage />} />
                  <Route path="inventory" element={<AdminInventoryPage />} />
                  <Route path="ai-analytics" element={<ManagementAIAnalyticsPage />} />
                  <Route path="forecasting" element={<AdminForecastingPage />} />
                  <Route path="sentiment" element={<AdminSentimentPage />} />
                  <Route path="recommendations" element={<AdminRecommendationsPage />} />
                  <Route path="analytics" element={<AdminAnalyticsPage />} />
                </Route>

                {/* Admin Console Routes (/admin/*) */}
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                      <AdminLayout portalType="admin" />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<Navigate to="/admin/dashboard" replace />} />
                  <Route path="dashboard" element={<AdminOverviewPage />} />
                  <Route path="products" element={<AdminProductsPage />} />
                  <Route path="categories" element={<AdminCategoriesPage />} />
                  <Route path="customers" element={<AdminCustomersPage />} />
                  <Route path="orders" element={<AdminOrdersPage />} />
                  <Route path="payments" element={<AdminPaymentsPage />} />
                  <Route path="inventory" element={<AdminInventoryPage />} />
                  <Route path="ai-analytics" element={<ManagementAIAnalyticsPage />} />
                  <Route path="forecasting" element={<AdminForecastingPage />} />
                  <Route path="sentiment" element={<AdminSentimentPage />} />
                  <Route path="recommendations" element={<AdminRecommendationsPage />} />
                  <Route path="analytics" element={<AdminAnalyticsPage />} />
                  <Route path="settings" element={<AdminSettingsPage />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </CartProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
