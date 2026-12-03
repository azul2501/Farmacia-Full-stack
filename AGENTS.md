# Contexto para asistentes de IA (Claude Code, Codex, Cursor, etc.)

Léelo completo antes de tocar código. Resume decisiones, convenciones, estado y la guía de soporte.
Si algo aquí contradice el código, manda el código: corrige este archivo en el mismo cambio.

## 1. El producto

- **Botica Farma**: punto de venta SaaS para **boticas pequeñas de una sola tienda en Perú** que venden en mostrador.
- El dueño (Anderson, programador en Perú) quiere canales digitales, sin venta presencial: la botica se registra sola
  (`/signup`), prueba 30 días gratis y él administra todo desde el panel de superadmin (`/admin/`, Django Unfold).
- **Idioma**: toda la interfaz, mensajes, documentación y respuestas al usuario en **español**.
- Detalle funcional y de APIs: `docs/v1.md`. Lista de pruebas manuales: `docs/v1-pruebas.md`.

## 2. Cómo se trabaja (preferencias del dueño)

- PC con **Windows + Git Bash**, proyecto en `C:\projects\FARMACIA`, rama de trabajo **`v1-recorte`**.
  En Git Bash: `rm` (no `del`), `docker compose up -d` (con espacio), comandos desde la raíz salvo que se diga otra cosa.
- **Docker solo para el backend**. `docker compose up -d` levanta `db`, `redis`, `ruc` y `api`; el resto va por perfil:
  `worker` (Celery, `--profile worker`), `digemid-sync` (`--profile jobs`), `minio` + `minio-init` (S3 local,
  `--profile s3` y `USE_S3=true`) y `tests` (`docker compose run --rm tests`). El **frontend se corre aparte** con
  `npm run dev` dentro de `frontend/`. No volver a meter el frontend en `compose.yml` (sí sigue en `compose.prod.yml`).
- **No hacer commit ni push sin que el dueño lo pida.** Secretos y tokens solo en `.env`, nunca en el chat ni en el código.
- Cambios pequeños y explicados en español simple; al terminar, decir qué probar.

## 3. Arquitectura

| Parte | Tecnología | Dónde |
| --- | --- | --- |
| API | Django 6 + DRF, SimpleJWT en cookie, PostgreSQL, Redis | `backend/` |
| Panel superadmin | django-unfold (`/admin/`), dashboard en `templates/admin/index.html` | `backend/apps/*/admin.py` |
| Web | Next.js 15 (App Router), React 19, React Query, react-select | `frontend/` |
| Consulta RUC | contenedor `ruc` (gratis, local) | `compose.yml` |

- **Multiempresa**: cada request lleva `X-Company-ID` (lo pone el frontend). Roles en `apps/accounts/models.py`
  (`OWNER`, `CASHIER`, `INVENTORY_ROLES`, `ALL_COMPANY_ROLES`); permisos con `HasCompanyAccess` + `HasCompanyRole` y
  `role_permissions` por acción.
- **Versiones del producto** (en vez de `mvp: true`): `APP_VERSION` (backend) y `NEXT_PUBLIC_APP_VERSION` (frontend), hoy **1**.
  - Backend: `apps/core/features.py` (`FEATURE_VERSIONS`, `feature_enabled`, `FeatureGatedMixin` → 404,
    `ensure_company_can_operate`). V2: crédito y finanzas; V3: varias sucursales, traslados, solicitudes.
  - Frontend: `lib/modules.ts` (rutas con versión; lo que no está habilitado da 404) y `lib/features.ts`.
- **Suscripción**: `SubscriptionPlan` y `Company.subscription_status / trial_ends_at / tax_id_verified / can_operate`.
  Precio y días de prueba se editan en el panel. Prueba vencida o suspendida: entra pero **no puede vender**.
- **Alta de botica**: `apps/tenancy/signup.py` (`provision_store` crea sucursal PRINCIPAL, almacén TIENDA, terminal POS-01,
  caja CAJA-01, usuario dueño y membresía OWNER). Lo usan el registro web y el formulario "Agregar" del panel de Boticas.
