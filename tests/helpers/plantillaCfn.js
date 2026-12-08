'use strict';

/**
 * Lectura de `infra/template.yaml` como la ve CloudFormation (interfaz observable 1 de
 * DEPLOY-01). No importa nada del DEV: lee el YAML con las etiquetas cortas (`!Ref`, `!If`, …)
 * pasadas a su forma larga (`Ref`, `Fn::If`, …) y lo evalúa con los valores de los parámetros que
 * pida la prueba, igual que CloudFormation al crear el stack.
 */

const fs = require('fs');

const NO_VALUE = Symbol('AWS::NoValue');

// Funciones intrínsecas y de condición de CloudFormation, con la forma larga de cada etiqueta.
const INTRINSECAS = [
  'Base64',
  'Cidr',
  'FindInMap',
  'GetAtt',
  'GetAZs',
  'ImportValue',
  'Join',
  'Select',
  'Split',
  'Sub',
  'Transform',
  'And',
  'Equals',
  'If',
  'Not',
  'Or',
  'ToJsonString',
  'Length',
];

function etiquetasCfn() {
  const etiquetas = [
    { tag: '!Ref', resolve: (texto) => ({ Ref: texto }) },
    { tag: '!Condition', resolve: (texto) => ({ Condition: texto }) },
  ];
  for (const nombre of INTRINSECAS) {
    const clave = `Fn::${nombre}`;
    etiquetas.push(
      {
        tag: `!${nombre}`,
        resolve: (texto) =>
          // `!GetAtt Recurso.Atributo` equivale a `Fn::GetAtt: [Recurso, Atributo]`.
          nombre === 'GetAtt'
            ? { [clave]: [texto.slice(0, texto.indexOf('.')), texto.slice(texto.indexOf('.') + 1)] }
            : { [clave]: texto },
      },
      { tag: `!${nombre}`, collection: 'seq', resolve: (nodo) => ({ [clave]: nodo.toJSON() }) },
      { tag: `!${nombre}`, collection: 'map', resolve: (nodo) => ({ [clave]: nodo.toJSON() }) },
    );
  }
  return etiquetas;
}

/** La plantilla como objeto, con las etiquetas en forma larga. */
function leerPlantilla(ruta) {
  const YAML = require('yaml');
  return YAML.parse(fs.readFileSync(ruta, 'utf8'), {
    customTags: etiquetasCfn(),
    // CloudFormation acepta plantillas largas: sin límite de alias.
    maxAliasCount: -1,
  });
}

function esObjeto(valor) {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}

/** Valores de los parámetros: el `Default` de cada uno, pisado por `valores`. */
function valoresDeParametros(plantilla, valores = {}) {
  const resultado = {};
  for (const [nombre, definicion] of Object.entries(plantilla.Parameters || {})) {
    if (definicion && definicion.Default !== undefined)
      resultado[nombre] = String(definicion.Default);
  }
  for (const [nombre, valor] of Object.entries(valores)) resultado[nombre] = String(valor);
  return resultado;
}

/**
 * Evalúa `Ref` a parámetros, `Fn::If`, las condiciones y `AWS::NoValue` como CloudFormation. Lo
 * que no depende de parámetros (`Ref` a recursos, `Fn::GetAtt`, `Fn::Sub`, …) queda tal cual.
 * Una propiedad que evalúa a `AWS::NoValue` desaparece.
 */
function crearEvaluador(plantilla, valores = {}) {
  const parametros = valoresDeParametros(plantilla, valores);
  const condiciones = plantilla.Conditions || {};
  const cacheCondiciones = new Map();

  function condicion(nombre) {
    if (!cacheCondiciones.has(nombre)) {
      if (!(nombre in condiciones)) throw new Error(`La condición ${nombre} no existe`);
      cacheCondiciones.set(nombre, Boolean(evaluar(condiciones[nombre])));
    }
    return cacheCondiciones.get(nombre);
  }

  function evaluar(valor) {
    if (Array.isArray(valor)) {
      return valor.map(evaluar).filter((elemento) => elemento !== NO_VALUE);
    }
    if (!esObjeto(valor)) return valor;
    const claves = Object.keys(valor);
    if (claves.length === 1) {
      const [clave] = claves;
      const argumento = valor[clave];
      if (clave === 'Ref') {
        if (argumento === 'AWS::NoValue') return NO_VALUE;
        if (argumento in parametros) return parametros[argumento];
        return valor;
      }
      if (clave === 'Condition' && typeof argumento === 'string') return condicion(argumento);
      if (clave === 'Fn::If') {
        const [nombre, siVerdadero, siFalso] = argumento;
        return evaluar(condicion(nombre) ? siVerdadero : siFalso);
      }
      if (clave === 'Fn::Equals') {
        const [a, b] = argumento.map(evaluar);
        return String(a) === String(b);
      }
      if (clave === 'Fn::Not') return !evaluar(argumento[0]);
      if (clave === 'Fn::And') return argumento.every((parte) => evaluar(parte));
      if (clave === 'Fn::Or') return argumento.some((parte) => evaluar(parte));
    }
    const resultado = {};
    for (const [clave, interno] of Object.entries(valor)) {
      const evaluado = evaluar(interno);
      if (evaluado !== NO_VALUE) resultado[clave] = evaluado;
    }
    return resultado;
  }

  return { evaluar, parametros, condicion };
}

