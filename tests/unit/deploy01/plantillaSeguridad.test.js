'use strict';

/**
 * Contrato DEPLOY-01 (v4), entrega 1, secciones B y C: lectura de `infra/template.yaml` con las
 * etiquetas de CloudFormation, evaluada con los valores de los parámetros como lo haría
 * CloudFormation. No se despliega nada (la plantilla real en AWS queda NO VERIFICADA).
 *
 * Las funciones del contrato se reconocen por lo que hacen (los nombres lógicos los decide el DEV):
 * salud = evento HttpApi en `/v1/health`; scraper = evento SQS; orquestador = destino de la
 * programación diaria.
 */

const fs = require('fs');
const { RUTA_SALUD } = require('../../fixtures/contrato');
const {
  ARCHIVOS,
  VARIABLES_CLAVE_PROHIBIDAS,
  PARAMETRO_PROHIBIDO,
  VARIABLE_CREDENCIALES,
  SECRETO_API,
  SECRETO_SCRAPER,
  ACCION_LEER_PARAMETRO,
  PARAMETRO_ENTORNO,
  parametroComercios,
  PARAMETROS_THROTTLING,
  PARAMETROS_CONCURRENCIA,
} = require('../../fixtures/deploy01/contratoDeploy01');
const {
  leerPlantilla,
  crearEvaluador,
  funciones,
  eventosDe,
  recursoReferido,
  funcionesDelContrato,
  variablesDe,
  recursosConAccion,
  esArnDelParametro,
  motivosDeRechazo,
} = require('../../helpers/plantillaCfn');

let plantilla;
let delContrato;

/** `[nombreLogico, funcion]` de la única función con ese papel (si no es única, la prueba falla). */
function unica(papel) {
  const encontradas = delContrato[papel];
  expect({ papel, funciones: encontradas.map(([nombre]) => nombre) }).toEqual({
    papel,
    funciones: [expect.any(String)],
  });
  return encontradas[0];
}

/** Propiedades de una función evaluadas con esos valores de parámetros. */
function propiedadesCon(papel, valores) {
  const [, funcion] = unica(papel);
  return crearEvaluador(plantilla, valores).evaluar(funcion.Properties || {});
}

function eventoSqsDelScraper(valores) {
  const [, funcion] = unica('scraper');
  const eventos = eventosDe(crearEvaluador(plantilla, valores).evaluar(funcion));
  const sqs = eventos.filter((evento) => evento.Type === 'SQS');
  expect(sqs).toHaveLength(1);
  return sqs[0];
}

beforeAll(() => {
  if (!fs.existsSync(ARCHIVOS.plantilla)) {
    throw new Error(`No existe ${ARCHIVOS.plantilla}`);
  }
  plantilla = leerPlantilla(ARCHIVOS.plantilla);
  delContrato = funcionesDelContrato(plantilla, RUTA_SALUD);
});