- **Catálogo maestro** (`apps/digemid/`), compartido por todas las boticas:
  - `MasterProduct` con `product_type` (MEDICINE/SUPPLY), `suggested_price` y `source`.
  - Lista base `apps/digemid/data/catalogo_base.csv`: 434 genéricos de la RM 220-2024-MINSA (`RM220-###`) y 131 marcas e
    insumos (`BASE-###`), con precios **referenciales estimados**. Se carga sola al arrancar el `api`
    (`load_base_catalog --if-empty`).
  - Excel oficial de DIGEMID: `import_digemid_catalog <archivo> [--dry-run]`. Pendiente de recibir (pedido a
    catalogacion@minsa.gob.pe). Convive con la lista base y no pisa precios sugeridos.
  - En la app: Productos → "Agregar desde el catálogo" (uno, varios marcados, o "Cargar toda la lista").
    Endpoints `digemid/products/` (`add`, `bulk-add`, `base-summary`, `by-barcode`).
  - Alertas sanitarias: `sync_digemid_alerts` lee los PDF de DIGEMID y marca lotes en stock. Servicio `digemid-sync`
    con `--profile jobs`.
- **Inventario**: stock por lote y vencimiento. Entra por **Ingreso de mercadería** (`/compra`), y la carga inicial por
  **Stock y vencimientos → Importar stock inicial** (CSV). Ajustes solo sobre lotes existentes.

## 4. Convenciones de código

- Python: líneas ≤ 120, `ruff check` y `ruff format --check` (los corre la CI). Migraciones con nombre descriptivo;
  verificar con `makemigrations --check --dry-run`.
- Dinero: el backend guarda costos con 4 decimales (el costo unitario sale de dividir). **En pantalla y en formularios
  siempre 2 decimales**; factores y cantidades de empaque, enteros. Usar `toMoneyInput` / `toIntegerInput` /
  `formatQuantity` de `frontend/features/shared/utils/formatters.ts`, sin formatos sueltos.
- Selects largos: `SearchSelect` (`frontend/features/shared/ui/search-select/`, basado en react-select). Busca por varias
  palabras sin tildes y acepta código de barras. Dentro de `Modal`, el menú se dibuja en `document.body` (z-index 4100).
- Estilos: reutilizar las clases y variables CSS de `frontend/app/globals.css` (`--primary`, `--panel-border`, `--muted`...).
- Textos de UI cortos y en español de botica ("Ingreso de mercadería", no "Compra"; "Historial del producto", no "Kardex").
- Nueva funcionalidad = prueba en `backend/tests/` (pytest) o `*.test.mjs` en el frontend.

## 5. Comandos

```bash
# Backend (raíz del proyecto)
docker compose up -d --build api            # levanta db, redis, ruc y api (migra y carga la lista base)
docker compose up -d --remove-orphans       # si quedó algún contenedor viejo (por ejemplo "web")
docker compose logs -f api
docker compose exec api python manage.py createsuperuser
docker compose exec api python manage.py bootstrap_demo      # datos demo: owner@botica.demo / Demo12345!
docker compose run --rm tests                                # pytest del backend
docker compose exec api python manage.py makemigrations --check --dry-run

# Frontend
cd frontend && npm install && npm run dev    # http://localhost:3000
npx tsc --noEmit && npm test && npm run build
```

URLs: web `http://localhost:3000` · API `http://localhost:8000/api/v1/` · docs `/api/docs/` · panel `http://localhost:8000/admin/`.

## 6. Estado actual (24-10-2026)

Hecho en la rama `v1-recorte` y ya con commit (`9d62499 V1: catálogo base, carga masiva, buscador...`):

- Fases 1 a 4: recorte a V1, registro de boticas con RUC, prueba gratis y panel Unfold.
- Catálogo DIGEMID y lista base, carga masiva, alertas DIGEMID y alta completa de boticas desde el panel.
- Docker sin frontend, buscador react-select en Ingreso de mercadería, decimales homogéneos
  (`formatters.test.mjs` y `react-select` instalados).

Después del commit (sin commit todavía; revisar `git status`):

- Los campos numéricos se seleccionan completos al hacer clic o tabular (`features/shared/utils/select-on-focus.ts`,
  instalado en `AppProviders`): se escribe encima del `0.00` sin borrar.
- Ingreso de mercadería: el buscador de producto dice "Buscar..." y el **lote es opcional**: la casilla "Lote (opcional)"
  es para el lote del fabricante, copiado de la caja o de la factura (se guarda en mayúsculas; con él las alertas
  DIGEMID encuentran el lote en stock, y otra caja del mismo lote y vencimiento se suma a él). Si queda vacío, al
  confirmar `PurchaseService.receive` le pone `LOTE-<SUCURSAL>-000001` (correlativo por sucursal); se ve en el detalle
  del ingreso y en Stock y vencimientos. Lo que importa para FEFO es el vencimiento.
