"""Límites de intentos por IP del visitante.

Detrás del proxy de la web (``frontend/app/api/[...path]/route.ts``), todas las peticiones llegan a la API
desde la IP del servidor web. El proxy envía la IP real del visitante en ``X-Client-IP`` junto con
``X-Proxy-Secret``; la API solo la acepta si ese secreto coincide con ``TRUSTED_PROXY_SECRET``.
Sin secreto válido se usa la regla normal de DRF (``REST_FRAMEWORK["NUM_PROXIES"]``).
"""

from django.conf import settings
from django.utils.crypto import constant_time_compare
from rest_framework.throttling import ScopedRateThrottle


def trusted_client_ip(request) -> str:
    """IP del visitante enviada por el proxy de la web, o vacío si el proxy no está autenticado."""
    secret = getattr(settings, "TRUSTED_PROXY_SECRET", "")
    if not secret:
        return ""
    if not constant_time_compare(request.META.get("HTTP_X_PROXY_SECRET", ""), secret):
        return ""
    return request.META.get("HTTP_X_CLIENT_IP", "").strip()[:64]


class ClientIPScopedRateThrottle(ScopedRateThrottle):
    def get_ident(self, request):
        return trusted_client_ip(request) or super().get_ident(request)
