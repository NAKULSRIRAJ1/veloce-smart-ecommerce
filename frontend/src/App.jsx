import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/ProtectedRoute';

import CustomerLayout from './layouts/CustomerLayout';
import AdminLayout from './layouts/AdminLayout';

import HomePage from './pages/customer/HomePage';
import ProductListPage from './pages/customer/ProductListPage';
import ProductDetailPage from './pages/customer/ProductDetailPage';
import CartPage from './pages/customer/CartPage';
import CheckoutPage from './pages/customer/CheckoutPage';
import OrdersPage from './pages/customer/OrdersPage';
import ProfilePage from './pages/customer/ProfilePage';
import AssistantPage from './pages/customer/AssistantPage';
import { LoginPage, RegisterPage } from './pages/customer/AuthPages';

import AdminOverviewPage from './pages/admin/AdminOverviewPage';
import AdminProductsPage from './pages/admin/AdminProductsPage';
import AdminCategoriesPage from './pages/admin/AdminCategoriesPage';
import AdminCustomersPage from './pages/admin/AdminCustomersPage';
import AdminOrdersPage from './pages/admin/AdminOrdersPage';
import AdminPaymentsPage from './pages/admin/AdminPaymentsPage';
import AdminInventoryPage from './pages/admin/AdminInventoryPage';
import AdminRecommendationsPage from './pages/admin/AdminRecommendationsPage';
import AdminForecastingPage from './pages/admin/AdminForecastingPage';
import AdminSentimentPage from './pages/admin/AdminSentimentPage';
import ManagementAIAnalyticsPage from './pages/admin/ManagementAIAnalyticsPage';
import AdminAnalyticsPage from './pages/admin/AdminAnalyticsPage';
import AdminSettingsPage from './pages/admin/AdminSettingsPage';

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <CartProvider>
          <BrowserRouter>
            <Routes>
              {/* Customer Storefront Routes (Unchanged) */}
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
          </BrowserRouter>
        </CartProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
