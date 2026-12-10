# Comparador de precios entre comercios/supermercados

Web pública, sin registro, donde cualquier persona busca un producto por nombre, marca o modelo y ve
en qué comercio está más barato, con la fecha en que se obtuvo cada precio (en soles, Perú).

**Problema que resuelve:** la información de precios de un mismo producto entre tiendas está dispersa,
desactualizada o requiere consulta manual. Aquí se centraliza y se compara en una sola búsqueda.

Proyecto del Diplomado de IA (DMC) — Grupo 4.

## Integrantes

- Aguilar Espinoza, Guillermo
- Osorio Sarmiento, Pablo
- Sulca Talavera, William

## Qué hace hoy

| HU | Historia | Estado |
|---|---|---|
| HU-01 | Actualizar precios cada día mediante scraping (Wong, Plaza Vea, Metro) | Hecho |
| HU-02 | Reconocer el mismo producto por nombre similar | Hecho |
| HU-03 | Buscar productos | Hecho |
| HU-04 | Comparar precios de un producto entre comercios | Hecho |

Fuera del alcance por ahora: filtro por km, promociones, registro de usuarios, quejas, historial de
precios, app móvil (ver `PRD.md` y `hus/README.md`).

## Arquitectura

Serverless en AWS, en JavaScript (Node.js 22), con la restricción de priorizar el free tier.

- **Scraping diario:** EventBridge Scheduler (06:00 Lima) → Lambda orquestadora → cola SQS → Lambda
  scraper, con reintentos y cola de errores (DLQ).
- **Agrupación:** los nombres se normalizan y se agrupan por claves duras + similitud (`pg_trgm`).
- **Datos:** PostgreSQL en Amazon RDS.
- **API:** REST sobre API Gateway + Lambda, contrato en `openapi.yaml`.
- **Web:** SPA en React + Vite.
- **Infraestructura como código:** AWS SAM (`infra/template.yaml`). Configuración y secretos en
  Parameter Store; nada hardcodeado.

Detalle: `TECH-DESIGN.md`, `adrs/` (0001–0012) y `docs/diagramas/`.

## Estructura del repositorio

```
api/        Lambdas de la API (health, productos, precios, categorías)
scraper/    Orquestador y scraper por comercio
shared/     Código común (normalización, configuración, logging)
web/        SPA React + Vite
db/         Migraciones (node-pg-migrate) y scripts de base de datos
infra/      Plantilla SAM, scripts de build y despliegue
tests/      Unitarias, integración y E2E (Playwright)
hus/        Historias de usuario
contratos/  Contratos observables por unidad de trabajo
informes/   Entregas de TESTER/DEV y veredictos del LEAD
docs/       Diagramas y pedidos de cambio
```

## Cómo correrlo en local

Requisitos: Node 22, npm 10 y PostgreSQL 16 local.

```bash
npm install
cp .env.example .env        # completa las credenciales (nunca se suben al repo)
npm run db:migrate          # crea el esquema
npm run scrape:local        # carga precios reales de los tres comercios
npm run dev                 # API local + web (Vite)
```

Para apuntar la web a la API desplegada en `dev` en vez de la local:

```bash
VITE_API_URL=https://ulszexn7hl.execute-api.us-east-2.amazonaws.com npm run dev:web
```

## Pruebas y calidad

```bash
npm run test               # unitarias
npm run test:integration   # integración (requiere base local)
npm run test:e2e           # E2E con Playwright: buscar → comparar
npm run lint               # ESLint + Prettier
```

## Despliegue

Solo existe el entorno **dev** (stack `comparador-dev`, región `us-east-2`). El despliegue es manual
desde la máquina del responsable (`npm run deploy:dev`) y exige revisar el changeset. **No hay
despliegue a producción**: sus gates siguen abiertos (ver `DEPLOY-PLAN.md`).

## Cómo se construyó

El trabajo se hizo con agentes de IA en tres roles con rutas separadas (mapa en `CLAUDE.md`):
**LEAD** escribe el contrato y arbitra, **TESTER** escribe las pruebas, **DEV** escribe el código, sin
verse entre ellos. Cada unidad terminó con un veredicto con evidencia en `informes/`.

## Documentación clave

- `PRD.md` — qué se construye y por qué
- `TECH-DESIGN.md` y `adrs/` — cómo y por qué de cada decisión
- `contratos/` — comportamiento observable acordado por HU
- `informes/` — entregas y veredictos
- `DEPLOY-PLAN.md` — plan, gates y registro del despliegue
- `SECURITY-REPORT.md` — revisión de seguridad
- `docs/DEMO.md` — guion de la demo
