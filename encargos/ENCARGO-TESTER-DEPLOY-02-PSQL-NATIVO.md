# Encargo — TESTER — DEPLOY-02: el arnés de pruebas también con `psql` nativo

**De:** LEAD · **Fecha:** 2026-12-09 · **Rama:** `feature/hu-02-v5` (en un commit aparte, ver punto 6).
Autorizado por el humano el 2026-12-09.

1. **Problema.** En `main` (`fb49185` y posteriores), en esta máquina, `npm run test:integration` da
   **401 en verde y 28 en rojo**. Los 28 son todos de `tests/integration/deploy02/`
   (`permisosAws`, `scriptAws` y `verificarPermisos`) y fallan con:

   ```
   NO EJECUTADA: no se pudo usar psql del contenedor "comparador-pg-test" (Error: spawnSync docker ENOENT)
   ```

   `tests/helpers/baseDeploy02.js` ejecuta `psql` solo con `docker exec` dentro del contenedor
   `comparador-pg-test`. Esta máquina **no tiene Docker**: usa PostgreSQL 16 nativo
   (`C:/Program Files/PostgreSQL/16/bin/psql.exe`). No es un error del código del DEV. Pero mientras
   esas pruebas no puedan correr aquí, la integración completa no da código 0, y eso bloquea el
   veredicto de HU-02 v5.

2. **Objetivo.** Que las pruebas de DEPLOY-02 corran **igual** con los dos arneses:
   - **Docker (como hoy):** el comportamiento actual no cambia. Es el que usa la otra máquina.
   - **`psql` nativo:** conecta por TCP a `DB_HOST` y `DB_PORT` (de `.env` o del entorno).

   Cómo se elige cada uno lo decides tú. Por ejemplo, una variable `DEPLOY02_PSQL` con la ruta del
   ejecutable: si está definida se usa `psql` nativo, y si no, el contenedor. Documéntalo en tu informe.

3. **Lo que no cambia.** Los casos y las aserciones de DEPLOY-02 (`contratos/CONTRATO-DEPLOY-02.md`
   v2.1) quedan iguales. Solo cambia **cómo se llega a `psql`**. Si para que un caso pase en modo
   nativo tuvieras que cambiar lo que comprueba, **no lo cambies**: avísame.

4. **Contraseñas (regla estricta).**
   - La de `postgres` llega **solo por el entorno**: `PGPASSWORD` o una variable tuya documentada.
     Nunca va en archivos, ni en `.env.example`, ni en el informe.
   - Por TCP, los roles que crea el arnés (`deploy02_maestro`, `deploy02_sin_permisos`) necesitan
     contraseña. Si les asignas una, que sea aleatoria por corrida, como ya se hace con
     `CLAVE_MIGRACIONES`.
   - La limpieza tiene que seguir dejando el cluster como estaba.

5. **Base de datos.** Siguen las bases temporales `comparador_deploy02_*`. **Nunca toques
   `comparador_dev`.** La corrida de integración se coordina con el DEV para no pisarse (igual que en
   HU-02 v5).

6. **Commits.**
   - Solo tus rutas (`tests/**`, `informes/TESTER-*.md`), con el prefijo `[TESTER]`.
   - Hazlo en **un commit propio**, separado del trabajo de HU-02 v5. Por ejemplo:
     `[TESTER] fix: arnés de DEPLOY-02 con psql nativo además de Docker`.
   - No hagas push ni merge.

7. **Prioridad.** Termina primero lo que tengas a medias de HU-02 v5, si te falta poco. Este encargo
   tiene que estar listo **antes de tu ENTREGA de HU-02 v5**, porque el veredicto corre la
   integración completa.

8. **Informe.** Agrega una sección "Arnés de DEPLOY-02 con psql nativo" a
   `informes/TESTER-HU-02-V5.md` con:
   - cómo se elige el arnés y qué variables usa;
   - el resultado de `tests/integration/deploy02/` en modo nativo, con la versión de Node;
   - lo que no pudiste comprobar en modo Docker desde esta máquina, marcado `NO VERIFICADO`.