/** Recursos de un tipo: `[nombreLogico, recurso]`. */
function recursosDeTipo(plantilla, ...tipos) {
  return Object.entries(plantilla.Resources || {}).filter(([, recurso]) =>
    tipos.includes(recurso && recurso.Type),
  );
}

function funciones(plantilla) {
  return recursosDeTipo(plantilla, 'AWS::Serverless::Function', 'AWS::Lambda::Function');
}

function eventosDe(funcion) {
  return Object.values((funcion.Properties && funcion.Properties.Events) || {});
}

/** Nombre lógico al que apunta un `Ref` o un `Fn::GetAtt`, o undefined. */
function recursoReferido(valor) {
  if (!esObjeto(valor)) return undefined;
  if (typeof valor.Ref === 'string') return valor.Ref;
  if (Array.isArray(valor['Fn::GetAtt'])) return valor['Fn::GetAtt'][0];
  if (typeof valor['Fn::GetAtt'] === 'string') return valor['Fn::GetAtt'].split('.')[0];
  return undefined;
}

/**
 * Identifica las funciones del contrato por lo que hacen, no por su nombre lógico (que decide el
 * DEV): la salud atiende `GET <rutaSalud>` por `HttpApi`; el scraper consume la cola SQS; el
 * orquestador es el destino de la programación diaria.
 */
function funcionesDelContrato(plantilla, rutaSalud) {
  const todas = funciones(plantilla);
  const salud = todas.filter(([, funcion]) =>
    eventosDe(funcion).some(
      (evento) =>
        evento.Type === 'HttpApi' && evento.Properties && evento.Properties.Path === rutaSalud,
    ),
  );
  const scraper = todas.filter(([, funcion]) =>
    eventosDe(funcion).some((evento) => evento.Type === 'SQS'),
  );
  const destinosProgramados = new Set(
    recursosDeTipo(plantilla, 'AWS::Scheduler::Schedule', 'AWS::Events::Rule').flatMap(
      ([, recurso]) => {
        const propiedades = recurso.Properties || {};
        const objetivos = propiedades.Target ? [propiedades.Target] : propiedades.Targets || [];
        return objetivos.map((objetivo) => recursoReferido(objetivo.Arn)).filter(Boolean);
      },
    ),
  );
  const orquestador = todas.filter(
    ([nombre, funcion]) =>
      destinosProgramados.has(nombre) ||
      eventosDe(funcion).some((evento) => ['Schedule', 'ScheduleV2'].includes(evento.Type)),
  );
  return { salud, scraper, orquestador };
}

/** Variables de entorno efectivas de una función: las de `Globals.Function` pisadas por las suyas. */
function variablesDe(plantilla, funcion) {
  const globales =
    (plantilla.Globals &&
      plantilla.Globals.Function &&
      plantilla.Globals.Function.Environment &&
      plantilla.Globals.Function.Environment.Variables) ||
    {};
  const propias =
    (funcion.Properties &&
      funcion.Properties.Environment &&
      funcion.Properties.Environment.Variables) ||
    {};
  return { ...globales, ...propias };
}

// ---------------------------------------------------------------------------------------------
// Permisos IAM
// ---------------------------------------------------------------------------------------------

