import logging
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger(__name__)


def custom_exception_handler(exc, context):
    """Standardize API error responses while keeping helpful validation details."""
    if isinstance(exc, DjangoValidationError):
        return Response(
            {'detail': exc.messages if hasattr(exc, 'messages') else str(exc)},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if isinstance(exc, IntegrityError):
        logger.warning('Database integrity error: %s', exc)
        return Response(
            {'detail': 'A record with this unique value already exists or violates relational constraints.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    response = exception_handler(exc, context)
    if response is not None:
        if isinstance(response.data, dict) and 'detail' not in response.data:
            # Keep field-level errors accessible while providing a top-level summary
            first_error = next(iter(response.data.values()), 'Validation failed.')
            if isinstance(first_error, list) and first_error:
                summary = str(first_error[0])
            else:
                summary = str(first_error)
            response.data = {
                'detail': summary,
                'errors': response.data,
            }
        return response

    logger.exception('Unhandled API error: %s', exc)
    return Response(
        {'detail': 'An unexpected server error occurred. Please try again.'},
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
