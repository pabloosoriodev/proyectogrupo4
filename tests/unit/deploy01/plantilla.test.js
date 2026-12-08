'use strict';

/**
 * Contrato DEPLOY-01 v3, secciones B (secretos fuera de las variables de entorno) y C (límites de
 * la API y concurrencia), sobre `infra/template.yaml` leída con las etiquetas de CloudFormation.
 * No llama a AWS. B4 (`.env.example`) y C4 (handler de la salud) van por revisión: ver
 * `informes/TESTER-DEPLOY-01-E1.md`.
 */

const {
  VARIABLE_CREDENCIALES_AWS,
  VARIABLES_CON_CONTRASENA,
  PARAMETRO_PROHIBIDO,
  PARAMETRO_CREDENCIALES_API,
  PARAMETRO_CREDENCIALES_SCRAPER,
  THROTTLING,
  CONCURRENCIA,
} = require('../../fixtures/deploy01/contratoDeploy01');
const {
  NO_VALUE,
  cargarPlantilla,
  funciones,
  entornoDe,
  funcionConConcurrenciaDe,
  comoTexto,
  evaluar,
} = require('../../helpers/plantillaSam');

const plantilla = cargarPlantilla();

/** Las tres funciones del contrato, identificadas por su parámetro de concurrencia reservada. */
function funcionesDelContrato() {
  return {
    salud: funcionConConcurrenciaDe(CONCURRENCIA.salud.parametro, plantilla),
    scraper: funcionConConcurrenciaDe(CONCURRENCIA.scraper.parametro, plantilla),
    orquestador: funcionConConcurrenciaDe(CONCURRENCIA.orquestador.parametro, plantilla),
  };
}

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
function sentenciasDe(recurso) {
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
function rutasSsmLegibles(recurso) {
  return sentenciasDe(recurso)
    .filter(({ acciones }) => acciones.some((accion) => ACCIONES_SSM_DE_LECTURA.includes(accion)))
    .flatMap(({ recursos }) => recursos.map(rutaDeParametro));
}

describe('[DEPLOY-01 B] secretos fuera de las variables de entorno', () => {
  const todas = funciones(plantilla);

  test('hay funciones en la plantilla (las pruebas de B y C tienen algo que revisar)', () => {
    expect(todas.length).toBeGreaterThanOrEqual(3);
  });

  test('[B1] ninguna función tiene DB_PASSWORD, DB_API_PASSWORD ni DB_SCRAPER_PASSWORD en Environment', () => {
    for (const [id, recurso] of todas) {
      const variables = Object.keys(entornoDe(recurso, plantilla));
      for (const prohibida of VARIABLES_CON_CONTRASENA) {
        expect({
          funcion: id,
          variable: prohibida,
          presente: variables.includes(prohibida),
        }).toEqual({ funcion: id, variable: prohibida, presente: false });
      }
    }
  });

  test('[B1] no existe el parámetro DbPassword ni se hace referencia a él', () => {
    expect(Object.keys(plantilla.Parameters || {})).not.toContain(PARAMETRO_PROHIBIDO);
    expect(JSON.stringify(plantilla)).not.toContain(PARAMETRO_PROHIBIDO);
  });

  test('[B2] cada función recibe solo el nombre de su parámetro en DB_CREDENTIALS_PARAMETER: salud → db/api; scraper y orquestador → db/scraper', () => {
    const { salud, scraper, orquestador } = funcionesDelContrato();

    for (const [nombre, funcion] of Object.entries({ salud, scraper, orquestador })) {
      expect({ nombre, existe: Boolean(funcion) }).toEqual({ nombre, existe: true });
    }
    const valorDe = ([, recurso]) =>
      comoTexto(entornoDe(recurso, plantilla)[VARIABLE_CREDENCIALES_AWS]);
    expect(valorDe(salud)).toBe(PARAMETRO_CREDENCIALES_API);
    expect(valorDe(scraper)).toBe(PARAMETRO_CREDENCIALES_SCRAPER);
    expect(valorDe(orquestador)).toBe(PARAMETRO_CREDENCIALES_SCRAPER);
  });

  test('[B2] ninguna otra función recibe un parámetro de credenciales distinto de los dos del contrato', () => {
    for (const [id, recurso] of todas) {
      const valor = entornoDe(recurso, plantilla)[VARIABLE_CREDENCIALES_AWS];
      if (valor === undefined) continue;
      expect({ funcion: id, valor: comoTexto(valor) }).toEqual({
        funcion: id,
        valor: expect.stringMatching(/^\/comparador\/\$\{Entorno\}\/db\/(api|scraper)$/),
      });
    }
  });

  describe('[B3] permiso mínimo: ssm:GetParameter sobre su propio parámetro y no sobre el de otro', () => {
    test.each([
      ['salud', PARAMETRO_CREDENCIALES_API, PARAMETRO_CREDENCIALES_SCRAPER],
      ['scraper', PARAMETRO_CREDENCIALES_SCRAPER, PARAMETRO_CREDENCIALES_API],
      ['orquestador', PARAMETRO_CREDENCIALES_SCRAPER, PARAMETRO_CREDENCIALES_API],
    ])('%s puede leer %s y no puede leer %s (ni con comodines)', (nombre, propio, ajeno) => {
      const funcion = funcionesDelContrato()[nombre];
      expect(funcion).toBeDefined();

      const legibles = rutasSsmLegibles(funcion[1]);

      expect(legibles).toContain(propio);
      expect(legibles.filter((patron) => coincideConPatron(patron, ajeno))).toEqual([]);
    });
  });
});

describe('[DEPLOY-01 B3, v3.1] cada función lee la configuración que necesita', () => {
  test.each([
    ['orquestador', '/comparador/${Entorno}/comercios'],
    ['scraper', '/comparador/${Entorno}/UMBRAL_SIMILITUD'],
  ])('%s puede leer %s', (nombre, parametro) => {
    const funcion = funcionesDelContrato()[nombre];
    expect(funcion).toBeDefined();

    expect(rutasSsmLegibles(funcion[1])).toContain(parametro);
  });
});

describe('[DEPLOY-01 C] límites de la API y concurrencia', () => {
  test('[C1] la HttpApi usa ThrottlingRateLimit y ThrottlingBurstLimit desde los parámetros (por defecto 20 y 40)', () => {
    const configuraciones = [
      ...Object.values(plantilla.Resources || {})
        .filter((recurso) =>
          ['AWS::Serverless::HttpApi', 'AWS::ApiGatewayV2::Stage'].includes(recurso.Type),
        )
        .map((recurso) => recurso.Properties?.DefaultRouteSettings),
      plantilla.Globals?.HttpApi?.DefaultRouteSettings,
    ].filter(Boolean);
    expect(configuraciones.length).toBeGreaterThan(0);

    for (const { parametro, porDefecto, propiedad } of Object.values(THROTTLING)) {
      expect(configuraciones.some((valores) => valores[propiedad]?.Ref === parametro)).toBe(true);
      expect(Number(plantilla.Parameters?.[parametro]?.Default)).toBe(porDefecto);
    }
  });

  describe('[C2] concurrencia reservada desde parámetros', () => {
    test.each(Object.entries(CONCURRENCIA))(
      '%s: el parámetro %s (por defecto %i) se aplica a ReservedConcurrentExecutions de una función',
      (_nombre, { parametro, porDefecto }) => {
        expect(Number(plantilla.Parameters?.[parametro]?.Default)).toBe(porDefecto);
        expect(funcionConConcurrenciaDe(parametro, plantilla)).toBeDefined();
      },
    );

    test('son tres funciones distintas, una por parámetro', () => {
      const ids = Object.values(CONCURRENCIA).map(
        ({ parametro }) => funcionConConcurrenciaDe(parametro, plantilla)?.[0],
      );

      expect(new Set(ids).size).toBe(3);
    });
  });

  describe('[C3] cero = sin reserva (condición con AWS::NoValue)', () => {
    test.each(Object.entries(CONCURRENCIA))(
      '%s: con %s = 0 la función no tiene ReservedConcurrentExecutions; con otro valor sí lo tiene',
      (_nombre, { parametro }) => {
        const funcion = funcionConConcurrenciaDe(parametro, plantilla);
        expect(funcion).toBeDefined();
        const propiedad = funcion[1].Properties.ReservedConcurrentExecutions;

        expect(evaluar(propiedad, { plantilla, parametros: { [parametro]: 0 } })).toBe(NO_VALUE);
        expect(evaluar(propiedad, { plantilla, parametros: { [parametro]: 7 } })).toBe(7);
      },
    );
  });
});
