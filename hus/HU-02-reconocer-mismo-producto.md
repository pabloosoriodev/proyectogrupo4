# HU-02 — Reconocer el mismo producto por nombre similar

**Actor:** Consumidor · **Depende de:** HU-01 · **Origen:** `../PRD.md` v1.2 (CAMBIO-01)

**Como** consumidor
**quiero** que un mismo producto vendido en distintas tiendas aparezca agrupado aunque cada tienda lo nombre distinto
**para** poder comparar sus precios.

## Criterios de aceptación
1. **Normalización:** los nombres se comparan ignorando mayúsculas, tildes y signos, y con unidades
   equivalentes ("1,5 L" = "1.5L" = "1500 ml").
2. **Agrupa nombres similares:** Dados "Coca Cola 1.5L" (comercio A) y "Gaseosa Coca-Cola 1,5 L"
   (comercio B), cuando se procesan, entonces quedan agrupados como el mismo producto.
3. **No agrupa tamaños distintos:** Dados "Coca Cola 1.5L" y "Coca Cola 500 ml", entonces quedan
   como productos distintos.
4. **No agrupa marcas distintas:** Dados "Arroz Costeño 1 kg" y "Arroz Paisana 1 kg", entonces
   quedan como productos distintos.
5. **Umbral configurable:** el nivel mínimo de similitud para agrupar se define por configuración
   y puede ajustarse sin cambiar código.
6. **Un precio por comercio:** Dado que un comercio tiene dos publicaciones agrupadas como el mismo
   producto, entonces en la comparación se usa la de menor precio para comparar (oferta si existe,
   si no regular; PRD RN-7).
7. **Producto nuevo:** Dado un producto que no supera el umbral con ningún grupo existente,
   entonces se crea un grupo nuevo.
8. **No agrupa variantes distintas:** Dados "Coca Cola 1.5L" y "Coca Cola Zero 1.5L", o "Leche Gloria
   Entera 1L" y "Leche Gloria Descremada 1L", entonces quedan como productos distintos, aunque
   sus nombres sean muy parecidos. Y dados "Coca Cola Zero 1.5L" y "Gaseosa Coca-Cola Zero
   1,5 L", entonces quedan agrupados.

> Criterio 8 agregado el 2026-12-08 (enmienda del ADR-0005, decisión del humano). Sin cambio en los
> criterios 1 a 7: el criterio 2 se cumple con las reglas de resto vacío del ADR-0005.