/** ¿La acción IAM (con comodines) concede `accionBuscada`? */
function accionConcede(accion, accionBuscada) {
  if (typeof accion !== 'string') return false;
  const patron = accion
    .split('*')
    .map((parte) => parte.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${patron}$`, 'i').test(accionBuscada);
}

function comoLista(valor) {
  if (valor === undefined) return [];
  return Array.isArray(valor) ? valor : [valor];
}

/** Un recurso de una política como texto: `Fn::Sub` con sus variables y `Fn::Join` resueltos. */
function recursoComoTexto(valor, evaluador) {
  const evaluado = evaluador.evaluar(valor);
  if (typeof evaluado === 'string') return evaluado;
  if (esObjeto(evaluado) && 'Fn::Sub' in evaluado) {
    const sub = evaluado['Fn::Sub'];
    const [texto, variables = {}] = Array.isArray(sub) ? sub : [sub];
    return String(texto).replace(/\$\{([^}]+)\}/g, (original, nombre) => {
      if (nombre in variables) {
        const reemplazo = recursoComoTexto(variables[nombre], evaluador);
        return reemplazo === undefined ? original : reemplazo;
      }
      if (nombre in evaluador.parametros) return evaluador.parametros[nombre];
      return original;
    });
  }
  if (esObjeto(evaluado) && Array.isArray(evaluado['Fn::Join'])) {
    const [separador, partes] = evaluado['Fn::Join'];
    return comoLista(partes)
      .map((parte) => {
        const texto = recursoComoTexto(parte, evaluador);
        return texto === undefined ? '${?}' : texto;
      })
      .join(separador);
  }
  return undefined;
}

const ARN_PARAMETRO = 'arn:${AWS::Partition}:ssm:${AWS::Region}:${AWS::AccountId}:parameter';

/**
 * Plantillas de políticas de SAM que conceden lectura de Parameter Store, con el recurso que
 * generan (documentación de SAM, "policy templates").
 */
const PLANTILLAS_SAM_SSM = {
  SSMParameterReadPolicy: (nombre) => `${ARN_PARAMETRO}/${nombre}`,
  SSMParameterWithSlashPrefixReadPolicy: (nombre) => `${ARN_PARAMETRO}${nombre}`,
};
const ACCIONES_PLANTILLAS_SAM_SSM = [
  'ssm:DescribeParameters',
  'ssm:GetParameters',
  'ssm:GetParameter',
  'ssm:GetParametersByPath',
];

/** Políticas administradas por AWS (por nombre o ARN) que conceden SSM de forma amplia. */
function politicaAdministradaAmplia(texto) {
  return /ssm|administratoraccess|poweruseraccess|readonlyaccess/i.test(String(texto));
}

function sentenciasDeDocumento(documento) {
  return documento ? comoLista(documento.Statement) : [];
}

/**
 * Sentencias IAM que se le aplican a una función: `Policies` de SAM (sentencias, plantillas de
 * SAM y políticas administradas), su `Role` si lo tiene (y las políticas que se le adjuntan), y
 * los `AWS::IAM::Policy`/`ManagedPolicy` que apuntan a ese rol. Las políticas administradas de AWS
 * que dan SSM de forma amplia cuentan como una sentencia sobre `*`.
 */
function sentenciasDeFuncion(plantilla, nombreFuncion, evaluador) {
  const recursos = plantilla.Resources || {};
  const funcion = recursos[nombreFuncion];
  const propiedades = evaluador.evaluar(funcion.Properties || {});
  const sentencias = [];
  const problemas = [];

  const deManaged = (referencia) => {
    const nombre = recursoReferido(referencia);
    if (nombre && recursos[nombre] && recursos[nombre].Type === 'AWS::IAM::ManagedPolicy') {
      sentencias.push(
        ...sentenciasDeDocumento(evaluador.evaluar(recursos[nombre].Properties).PolicyDocument),
      );
    } else if (
      politicaAdministradaAmplia(
        typeof referencia === 'string' ? referencia : JSON.stringify(referencia),
      )
    ) {
      sentencias.push({ Effect: 'Allow', Action: '*', Resource: '*', origen: referencia });
    }
  };

  for (const politica of comoLista(propiedades.Policies)) {
    if (typeof politica === 'string' || recursoReferido(politica)) {
      deManaged(politica);
    } else if (esObjeto(politica) && politica.Statement) {
      sentencias.push(...sentenciasDeDocumento(politica));
    } else if (esObjeto(politica)) {
      for (const [plantillaSam, argumentos] of Object.entries(politica)) {
        if (PLANTILLAS_SAM_SSM[plantillaSam]) {
          const nombre = recursoComoTexto((argumentos || {}).ParameterName, evaluador);
          sentencias.push({
            Effect: 'Allow',
            Action: ACCIONES_PLANTILLAS_SAM_SSM,
            Resource: PLANTILLAS_SAM_SSM[plantillaSam](nombre),
          });
        }
      }
    }
  }

  if (propiedades.Role !== undefined) {
    const rol = recursoReferido(propiedades.Role);
    if (!rol || !recursos[rol] || recursos[rol].Type !== 'AWS::IAM::Role') {
      problemas.push(
        `${nombreFuncion}: Role no apunta a un AWS::IAM::Role de la plantilla; no se puede verificar`,
      );
    } else {
      const propiedadesRol = evaluador.evaluar(recursos[rol].Properties || {});
      for (const politica of comoLista(propiedadesRol.Policies)) {
        sentencias.push(...sentenciasDeDocumento(politica.PolicyDocument));
      }
      comoLista(propiedadesRol.ManagedPolicyArns).forEach(deManaged);
      for (const [, recurso] of recursosDeTipo(
        plantilla,
        'AWS::IAM::Policy',
        'AWS::IAM::ManagedPolicy',
      )) {
        const propiedadesPolitica = evaluador.evaluar(recurso.Properties || {});
        if (comoLista(propiedadesPolitica.Roles).some((r) => recursoReferido(r) === rol)) {
          sentencias.push(...sentenciasDeDocumento(propiedadesPolitica.PolicyDocument));
        }
      }
    }
  }

  return { sentencias, problemas };
}

/**
 * Recursos (como texto) sobre los que la función tiene `accion` permitida. Un recurso que no se
 * puede leer como texto aparece como `<no legible: …>`.
 */
function recursosConAccion(plantilla, nombreFuncion, accion, evaluador) {
  const { sentencias, problemas } = sentenciasDeFuncion(plantilla, nombreFuncion, evaluador);
  const recursos = [];
  for (const sentencia of sentencias) {
    if ((sentencia.Effect || 'Allow') !== 'Allow') continue;
    const concede = sentencia.NotAction
      ? !comoLista(sentencia.NotAction).some((a) => accionConcede(a, accion))
      : comoLista(sentencia.Action).some((a) => accionConcede(a, accion));
    if (!concede) continue;
    if (sentencia.NotResource) {
      recursos.push('<NotResource: concede todo lo demás>');
      continue;
    }
    for (const recurso of comoLista(sentencia.Resource)) {
      const texto = recursoComoTexto(recurso, evaluador);
      recursos.push(texto === undefined ? `<no legible: ${JSON.stringify(recurso)}>` : texto);
    }
  }
  return { recursos, problemas };
}

/** ¿El texto de un recurso IAM es exactamente el ARN de ese parámetro de Parameter Store? */
function esArnDelParametro(texto, nombreParametro) {
  if (typeof texto !== 'string' || texto.includes('*')) return false;
  // Los pseudoparámetros llevan "::"; se reemplazan para poder separar el ARN por ":".
  const sinPseudo = texto.replace(/\$\{AWS::(Partition|Region|AccountId)\}/g, '<$1>');
  const coincidencia = sinPseudo.match(/^arn:[^:]+:ssm:[^:]+:[^:]+:parameter(\/.*)$/);
  return Boolean(coincidencia) && coincidencia[1] === nombreParametro;
}

// ---------------------------------------------------------------------------------------------
// Validación de valores de parámetros (lo que CloudFormation rechaza al desplegar)
// ---------------------------------------------------------------------------------------------

/**
 * Motivos por los que CloudFormation rechazaría `valor` para el parámetro (vacío = lo acepta):
 * `Type: Number`, `MinValue`/`MaxValue`, `AllowedValues` y `AllowedPattern` (que debe calzar con
 * el valor completo).
 */
function motivosDeRechazo(definicion, valor) {
  const texto = String(valor);
  const motivos = [];
  if (definicion.Type === 'Number') {
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(texto.trim())) motivos.push('no es un número');
    else {
      const numero = Number(texto);
      if (definicion.MinValue !== undefined && numero < Number(definicion.MinValue)) {
        motivos.push(`menor que MinValue ${definicion.MinValue}`);
      }
      if (definicion.MaxValue !== undefined && numero > Number(definicion.MaxValue)) {
        motivos.push(`mayor que MaxValue ${definicion.MaxValue}`);
      }
    }
  }
  if (definicion.AllowedValues && !definicion.AllowedValues.map(String).includes(texto)) {
    motivos.push('no está en AllowedValues');
  }
  if (
    definicion.AllowedPattern !== undefined &&
    !new RegExp(`^(?:${definicion.AllowedPattern})$`).test(texto)
  ) {
    motivos.push('no calza con AllowedPattern');
  }
  return motivos;
}

module.exports = {
  NO_VALUE,
  leerPlantilla,
  valoresDeParametros,
  crearEvaluador,
  recursosDeTipo,
  funciones,
  eventosDe,
  recursoReferido,
  funcionesDelContrato,
  variablesDe,
  accionConcede,
  recursosConAccion,
  esArnDelParametro,
  motivosDeRechazo,
};
