import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({ children, allowedRoles = null, requireAdmin = false, loginPath = '/login' }) {
  const { user, isAuthenticated, isAdmin, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="container" style={{ padding: '64px 24px' }}>
        <div className="skeleton" style={{ height: 220, width: '100%' }} />
      </div>
    );
  }

  if (!isAuthenticated) {
    const targetLogin = requireAdmin ? '/admin/login' : loginPath;
    return <Navigate to={targetLogin} state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user?.role)) {
    if (user?.role === 'MANAGER') {
      return <Navigate to="/manager/dashboard" replace />;
    }
    if (user?.role === 'ADMIN') {
      return <Navigate to="/admin/dashboard" replace />;
    }
    return <Navigate to="/" replace />;
  }

  if (requireAdmin && !isAdmin) {
    if (user?.role === 'MANAGER') {
      return <Navigate to="/manager/dashboard" replace />;
    }
    return <Navigate to="/" replace />;
  }

  return children;
}
