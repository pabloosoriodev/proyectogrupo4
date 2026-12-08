'use strict';

/**
 * Lectura de los permisos de Parameter Store (`ssm:GetParameter`) de una función de
 * `infra/template.yaml`: `Policies` propias (sentencias en línea y `SSMParameterReadPolicy`) y las
 * del rol si la función usa `Role`. Compartido por las pruebas de plantilla de DEPLOY-01 y HU-03.
 */

const { cargarPlantilla, comoTexto } = require('./plantillaSam');

const ACCIONES_SSM_DE_LECTURA = [
  'ssm:GetParameter',
  'ssm:GetParameters',
  'ssm:GetParameter*',
  'ssm:*',
  '*',
];

function comoLista(valor) {
  if (valor === undefined) return [];
  return Array.isArray(valor) ? valor : [valor];
}

/** Sentencias de IAM de una función: `Policies` propias y, si usa `Role`, las del rol. */
function sentenciasDe(recurso, plantilla = cargarPlantilla()) {
  const sentencias = [];
  const agregarDocumento = (documento) => {
    for (const sentencia of comoLista(documento?.Statement)) {
      sentencias.push({
        acciones: comoLista(sentencia.Action),
        recursos: comoLista(sentencia.Resource).map(comoTexto),
      });
    }
  };
  for (const politica of comoLista(recurso.Properties?.Policies)) {
    if (politica?.Statement) agregarDocumento(politica);
    if (politica?.PolicyDocument) agregarDocumento(politica.PolicyDocument);
    const plantillaSsm = politica?.SSMParameterReadPolicy;
    if (plantillaSsm) {
      sentencias.push({
        acciones: ['ssm:GetParameter', 'ssm:GetParameters', 'ssm:GetParametersByPath'],
        recursos: [`/${String(comoTexto(plantillaSsm.ParameterName)).replace(/^\//, '')}`],
      });
    }
  }
  const rol = recurso.Properties?.Role;
  const idRol = rol?.Ref || rol?.['Fn::GetAtt']?.[0];
  const recursoRol = idRol && plantilla.Resources[idRol];
  if (recursoRol?.Type === 'AWS::IAM::Role') {
    for (const politica of comoLista(recursoRol.Properties?.Policies)) {
      agregarDocumento(politica.PolicyDocument);
    }
  }
  return sentencias;
}

/** Ruta del parámetro dentro de un ARN de SSM (`…:parameter/comparador/…` → `/comparador/…`). */
function rutaDeParametro(recurso) {
  const coincidencia = recurso.match(/parameter(\/.*)?$/);
  if (coincidencia) return coincidencia[1] || '/';
  return recurso.startsWith('/') || recurso === '*' ? recurso : `/${recurso}`;
}

function coincideConPatron(patron, texto) {
  const regex = new RegExp(
    `^${patron
      .split('*')
      .map((trozo) => trozo.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`,
  );
  return regex.test(texto);
}

/** Rutas de parámetros (con comodines) sobre las que la función puede leer de Parameter Store. */
function rutasSsmLegibles(recurso, plantilla = cargarPlantilla()) {
  return sentenciasDe(recurso, plantilla)
    .filter(({ acciones }) => acciones.some((accion) => ACCIONES_SSM_DE_LECTURA.includes(accion)))
    .flatMap(({ recursos }) => recursos.map(rutaDeParametro));
}

module.exports = { sentenciasDe, rutaDeParametro, coincideConPatron, rutasSsmLegibles };