- Insumos sin "maneja lotes" (pañales, etc.): si al ingresar se anota vencimiento o lote, igual se crea el lote
  para no perder la fecha. El detalle del ingreso muestra "Se genera al confirmar" (borrador) o "Sin lote".
- Al confirmar un ingreso, el costo por empaque y las unidades por empaque pagados quedan en la presentación
  (`ProductVariant.purchase_pack_price` / `purchase_factor`): el siguiente ingreso los trae rellenados.
- Precio de venta en el ingreso: cada fila muestra "Precio de venta" rellenado con el de Productos (una sola fuente).
  Solo si se cambia se guarda en `PurchaseItem.sale_price` (migración `0003_purchaseitem_sale_price`) y se aplica a
  la presentación al confirmar, con auditoría `product_variant.sale_price_changed`. Debajo, un resumen: unidades que
  entran, costo por presentación, ganancia y aviso "Estás vendiendo a pérdida" (`features/purchases/utils/line-pricing.ts`).
- Ingreso de mercadería sin salir de la pantalla: si lo buscado o escaneado no está en los productos
  (`SearchSelect.onSearchTextChange`), la fila ofrece "Asignar a un producto" (solo códigos de 6+ dígitos; `POST
  product-barcodes/`, que ahora rechaza códigos repetidos con 400) y "Crear producto" (abre `MasterCatalogModal` con el
  nombre o el código; si no está, "Crear a mano" abre `ProductCreateModal`). Lo creado queda elegido en la fila.
- `Modal`: con ventanas apiladas, Esc y Tab solo actúan sobre la de arriba.
- Punto de venta: la paginación de resultados usa flechas (como `DataTable`) y solo aparece si hay más de 20.

Revisión de uso en celular y escritorio (03-12-2026, puntos 1 a 14):

- Íconos: la app trae **Font Awesome 5.15** (`public/legacy/css/all.min.css`). Usar nombres de la v5 (`fa-trash-alt`,
  `fa-check-circle`, `fa-exclamation-triangle`...); `features/shared/ui/icons.test.mjs` falla si un ícono no existe.
- Menú del celular: las funciones de `layout-context.tsx` son estables (`useCallback`); si cambian, el efecto del
  `Sidebar` que lo cierra al navegar lo cierra apenas se abre.
- Catálogo → botica (`apps/digemid/services.py`, `sale_presentation`): medicina en "Caja x 100" se vende por "Tableta"
  y se compra por caja de 100 (`purchase_factor`); insumos por el empaque. La migración
  `digemid/0003_fix_catalog_sale_presentation` corrige los ya agregados que seguían igual que el catálogo. La búsqueda
  del catálogo ordena primero los nombres que empiezan con lo escrito.
- Ticket: `features/sales/components/sale-document.tsx` (`SaleDocument`, `useSalePrinter`). Imprime en la misma pestaña
  (portal oculto + `window.print()`), con RUC, razón social y dirección de la sucursal (`branch_address` en
  `SaleSerializer`). Preferencias "Imprimir ticket al vender" y formato en `localStorage` de esa PC. Sin cuadro de
  diálogo: Chrome con `--kiosk-printing` (`docs/v1.md`).
- POS: Enter con un nombre agrega el único resultado o pasa el foco al primero; efectivo vacío = pago exacto, botones
  rápidos; total y "Confirmar venta" fijos abajo (`.pos-cart-footer` con sticky, por eso `.pos-cart` usa `overflow: clip`);
  en el celular, barra `.pos-mobile-bar` mientras el carrito no se ve.
- Tablas (`DataTable`) en el celular (≤ 640 px): cada fila es una tarjeta usando `data-label`; la columna de botones
  debe llamarse "Acciones".
- Ventas e Ingreso de mercadería ocultan crédito, saldo y sucursal en la V1 (`isFeatureEnabled`). Proveedor nuevo
  empieza con RUC (`ResourceField.defaultValue`).

Pendiente o ideas acordadas:

1. Probar todo con `docs/v1-pruebas.md`, correr los tests y hacer **commit** de los cambios nuevos cuando el dueño lo pida.
2. Fuera de la app (puntos 15 a 17 de la revisión, siguen pendientes): activar el deploy automático
   (`setup-github-deploy.sh` con gcloud en el PATH), respaldos de Supabase y Sentry, dominio propio y SUNAT (V2).
3. Cuando llegue el **Excel de DIGEMID**: ajustar los alias de columnas en `apps/digemid/catalog_import.py` si hace falta e importarlo.
4. Ofrecido y sin respuesta:
   - pantalla "Inventario inicial" en tabla (además del CSV que ya existe);
   - usar `SearchSelect` en proveedor y otros selects largos;
   - etiquetas del panel en español;
   - slug para la botica;
   - quitar el frontend también de `compose.prod.yml`.
5. V2 (fuera de la V1): boletas y facturas electrónicas SUNAT, clientes, crédito, cuentas por cobrar y pagar, gastos,
   reportes, correos.

## 7. Guía de soporte (diagnóstico rápido)

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `error during connect ... dockerDesktopLinuxEngine` | Docker Desktop cerrado | Abrir Docker Desktop y esperar "Engine running" |
| `del: command not found` / `up-d` no existe | Comandos de CMD en Git Bash | Usar `rm` y `docker compose up -d` |
| No deja iniciar sesión en la app | Base vacía o usuario sin botica | `createsuperuser` (panel) o `bootstrap_demo`; el dueño debe tener membresía OWNER |
| Botica creada en el panel no puede vender | Le falta caja, almacén o terminal (boticas antiguas) | Crearla con Boticas → Agregar (usa `provision_store`); revisar que la suscripción esté activa o en prueba |
| "Tu periodo de prueba terminó o tu cuenta está suspendida" | `can_operate` es falso | Panel → Boticas → acción Activar plan o Extender prueba |
| El catálogo sale vacío al buscar | Lista base no cargada o menos de 3 letras | `docker compose exec api python manage.py load_base_catalog` |
| El producto no aparece en el POS | Sin stock | Hacer Ingreso de mercadería con lote y vencimiento y confirmarlo |
| Precios con 4 decimales en algún formulario | Valor del backend sin formatear | Pasarlo por `toMoneyInput` |
| `git apply` dice que no encuentra el patch | El archivo no está en la carpeta | Copiar el `.patch` a la raíz del proyecto antes de aplicarlo |
| Cambios del backend no se ven | Imagen vieja | `docker compose up -d --build api` |
| Error 404 en una pantalla o API | Es de una versión posterior (`APP_VERSION`) | Es lo esperado en la V1 |
| Al vender se abre el cuadro de impresión | Chrome normal siempre pregunta | Abrir Chrome con `--kiosk-printing` y la ticketera como predeterminada (`docs/v1.md`) |
| Un ícono sale como cuadro vacío | Nombre de Font Awesome 6 | Usar el nombre de la v5; `npm test` lo detecta |

Ante un error: pedir la salida de `docker compose logs api` o la consola del navegador y el paso exacto de `docs/v1-pruebas.md`.

## 8. Mapa rápido de archivos

- Backend:
  - `config/settings/base.py` (apps, Unfold, menú del panel), `config/urls.py`;
  - apps `core`, `accounts`, `tenancy`, `catalog`, `inventory`, `purchases`, `sales`, `cash`, `digemid`, `reports`, `audit`.
- Frontend:
  - rutas en `app/`;
  - lógica por módulo en `features/<modulo>/components/`;
  - API en `features/shared/api/` (`endpoints.ts`, `client.ts`);
  - UI común en `features/shared/ui/` (`modal`, `data-table`, `toast`, `confirm`, `search-select`).
- Docs: `docs/v1.md` (módulos y APIs), `docs/v1-pruebas.md` (checklist), `README.md` (cómo levantar),
  `docs/despliegue.md` (VPS con `compose.prod.yml`) y `docs/despliegue-cloud-run.md` (demo en Cloud Run + Supabase:
  `deploy/cloudrun/deploy.sh` migra, carga la lista base y publica, a mano o solo con cada push a `main` desde
  `.github/workflows/deploy.yml` (se activa con `deploy/cloudrun/setup-github-deploy.sh`); la web reenvía `/api` con
  `app/api/[...path]/route.ts`, que también manda la IP real del visitante para el límite de registros).
