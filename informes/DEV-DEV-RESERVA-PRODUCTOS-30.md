# Informe DEV — Reserva de ProductosFunction de 10 a 30 en [dev]

Fecha: 2026-12-10 · Documento: encargo del LEAD (autorizado por el humano).

## Qué cambia
En `infra/samconfig.toml`, sección `[dev.deploy.parameters]`, línea de `parameter_overrides`:

| Parámetro | Antes | Ahora |
|---|---|---|
| ProductosReservedConcurrency | 10 | **30** |

`Health=10`, `Scraper=3` y `Orquestador=1` no cambian. La sección `[prod]` no se tocó (sigue 10/10/3/1; subirla
requiere validación explícita aparte).

Motivo: con el tope de 10, una ráfaga de más de 10 peticiones simultáneas a ProductosFunction recibió 503
(194 throttles medidos por el LEAD).

## Validaciones
1. `tomllib` parsea el archivo.
2. Las 27 claves de `parameter_overrides` de [dev] existen en `Parameters` de `infra/template.yaml`; ninguna clave pegada.
3. `git diff` (palabra a palabra): solo `ProductosReservedConcurrency=10` → `=30`, un único hunk en la línea 19 ([dev]); ningún cambio en [prod].
4. `sam validate --config-env dev --lint`: template válido. (Se lanzó con `sam.cmd` de `C:\Program Files\Amazon\AWSSAMCLI\bin`; vía `cmd.exe` desde esta sesión se colgó, y se repitió con ese directorio en el PATH de Git Bash, con el mismo `sam`.) No despliega.

## Techo de conexiones a la base (1 conexión por instancia de Lambda)
Concurrencias reservadas en dev: Productos 30 + Health 10 + Scraper 3 + Orquestador 1 = **44**.
`max_connections` = 79, con 3 reservadas para superusuarios → 76 utilizables. Margen: 76 − 44 = **32 libres**
(44 de 76, ≈58 %).

Es un techo teórico (todas las funciones a tope a la vez). Lo respalda `informes/DEV-VERIFICACION-24-CONEXIONES.md`:
30 conexiones simultáneas más la actividad de la API dieron un pico de 33 sin rechazos.
Nota: si Health usa base, cuenta en el techo; si no la usa, el techo real es menor (34 o menos).

## Notas
- No se desplegó nada ni se tocó AWS. El despliegue lo autoriza el humano tras revisar el changeset
  (debería cambiar solo la reserva de ProductosFunction).
- Sin variables de entorno nuevas ni migraciones. No afecta al arnés de pruebas.
