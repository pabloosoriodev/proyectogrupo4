'use strict';

/**
 * Valida cuerpos de respuesta contra el esquema que `openapi.yaml` declara para una ruta y un
 * status (G5 de HU-03). Resuelve los `$ref` a `#/components/schemas/...` del propio documento.
 */

const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const { RAIZ_REPO } = require('../fixtures/contrato');

let documento;
function openapi() {
  if (!documento) {
    documento = YAML.parse(fs.readFileSync(path.join(RAIZ_REPO, 'openapi.yaml'), 'utf8'));
  }
  return documento;
}

/** Esquema de la respuesta `status` de `GET <ruta>` en `openapi.yaml`. */
function esquemaDeRespuesta(ruta, status) {
  const respuesta = openapi().paths?.[ruta]?.get?.responses?.[String(status)];
  if (!respuesta) throw new Error(`openapi.yaml no declara la respuesta ${status} de GET ${ruta}`);
  return respuesta.content['application/json'].schema;
}

/** Errores de Ajv al validar `cuerpo` contra la respuesta `status` de `GET <ruta>` (vacío = válido). */
function erroresContraOpenapi(ruta, status, cuerpo) {
  const Ajv2020 = require('ajv/dist/2020').default;
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  const validar = ajv.compile({
    $id: `https://openapi.local/${encodeURIComponent(ruta)}/${status}`,
    components: openapi().components,
    allOf: [esquemaDeRespuesta(ruta, status)],
  });
  return validar(cuerpo) ? [] : validar.errors;
}

module.exports = { openapi, esquemaDeRespuesta, erroresContraOpenapi };
