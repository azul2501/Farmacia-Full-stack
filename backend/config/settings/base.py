import os
from datetime import timedelta
from pathlib import Path

from corsheaders.defaults import default_headers
from django.urls import reverse_lazy

BASE_DIR = Path(__file__).resolve().parents[2]


def env_bool(name: str, default: bool = False) -> bool:
    return os.getenv(name, str(default)).lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "unsafe-development-key-change-before-production")
DEBUG = env_bool("DJANGO_DEBUG")
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")

# Version publicada del producto. Debe coincidir con NEXT_PUBLIC_APP_VERSION del frontend.
APP_VERSION = int(os.getenv("APP_VERSION", "1"))
# Version minima que habilita cada funcion opcional (ver apps/core/features.py).
FEATURE_VERSIONS = {
    "credit_sales": 2,
    "finance": 2,
    "multi_branch": 3,
    "transfers": 3,
    "customer_requests": 3,
}

INSTALLED_APPS = [
    # Tema del panel de superadmin; debe ir antes de django.contrib.admin.
    "unfold",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "django_filters",
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "drf_spectacular",
    "storages",
    "apps.core",
    "apps.accounts",
    "apps.tenancy",
    "apps.audit",
    "apps.catalog",
    "apps.inventory",
    "apps.purchases",
    "apps.cash",
    "apps.sales",
    "apps.transfers",
    "apps.finance",
    "apps.customer_requests",
    "apps.reports",
    "apps.digemid",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    }
]
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]
AUTH_USER_MODEL = "accounts.User"

LANGUAGE_CODE = "es-pe"
TIME_ZONE = "America/Lima"
USE_I18N = True
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_PAGINATION_CLASS": "apps.core.pagination.FrontendPagination",
    "PAGE_SIZE": 25,
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "apps.core.filters.StableOrderingFilter",
    ],
    "EXCEPTION_HANDLER": "apps.core.exceptions.api_exception_handler",
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DATETIME_FORMAT": "%Y-%m-%dT%H:%M:%S%z",
    "COERCE_DECIMAL_TO_STRING": True,
    # Solo las vistas con throttle_scope usan estos limites (por ejemplo, el registro publico).
    "DEFAULT_THROTTLE_RATES": {"signup": os.getenv("SIGNUP_THROTTLE_RATE", "5/hour")},
    # Proxies delante de la API que agregan su IP a X-Forwarded-For (Cloud Run: 1). Vacío = regla por defecto.
    "NUM_PROXIES": int(os.environ["DRF_NUM_PROXIES"]) if os.getenv("DRF_NUM_PROXIES") else None,
}

# Secreto compartido con el proxy de la web para confiar en su X-Client-IP (ver apps/core/throttling.py).
TRUSTED_PROXY_SECRET = os.getenv("TRUSTED_PROXY_SECRET", "")

# Registro de boticas: consulta de RUC. La URL lleva {ruc}; vacia = no consultar (queda por verificar).
RUC_LOOKUP_URL = os.getenv("RUC_LOOKUP_URL", "")
RUC_LOOKUP_TIMEOUT = float(os.getenv("RUC_LOOKUP_TIMEOUT", "5"))
# Alertas sanitarias de DIGEMID (comando sync_digemid_alerts).
DIGEMID_ALERTS_TIMEOUT = float(os.getenv("DIGEMID_ALERTS_TIMEOUT", "15"))

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Botica SaaS API",
    "DESCRIPTION": "API multiempresa para operacion de boticas.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "ENUM_NAME_OVERRIDES": {
        "PurchaseStatusEnum": "apps.purchases.models.PurchaseStatus.choices",
        "CashSessionStatusEnum": "apps.cash.models.CashSessionStatus.choices",
        "SaleStatusEnum": "apps.sales.models.SaleStatus.choices",
        "TransferStatusEnum": "apps.transfers.models.TransferStatus.choices",
        "AccountStatusEnum": "apps.finance.models.AccountStatus.choices",
        "FinancialMovementStatusEnum": "apps.finance.models.FinancialMovementStatus.choices",
        "CustomerRequestStatusEnum": "apps.customer_requests.models.CustomerRequestStatus.choices",
        "PaymentMethodEnum": "apps.core.choices.PaymentMethod.choices",
        "PaymentConditionEnum": "apps.core.choices.PaymentCondition.choices",
    },
}

CORS_ALLOWED_ORIGINS = env_list(
    "CORS_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3010"
)
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")
CORS_ALLOW_CREDENTIALS = env_bool("CORS_ALLOW_CREDENTIALS", True)
CORS_ALLOW_HEADERS = (*default_headers, "x-company-id", "idempotency-key")

