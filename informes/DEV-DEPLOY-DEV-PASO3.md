# Informe DEV — DEPLOY dev, paso 3 (snapshot y migraciones)

Fecha: 2026-12-10 · Entorno: `dev` · Cuenta 467763720710 · `us-east-2` · Perfil `AGENT-DEVELOPER-DMC`
Documento: `DEPLOY-PLAN.md` ("Orden de acciones en dev", paso 3).

## Qué se hizo

1. **Snapshot manual** de `comparador-dev`: `comparador-dev-pre-migrate-20261210-0218`
   (tipo `manual`, estado `available`).
2. **Contraseña de `comparador_migraciones`** (decisión del humano: no se guarda). Se generó una nueva
   (256 bits) y se reaplicó `db/setup-aws.sql` (idempotente). Las contraseñas de `api` y `scraper` se
   reutilizaron leyendo `/comparador/dev/db/api` y `/scraper` sin mostrarlas (los parámetros no
   cambian, siguen en versión 1). La contraseña viajó solo por variables de entorno del proceso.
3. **`npm run db:migrate`** como `comparador_migraciones`, con `DB_SSL=true` y
   `DB_SSL_CA_PATH` apuntando al bundle global de RDS (descargado de `truststore.pki.rds.amazonaws.com`
   a una carpeta temporal, fuera del repo). Salida sin errores, 5 migraciones aplicadas:
   - `1793155625595_base`
   - `1794977884792_comercio-publicacion`
   - `1796700000000_producto-grupo`
   - `1796800000000_categoria-busqueda`
   - `1796900000000_publicacion-grupo-idx`
   Las cuatro últimas corren sin transacción (esperado: `CONCURRENTLY`). Ninguna necesitó bloqueos
   ni falló.
4. **Segunda ejecución de `db/setup-aws.sql`** (con otra contraseña nueva de migraciones, también
   descartada) para que `pgmigrations` quede sin acceso para la API y el scraper.
5. **`npm run db:check -- --permisos`** (como `comparador_migraciones`, SSL con CA verificada):
   "Base de datos disponible" y "Permisos correctos", `tablas: 4`.

## Tablas creadas (esquema `public`, dueño `comparador_migraciones`)

| Tabla | `comparador_api` SELECT | `comparador_scraper` INSERT |
|---|---|---|
| `categoria` | sí | sí |
| `comercio` | sí | sí |
| `producto_grupo` | sí | sí |
| `publicacion` | sí | sí |
| `pgmigrations` (control de node-pg-migrate) | **no** | **no** |

`pgmigrations` registra las 5 migraciones.

## Para tener en cuenta

- **No se guarda la contraseña de `comparador_migraciones`** en ningún sitio. Para una próxima
  migración hay que reaplicar `db/setup-aws.sql` con una contraseña nueva y pasarla solo por entorno
  a `db:migrate`; después, reaplicarlo otra vez (para cerrar `pgmigrations`).
- Con `DB_SSL_CA_PATH` el certificado se verifica (también `sslmode=verify-full` con `psql`).
- No se cargaron comercios ni umbrales, ni se hicieron smoke tests, ni se invocó el orquestador, ni
  se tocó infraestructura.
- Variables de entorno nuevas: ninguna. No cambia código ni el arnés de pruebas.
