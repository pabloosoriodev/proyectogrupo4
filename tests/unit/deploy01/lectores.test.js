'use strict';

/**
 * Prueba de los lectores del arnés (YAML con etiquetas de CloudFormation, TOML mínimo y el
 * evaluador de condiciones) con ejemplos propios. No prueba código del DEV: si estas fallan, el
 * arnés no es confiable para las pruebas de DEPLOY-01.
 */

const {
  interpretarPlantilla,
  evaluar,
  NO_VALUE,
  comoTexto,
  funciones,
  funcionConConcurrenciaDe,
} = require('../../helpers/plantillaSam');
const { interpretarToml, parametrosDe } = require('../../helpers/tomlMinimo');

const PLANTILLA = `
Parameters:
  Entorno: { Type: String, AllowedValues: [dev, prod] }
  MaxX: { Type: Number, Default: 3 }
Conditions:
  ReservaX: !Not [!Equals [!Ref MaxX, 0]]
Resources:
  FuncionX:
    Type: AWS::Serverless::Function
    Properties:
      ReservedConcurrentExecutions: !If [ReservaX, !Ref MaxX, !Ref 'AWS::NoValue']
      Environment:
        Variables:
          PARAMETRO: !Sub /comparador/\${Entorno}/db/api
          HOST: !GetAtt Base.Endpoint.Address
`;

describe('[arnés DEPLOY-01] lectores', () => {
  const plantilla = interpretarPlantilla(PLANTILLA);

  test('YAML con etiquetas de CloudFormation a su forma larga', () => {
    const propiedades = plantilla.Resources.FuncionX.Properties;

    expect(propiedades.Environment.Variables.PARAMETRO).toEqual({
      'Fn::Sub': '/comparador/${Entorno}/db/api',
    });
    expect(propiedades.Environment.Variables.HOST).toEqual({
      'Fn::GetAtt': ['Base', 'Endpoint.Address'],
    });
    expect(comoTexto(propiedades.Environment.Variables.PARAMETRO)).toBe(
      '/comparador/${Entorno}/db/api',
    );
    expect(plantilla.Conditions.ReservaX).toEqual({
      'Fn::Not': [{ 'Fn::Equals': [{ Ref: 'MaxX' }, 0] }],
    });
  });

  test('evalúa la condición: 0 → AWS::NoValue, otro número → el valor', () => {
    const propiedad = plantilla.Resources.FuncionX.Properties.ReservedConcurrentExecutions;

    expect(evaluar(propiedad, { plantilla, parametros: { MaxX: 0 } })).toBe(NO_VALUE);
    expect(evaluar(propiedad, { plantilla, parametros: { MaxX: 7 } })).toBe(7);
    expect(evaluar(propiedad, { plantilla })).toBe(3);
  });

  test('encuentra funciones y la que usa un parámetro de concurrencia', () => {
    expect(funciones(plantilla).map(([id]) => id)).toEqual(['FuncionX']);
    expect(funcionConConcurrenciaDe('MaxX', plantilla)?.[0]).toBe('FuncionX');
    expect(funcionConConcurrenciaDe('Otro', plantilla)).toBeUndefined();
  });

  test('TOML: tablas anidadas, cadenas, booleanos, listas y comentarios', () => {
    const toml = interpretarToml(`
version = 0.1
[dev.deploy.parameters]
stack_name = "comparador-dev" # comentario
confirm_changeset = true
parameter_overrides = [
  "Entorno=dev",
  "Otro=a b",
]
[prod.deploy.parameters]
region = 'us-east-1'
`);

    expect(toml.version).toBe(0.1);
    expect(toml.dev.deploy.parameters).toMatchObject({
      stack_name: 'comparador-dev',
      confirm_changeset: true,
      parameter_overrides: ['Entorno=dev', 'Otro=a b'],
    });
    expect(toml.prod.deploy.parameters.region).toBe('us-east-1');
  });

  test('parameter_overrides en texto y en lista', () => {
    expect(parametrosDe('Entorno=dev CorsAllowedOrigin="https://x.test" Max=3')).toEqual({
      Entorno: 'dev',
      CorsAllowedOrigin: 'https://x.test',
      Max: '3',
    });
    expect(parametrosDe(['Entorno=prod', 'Nombre=a b'])).toEqual({
      Entorno: 'prod',
      Nombre: 'a b',
    });
  });
});
