# Encargo — DEV — HU-02

**De:** LEAD · **Fecha:** 2026-12-08 · **Rama:** `feature/hu-02-agrupacion`

1. **Documento de trabajo:** `contratos/CONTRATO-HU-02.md`, **versión v3** (Aprobado). Léelo
   completo. Es la única spec: no leas otros encargos.
2. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas**
   (`scraper/**`, `shared/**`, `db/**`, `infra/**`, `package.json`, `package-lock.json`,
   `.env.example`, la configuración de lint, `informes/DEV-*.md`, …). No abras ni leas `tests/**`
   ni `jest.config.js`.
3. **Tarea:** construir HU-02 según el contrato: normalización, claves duras (marca, tamaño,
   `multiplo`), variantes, términos genéricos, reglas de resto vacío y `similarity()` de `pg_trgm`,
   ejecutados **al guardar** cada comercio dentro de `npm run scrape:local`; lectura del umbral
   `UMBRAL_SIMILITUD` y de los diccionarios `marcas`, `terminosGenericos` y `variantes`; y, en
   `infra/template.yaml`, el parámetro de Parameter Store del umbral con permiso de lectura para el
   scraper (sin desplegar). Respeta los nombres que no se negocian **al pie de la letra** y las
   reglas de `CLAUDE.md`: sin valores fijos, `try/catch`, logs JSON y `async/await`.
4. **Resiliencia:** la agrupación de un comercio va en la misma transacción que sus publicaciones
   (caso R1); un fallo sigue el camino de HU-01 (reintentos y DLQ).
5. **Migración de base de datos (`producto_grupo`, `publicacion.nombre_normalizado`, clave
   foránea, índices, extensión `pg_trgm`):** debe ser no bloqueante (índices `CONCURRENTLY`, clave
   foránea sin bloqueo). **Antes de ejecutar `npm run db:migrate`, pide confirmación explícita al
   humano en tu ventana** (`CLAUDE.md`). `CREATE EXTENSION pg_trgm` puede requerir permisos que
   `comparador_app` no tiene: si falla, avisa al humano, no cambies de usuario por tu cuenta.
6. **Ambigüedad conocida:** si el contrato no dice qué hacer con un nombre de producto (por
   ejemplo, cómo se separa el tamaño de un número suelto en el nombre), no lo decidas: pregunta al
   LEAD.
7. **Webs reales:** no las uses en pruebas automáticas ni verificaciones manuales sin autorización
   del humano (HU-01 las dejó con `429`).
8. **Entorno:** Node 22.23.4 / npm 10. Comprueba `node -v` antes de construir o verificar: la
   terminal puede arrancar con otra versión.
9. **Commits:** solo de tus rutas y con el prefijo `[DEV]`. No hagas push ni merge.
10. **Informe:** `informes/DEV-HU-02.md` con qué se creó, los comandos que ejecutaste y su resultado
    (con la versión de Node) y lo que quedó `NO VERIFICADO`.
11. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas
    llegan como una nueva versión del contrato.
12. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA DEV: <resumen> — informes/DEV-HU-02.md`.
