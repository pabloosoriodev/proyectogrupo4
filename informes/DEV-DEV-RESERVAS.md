# Informe DEV — Reservas de concurrencia originales en [dev]

## Qué se hizo
En `infra/samconfig.toml`, sección `[dev.deploy.parameters]`, se restauran los valores originales
(iguales a `[prod]` y a la tabla de DEPLOY-PLAN.md), ya que la cuota de Lambda subió a 1000:

| Parámetro | Antes | Ahora |
|---|---|---|
| HealthReservedConcurrency | 0 | 10 |
| ProductosReservedConcurrency | 0 | 10 |
| ScraperReservedConcurrency | 0 | 3 |
| OrquestadorReservedConcurrency | 0 | 1 |

## Validación
1. `tomllib` parsea el archivo.
2. Los 27 pares de `parameter_overrides` de dev existen en `Parameters` de `infra/template.yaml`; sin claves pegadas.
3. `git diff` (palabra a palabra) muestra solo esos 4 valores en la línea de [dev].
4. `sam validate --config-env dev --lint`: template válido.

## Notas
- No se desplegó nada ni se tocó AWS. El despliegue lo autoriza el humano tras revisar el changeset.
- Sin variables de entorno nuevas ni migraciones. No afecta al arnés de pruebas.
