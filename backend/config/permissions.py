from rest_framework.permissions import BasePermission, SAFE_METHODS


def is_management_user(user):
    """Return True for authenticated Store Managers and Admins."""
    return bool(
        user
        and user.is_authenticated
        and (getattr(user, 'role', None) in ('MANAGER', 'ADMIN') or user.is_staff)
    )


def is_admin_user(user):
    """Return True strictly for authenticated Admins."""
    return bool(
        user
        and user.is_authenticated
        and (getattr(user, 'role', None) == 'ADMIN' or user.is_superuser)
    )


class IsManagerOrAdmin(BasePermission):
    """Allow access only to authenticated Store Managers and Admins."""

    def has_permission(self, request, view):
        return is_management_user(request.user)


class IsManagerOrAdminOrReadOnly(BasePermission):
    """Allow read-only access to anyone, write access only to Store Managers and Admins."""

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return is_management_user(request.user)


class IsAdminUserRole(BasePermission):
    """Allow access only to authenticated users with ADMIN role."""

    def has_permission(self, request, view):
        return is_admin_user(request.user)


class IsAdminOrReadOnly(BasePermission):
    """Allow read-only access to anyone, write access only to ADMIN."""

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return is_admin_user(request.user)


class IsCustomerUserRole(BasePermission):
    """Allow access to authenticated customers (or management users when permitted)."""

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)
