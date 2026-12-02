import axios from 'axios';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) prom.reject(error);
    else prom.resolve(token);
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/auth/login/') &&
      !originalRequest.url?.includes('/auth/refresh/')
    ) {
      const refreshToken = localStorage.getItem('refresh_token');
      if (!refreshToken) {
        return Promise.reject(error);
      }
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((token) => {
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return api(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const res = await axios.post(`${API_BASE_URL}/auth/refresh/`, { refresh: refreshToken });
        const newAccess = res.data.access;
        localStorage.setItem('access_token', newAccess);
        if (res.data.refresh) {
          localStorage.setItem('refresh_token', res.data.refresh);
        }
        processQueue(null, newAccess);
        originalRequest.headers.Authorization = `Bearer ${newAccess}`;
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('auth_user');
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(error);
  }
);

export const extractErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  const data = error?.response?.data;
  if (!data) return error?.message || fallback;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) return data.detail.join(', ');
  if (typeof data === 'string') return data;
  return fallback;
};

export const authAPI = {
  register: (payload) => api.post('/auth/register/', payload),
  login: (payload) => api.post('/auth/login/', payload),
  logout: (refresh) => api.post('/auth/logout/', { refresh }),
  getProfile: () => api.get('/auth/profile/'),
  updateProfile: (payload) => api.patch('/auth/profile/', payload),
};

export const catalogAPI = {
  getCategories: () => api.get('/categories/'),
  createCategory: (payload) => api.post('/categories/', payload),
  updateCategory: (id, payload) => api.put(`/categories/${id}/`, payload),
  deleteCategory: (id) => api.delete(`/categories/${id}/`),

  getProducts: (params) => api.get('/products/', { params }),
  getProduct: (id) => api.get(`/products/${id}/`),
  createProduct: (payload) => api.post('/products/', payload),
  updateProduct: (id, payload) => api.put(`/products/${id}/`, payload),
  deleteProduct: (id) => api.delete(`/products/${id}/`),
  restockProduct: (id, payload) => api.post(`/products/${id}/restock/`, payload),
  getInventoryLogs: (params) => api.get('/inventory/logs/', { params }),
};

export const customersAPI = {
  getCustomers: (params) => api.get('/customers/', { params }),
  getCustomer: (id) => api.get(`/customers/${id}/`),
  updateCustomer: (id, payload) => api.put(`/customers/${id}/`, payload),
  deleteCustomer: (id) => api.delete(`/customers/${id}/`),
  getCustomerOrders: (id) => api.get(`/customers/${id}/orders/`),
};

export const ordersAPI = {
  getOrders: (params) => api.get('/orders/', { params }),
  getOrder: (id) => api.get(`/orders/${id}/`),
  createOrder: (payload) => api.post('/orders/', payload),
  updateOrderStatus: (id, status) => api.patch(`/orders/${id}/`, { status }),
  cancelOrder: (id) => api.post(`/orders/${id}/cancel/`),
};

export const paymentsAPI = {
  getPayments: (params) => api.get('/payments/', { params }),
  processPayment: (payload) => api.post('/payments/', payload),
  refundPayment: (id) => api.post(`/payments/${id}/refund/`),
};

export const recommendationsAPI = {
  getPersonalized: (limit = 8) => api.get('/recommendations/personalized/', { params: { limit } }),
  getTrending: (limit = 8) => api.get('/recommendations/trending/', { params: { limit } }),
  getSimilar: (productId, limit = 6) => api.get(`/recommendations/similar/${productId}/`, { params: { limit } }),
  getHistory: (params) => api.get('/recommendations/history/', { params }),
  getRecentlyViewed: () => api.get('/recommendations/recently-viewed/'),
  trackInteraction: (prodId, interactionType) =>
    api.post('/recommendations/interactions/', { prod_id: prodId, interaction_type: interactionType }),
};

export const analyticsAPI = {
  getOverview: (params) => api.get('/analytics/overview/', { params }),
  getRevenue: (params) => api.get('/analytics/revenue/', { params }),
  getTopProducts: (params) => api.get('/analytics/top-products/', { params }),
  getCustomerTrends: (params) => api.get('/analytics/customer-trends/', { params }),
  getInventory: () => api.get('/analytics/inventory/'),
  getRecentActivity: (limit = 12) => api.get('/analytics/activity/', { params: { limit } }),
  exportCSV: () => api.get('/analytics/export-csv/', { responseType: 'blob' }),
};

export const aiAPI = {
  chatAssistant: (query, sessionKey) =>
    api.post('/ai/assistant/chat/', { query, session_key: sessionKey || '' }),
  getAssistantHistory: (sessionKey) =>
    api.get('/ai/assistant/history/', { params: { session_key: sessionKey } }),
  getCustomerInsights: ({ cartIds = [], budget = null } = {}) =>
    api.post('/ai/insights/', {
      cart_ids: cartIds,
      ...(budget !== null && budget !== '' ? { budget } : {}),
    }),
  checkCompatibility: (purchasedId, targetId) =>
    api.get('/ai/compatibility/', { params: { purchased_id: purchasedId, target_id: targetId } }),
  getVoicePreferences: () => api.get('/ai/voice/preferences/'),
  updateVoicePreferences: (payload) => api.patch('/ai/voice/preferences/', payload),
  voiceExplainProduct: (payload) => api.post('/ai/voice/explain-product/', payload),
  voiceCommand: (payload) => api.post('/ai/voice/assistant/', payload),
  voiceTranslate: (payload) => api.post('/ai/voice/translate/', payload),
  getDemandForecasting: (refresh = false) =>
    api.get('/ai/forecasting/', { params: { refresh } }),
  getReviews: (params) => api.get('/ai/reviews/', { params }),
  createReview: (payload) => api.post('/ai/reviews/', payload),
  getSentimentAnalytics: () => api.get('/ai/sentiment/analytics/'),
  analyzeSentimentPreview: (text, rating) =>
    api.post('/ai/sentiment/analyze/', { text, rating }),
};

export default api;