JWT_REFRESH_COOKIE_NAME = os.getenv("JWT_REFRESH_COOKIE_NAME", "boticas_refresh")
JWT_COOKIE_SECURE = env_bool("JWT_COOKIE_SECURE", not DEBUG)
JWT_COOKIE_SAMESITE = os.getenv("JWT_COOKIE_SAMESITE", "Lax")
# En produccion con frontend y API en subdominios distintos (app.midominio.com / api.midominio.com)
# usar ".midominio.com" para que el middleware de Next vea la cookie de refresco.
JWT_COOKIE_DOMAIN = os.getenv("JWT_COOKIE_DOMAIN") or None

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
# REDIS_URL vacío (por ejemplo en Cloud Run sin Redis) usa una caché en memoria por proceso.
# Hoy la caché no guarda nada que deba compartirse entre instancias.
if REDIS_URL:
    CACHES = {
        "default": {
            "BACKEND": "django_redis.cache.RedisCache",
            "LOCATION": REDIS_URL,
            "OPTIONS": {"CLIENT_CLASS": "django_redis.client.DefaultClient"},
        }
    }
else:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "farmacia"}}

CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/1")
CELERY_RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", "redis://localhost:6379/2")
CELERY_TASK_TRACK_STARTED = True
CELERY_TASK_TIME_LIMIT = 30 * 60
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_SERIALIZER = "json"
CELERY_RESULT_SERIALIZER = "json"

if env_bool("USE_S3"):
    STORAGES = {
        "default": {
            "BACKEND": "storages.backends.s3.S3Storage",
            "OPTIONS": {
                "bucket_name": os.getenv("AWS_STORAGE_BUCKET_NAME"),
                "access_key": os.getenv("AWS_ACCESS_KEY_ID"),
                "secret_key": os.getenv("AWS_SECRET_ACCESS_KEY"),
                "endpoint_url": os.getenv("AWS_S3_ENDPOINT_URL") or None,
                "region_name": os.getenv("AWS_S3_REGION_NAME", "us-east-1"),
                "default_acl": None,
                "file_overwrite": False,
            },
        },
        "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
    }
else:
    STORAGES = {
        "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
        "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
    }

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"simple": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "simple"}},
    "root": {"handlers": ["console"], "level": os.getenv("DJANGO_LOG_LEVEL", "INFO")},
    "loggers": {"django.db.backends": {"level": "WARNING"}},
}


# Panel de superadmin (/admin/) con Django Unfold.
UNFOLD = {
    "SITE_TITLE": "Botica Farma – Admin",
    "SITE_HEADER": "Botica Farma",
    "SITE_SUBHEADER": "Panel de superadmin",
    "ENVIRONMENT": "apps.tenancy.dashboard.environment_callback",
    "DASHBOARD_CALLBACK": "apps.tenancy.dashboard.dashboard_callback",
    "SIDEBAR": {
        "show_search": True,
        "show_all_applications": True,
        "navigation": [
            {
                "title": "Clientes",
                "items": [
                    {
                        "title": "Inicio",
                        "icon": "dashboard",
                        "link": reverse_lazy("admin:index"),
                    },
                    {
                        "title": "Boticas",
                        "icon": "storefront",
                        "link": reverse_lazy("admin:tenancy_company_changelist"),
                    },
                    {
                        "title": "Planes",
                        "icon": "workspace_premium",
                        "link": reverse_lazy("admin:tenancy_subscriptionplan_changelist"),
                    },
                    {
                        "title": "Usuarios",
                        "icon": "person",
                        "link": reverse_lazy("admin:accounts_user_changelist"),
                    },
                ],
            },
            {
                "title": "Operación (solo lectura)",
                "items": [
                    {
                        "title": "Ventas",
                        "icon": "receipt_long",
                        "link": reverse_lazy("admin:sales_sale_changelist"),
                    },
                    {
                        "title": "Productos",
                        "icon": "medication",
                        "link": reverse_lazy("admin:catalog_product_changelist"),
                    },
                ],
            },
            {
                "title": "DIGEMID",
                "items": [
                    {
                        "title": "Catálogo maestro",
                        "icon": "inventory_2",
                        "link": reverse_lazy("admin:digemid_masterproduct_changelist"),
                    },
                    {
                        "title": "Alertas sanitarias",
                        "icon": "campaign",
                        "link": reverse_lazy("admin:digemid_digemidalert_changelist"),
                    },
                    {
                        "title": "Códigos de barras",
                        "icon": "barcode",
                        "link": reverse_lazy("admin:digemid_masterbarcode_changelist"),
                    },
                ],
            },
            {
                "title": "Sistema",
                "items": [
                    {
                        "title": "Auditoría",
                        "icon": "history",
                        "link": reverse_lazy("admin:audit_auditevent_changelist"),
                    },
                ],
            },
        ],
    },
}