describe('[DEPLOY-01 B] secretos fuera de las variables de entorno', () => {
  test('las funciones del contrato se reconocen: una de salud, una de scraper y un orquestador', () => {
    for (const papel of ['salud', 'scraper', 'orquestador']) unica(papel);
  });

  test(`[B1] ninguna función tiene ${VARIABLES_CLAVE_PROHIBIDAS.join(', ')} en Environment (incluido Globals)`, () => {
    const conClave = funciones(plantilla).flatMap(([nombre, funcion]) =>
      Object.keys(variablesDe(plantilla, funcion))
        .filter((variable) => VARIABLES_CLAVE_PROHIBIDAS.includes(variable))
        .map((variable) => `${nombre}.${variable}`),
    );

    expect(conClave).toEqual([]);
  });

  test(`[B1] no existe el parámetro ${PARAMETRO_PROHIBIDO}`, () => {
    expect(Object.keys(plantilla.Parameters || {})).not.toContain(PARAMETRO_PROHIBIDO);
  });

  test.each([
    ['salud', SECRETO_API],
    ['scraper', SECRETO_SCRAPER],
    ['orquestador', SECRETO_SCRAPER],
  ])(
    `[B2] la función de %s recibe en ${VARIABLE_CREDENCIALES} el nombre literal %s (sin !Sub ni Entorno, decisión 14)`,
    (papel, secreto) => {
      const [, funcion] = unica(papel);

      // Sin evaluar: tiene que estar escrito tal cual, no armado con !Sub, !Join ni !Ref.
      expect(variablesDe(plantilla, funcion)[VARIABLE_CREDENCIALES]).toBe(secreto);
    },
  );

  /**
   * Recursos con ssm:GetParameter de una función, con `Entorno` = `entorno` (el de comercios se
   * arma con `!Sub` y `Entorno`, decisión 19).
   */
  function recursosLeidos(nombre, entorno) {
    const { recursos, problemas } = recursosConAccion(
      plantilla,
      nombre,
      ACCION_LEER_PARAMETRO,
      crearEvaluador(plantilla, { [PARAMETRO_ENTORNO]: entorno }),
    );
    expect(problemas).toEqual([]);
    return recursos;
  }

  /** Para cada parámetro esperado, si hay un recurso con su ARN; y los recursos que no son de ninguno. */
  function compararLeidos(recursos, esperados) {
    return {
      presentes: Object.fromEntries(
        esperados.map((parametro) => [
          parametro,
          recursos.some((recurso) => esArnDelParametro(recurso, parametro)),
        ]),
      ),
      sobrantes: recursos.filter(
        (recurso) => !esperados.some((parametro) => esArnDelParametro(recurso, parametro)),
      ),
    };
  }

  test.each(['prod', 'staging'])(
    `[B3, v6] con Entorno=%s cada función tiene ${ACCION_LEER_PARAMETRO} solo sobre los parámetros que lee`,
    (entorno) => {
      const esperadosPorPapel = {
        salud: [SECRETO_API],
        scraper: [SECRETO_SCRAPER],
        orquestador: [SECRETO_SCRAPER, parametroComercios(entorno)],
      };

      for (const [papel, esperados] of Object.entries(esperadosPorPapel)) {
        const [nombre] = unica(papel);

        expect({ papel, ...compararLeidos(recursosLeidos(nombre, entorno), esperados) }).toEqual({
          papel,
          presentes: Object.fromEntries(esperados.map((parametro) => [parametro, true])),
          sobrantes: [],
        });
      }
    },
  );

  test(`[B3, decisión 19] ninguna función salvo el orquestador tiene ${ACCION_LEER_PARAMETRO} sobre el parámetro de comercios`, () => {
    const [orquestador] = unica('orquestador');
    const comercios = parametroComercios('prod');

    const conComercios = funciones(plantilla)
      .map(([nombre]) => nombre)
      .filter((nombre) => nombre !== orquestador)
      .filter((nombre) =>
        recursosLeidos(nombre, 'prod').some(
          (recurso) =>
            esArnDelParametro(recurso, comercios) ||
            // Un comodín que cubre el de comercios también cuenta.
            new RegExp(
              `^${recurso
                // Los pseudoparámetros (${AWS::Region}, …) valen cualquier cosa.
                .replace(/\$\{[^}]+\}/g, '*')
                .split('*')
                .map((parte) => parte.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
                .join('.*')}$`,
            ).test(`arn:aws:ssm:us-east-1:000000000000:parameter${comercios}`),
        ),
      );

    expect(conComercios).toEqual([]);
  });
});

