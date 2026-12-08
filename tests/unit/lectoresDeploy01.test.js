'use strict';

/**
 * Prueba del propio arnés de DEPLOY-01: el lector de plantillas de CloudFormation y el de
 * `samconfig.toml`, con textos escritos aquí (no lee archivos del DEV).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  leerPlantilla,
  crearEvaluador,
  recursosConAccion,
  esArnDelParametro,
  motivosDeRechazo,
  funcionesDelContrato,
} = require('../helpers/plantillaCfn');
const { parsearToml, leerOverrides } = require('../helpers/samconfig');

const PLANTILLA = `
Parameters:
  Limite:
    Type: Number
    Default: 3
    AllowedPattern: "0|[2-9]|[1-9][0-9]+"
Conditions:
  ConLimite: !Not [!Equals [!Ref Limite, 0]]
Resources:
  Salud:
    Type: AWS::Serverless::Function
    Properties:
      ReservedConcurrentExecutions: !If [ConLimite, !Ref Limite, !Ref AWS::NoValue]
      Policies:
        - SSMParameterReadPolicy:
            ParameterName: comparador/prod/db/api
        - Statement:
            - Effect: Allow
              Action: [ssm:Get*]
              Resource: !Sub arn:\${AWS::Partition}:ssm:\${AWS::Region}:\${AWS::AccountId}:parameter/comparador/prod/db/otro
      Events:
        Api:
          Type: HttpApi
          Properties: { Path: /v1/health, Method: GET }
  Programa:
    Type: AWS::Scheduler::Schedule
    Properties:
      Target: { Arn: !GetAtt Orquestador.Arn }
  Orquestador:
    Type: AWS::Serverless::Function
    Properties: {}
`;

function plantillaTemporal(texto) {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy01-plantilla-'));
  const ruta = path.join(carpeta, 'template.yaml');
  fs.writeFileSync(ruta, texto, 'utf8');
  return { ruta, borrar: () => fs.rmSync(carpeta, { recursive: true, force: true }) };
}

describe('lector de plantillas de CloudFormation', () => {
  let plantilla;

  beforeAll(() => {
    const archivo = plantillaTemporal(PLANTILLA);
    plantilla = leerPlantilla(archivo.ruta);
    archivo.borrar();
  });

  test('evalúa !If con la condición y AWS::NoValue según el valor del parámetro', () => {
    const conDefecto = crearEvaluador(plantilla).evaluar(plantilla.Resources.Salud.Properties);
    const conCero = crearEvaluador(plantilla, { Limite: 0 }).evaluar(
      plantilla.Resources.Salud.Properties,
    );

    expect(conDefecto.ReservedConcurrentExecutions).toBe('3');
    expect(conCero).not.toHaveProperty('ReservedConcurrentExecutions');
  });

  test('identifica las funciones por su evento HttpApi y por el destino de la programación', () => {
    const { salud, orquestador } = funcionesDelContrato(plantilla, '/v1/health');

    expect(salud.map(([nombre]) => nombre)).toEqual(['Salud']);
    expect(orquestador.map(([nombre]) => nombre)).toEqual(['Orquestador']);
  });

  test('junta los recursos con ssm:GetParameter de plantillas de SAM y de sentencias, con comodines en la acción', () => {
    const { recursos } = recursosConAccion(
      plantilla,
      'Salud',
      'ssm:GetParameter',
      crearEvaluador(plantilla),
    );

    expect(recursos).toHaveLength(2);
    expect(recursos.filter((r) => esArnDelParametro(r, '/comparador/prod/db/api'))).toHaveLength(1);
    expect(recursos.filter((r) => esArnDelParametro(r, '/comparador/prod/db/otro'))).toHaveLength(
      1,
    );
  });

  test('esArnDelParametro no acepta comodines ni otro nombre', () => {
    expect(
      esArnDelParametro(
        'arn:aws:ssm:us-east-1:123:parameter/comparador/prod/db/api',
        '/comparador/prod/db/api',
      ),
    ).toBe(true);
    expect(
      esArnDelParametro(
        'arn:aws:ssm:us-east-1:123:parameter/comparador/prod/db/*',
        '/comparador/prod/db/api',
      ),
    ).toBe(false);
    expect(
      esArnDelParametro(
        'arn:aws:ssm:us-east-1:123:parameter//comparador/prod/db/api',
        '/comparador/prod/db/api',
      ),
    ).toBe(false);
  });

  test('motivosDeRechazo aplica Type Number, AllowedPattern (completo) y AllowedValues', () => {
    const definicion = plantilla.Parameters.Limite;

    expect(motivosDeRechazo(definicion, '1')).not.toEqual([]);
    expect(motivosDeRechazo(definicion, '21x')).not.toEqual([]);
    expect(motivosDeRechazo(definicion, '0')).toEqual([]);
    expect(motivosDeRechazo(definicion, '12')).toEqual([]);
    expect(motivosDeRechazo({ Type: 'Number', AllowedValues: [0, 2, 3] }, '1')).not.toEqual([]);
    expect(motivosDeRechazo({ Type: 'Number', AllowedValues: [0, 2, 3] }, '2')).toEqual([]);
  });
});

describe('lector de samconfig.toml', () => {
  test('lee tablas, comentarios, booleanos, números y listas en varias líneas', () => {
    const toml = parsearToml(
      [
        'version = 0.1',
        '# comentario',
        '[prod.deploy.parameters]',
        'stack_name = "comparador-prod" # al final',
        'confirm_changeset = true',
        'parameter_overrides = [',
        '  "A=1",',
        '  "B=dos # no es comentario",',
        ']',
      ].join('\n'),
    );

    expect(toml.version).toBe(0.1);
    expect(toml.prod.deploy.parameters).toEqual({
      stack_name: 'comparador-prod',
      confirm_changeset: true,
      parameter_overrides: ['A=1', 'B=dos # no es comentario'],
    });
  });

  test('separa parameter_overrides en texto o en lista', () => {
    expect(leerOverrides('A=1 B="dos palabras" C=x')).toEqual({
      A: '1',
      B: 'dos palabras',
      C: 'x',
    });
    expect(leerOverrides(['A=1', 'B=dos'])).toEqual({ A: '1', B: 'dos' });
    expect(() => leerOverrides('A=1 suelto')).toThrow();
  });
});