describe('[DEPLOY-01 C] límites de la API y concurrencia', () => {
  function apiDeLaSalud() {
    const [, funcion] = unica('salud');
    const evento = eventosDe(funcion).find(
      (candidato) => candidato.Type === 'HttpApi' && candidato.Properties.Path === RUTA_SALUD,
    );
    const nombreApi = recursoReferido(evento.Properties.ApiId);
    return nombreApi;
  }

  /** DefaultRouteSettings efectivos del HttpApi de la salud (Globals.HttpApi pisado por el recurso). */
  function ajustesDeRuta(valores) {
    const evaluador = crearEvaluador(plantilla, valores);
    const nombreApi = apiDeLaSalud();
    const globales = evaluador.evaluar(
      (plantilla.Globals &&
        plantilla.Globals.HttpApi &&
        plantilla.Globals.HttpApi.DefaultRouteSettings) ||
        {},
    );
    let propios = {};
    if (nombreApi) {
      const recurso = plantilla.Resources[nombreApi];
      expect({ nombreApi, tipo: recurso && recurso.Type }).toEqual({
        nombreApi,
        tipo: 'AWS::Serverless::HttpApi',
      });
      propios = evaluador.evaluar(recurso.Properties || {}).DefaultRouteSettings || {};
    }
    return { ...globales, ...propios };
  }

  test.each(Object.values(PARAMETROS_THROTTLING))(
    '[C1] el parámetro $nombre existe con Default $defecto',
    ({ nombre, defecto }) => {
      expect(plantilla.Parameters).toHaveProperty(nombre);
      expect(Number(plantilla.Parameters[nombre].Default)).toBe(defecto);
    },
  );

  test('[C1] HttpApi.DefaultRouteSettings: ThrottlingRateLimit y ThrottlingBurstLimit salen de esos parámetros', () => {
    const { rate, burst } = PARAMETROS_THROTTLING;

    const conDefecto = ajustesDeRuta({});
    const conOtros = ajustesDeRuta({ [rate.nombre]: 55, [burst.nombre]: 66 });

    expect(Number(conDefecto.ThrottlingRateLimit)).toBe(rate.defecto);
    expect(Number(conDefecto.ThrottlingBurstLimit)).toBe(burst.defecto);
    expect(Number(conOtros.ThrottlingRateLimit)).toBe(55);
    expect(Number(conOtros.ThrottlingBurstLimit)).toBe(66);
  });

  test.each(Object.entries(PARAMETROS_CONCURRENCIA))(
    '[C2] %s: el parámetro existe con su Default y se aplica a ReservedConcurrentExecutions',
    (papel, { nombre, defecto }) => {
      expect(plantilla.Parameters).toHaveProperty(nombre);
      expect(Number(plantilla.Parameters[nombre].Default)).toBe(defecto);

      expect(Number(propiedadesCon(papel, {}).ReservedConcurrentExecutions)).toBe(defecto);
      expect(Number(propiedadesCon(papel, { [nombre]: 7 }).ReservedConcurrentExecutions)).toBe(7);
    },
  );

  test.each(Object.entries(PARAMETROS_CONCURRENCIA))(
    '[C3] %s: con el parámetro en 0 la función no tiene ReservedConcurrentExecutions (AWS::NoValue)',
    (papel, { nombre }) => {
      expect(propiedadesCon(papel, { [nombre]: 0 })).not.toHaveProperty(
        'ReservedConcurrentExecutions',
      );
    },
  );

  test.each([2, 3, 5])(
    `[C5] con ${PARAMETROS_CONCURRENCIA.scraper.nombre} = %i, el evento SQS del scraper tiene ScalingConfig.MaximumConcurrency igual`,
    (valor) => {
      const evento = eventoSqsDelScraper({ [PARAMETROS_CONCURRENCIA.scraper.nombre]: valor });

      expect(
        Number(
          evento.Properties.ScalingConfig && evento.Properties.ScalingConfig.MaximumConcurrency,
        ),
      ).toBe(valor);
    },
  );

  test(`[C5] con el valor por defecto de ${PARAMETROS_CONCURRENCIA.scraper.nombre}, MaximumConcurrency = ${PARAMETROS_CONCURRENCIA.scraper.defecto}`, () => {
    const evento = eventoSqsDelScraper({});

    expect(
      Number(evento.Properties.ScalingConfig && evento.Properties.ScalingConfig.MaximumConcurrency),
    ).toBe(PARAMETROS_CONCURRENCIA.scraper.defecto);
  });

  test(`[C5] con ${PARAMETROS_CONCURRENCIA.scraper.nombre} = 0 se omiten MaximumConcurrency y ReservedConcurrentExecutions`, () => {
    const nombre = PARAMETROS_CONCURRENCIA.scraper.nombre;

    const evento = eventoSqsDelScraper({ [nombre]: 0 });

    expect((evento.Properties.ScalingConfig || {}).MaximumConcurrency).toBeUndefined();
    expect(propiedadesCon('scraper', { [nombre]: 0 })).not.toHaveProperty(
      'ReservedConcurrentExecutions',
    );
  });

  test(`[C6] ${PARAMETROS_CONCURRENCIA.scraper.nombre} = 1 lo rechaza la definición del parámetro`, () => {
    const definicion = plantilla.Parameters[PARAMETROS_CONCURRENCIA.scraper.nombre];

    expect(motivosDeRechazo(definicion, '1')).not.toEqual([]);
  });

  test.each(['-1', '2.5'])(
    `[C6] ${PARAMETROS_CONCURRENCIA.scraper.nombre} = %s tampoco se admite (solo 0 o un entero ≥ 2)`,
    (valor) => {
      const definicion = plantilla.Parameters[PARAMETROS_CONCURRENCIA.scraper.nombre];

      expect(motivosDeRechazo(definicion, valor)).not.toEqual([]);
    },
  );

  // Solo valores que cualquier forma válida admite: con AllowedValues la lista de enteros ≥ 2 es
  // finita, así que no se exige un valor alto concreto.
  test.each(['0', '2', '3'])(
    `[C6] ${PARAMETROS_CONCURRENCIA.scraper.nombre} = %s se admite`,
    (valor) => {
      const definicion = plantilla.Parameters[PARAMETROS_CONCURRENCIA.scraper.nombre];

      expect(motivosDeRechazo(definicion, valor)).toEqual([]);
    },
  );
});
