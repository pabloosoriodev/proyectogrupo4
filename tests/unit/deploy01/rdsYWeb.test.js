'use strict';

/**
 * Contrato DEPLOY-01 v3.1, sección D: RDS, S3 y CloudFront en `infra/template.yaml`, y los dos
 * entornos. Se lee el YAML con las etiquetas de CloudFormation y se evalúan sus condiciones; no se
 * llama a AWS. D9 (`sam validate --lint`) corre solo si SAM CLI está en el `PATH`.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { RAIZ_REPO } = require('../../fixtures/contrato');
const { CONCURRENCIA } = require('../../fixtures/deploy01/contratoDeploy01');
const {
  RUTA_PLANTILLA,
  cargarPlantilla,
  funciones,
  entornoDe,
  funcionConConcurrenciaDe,
  comoTexto,
  evaluar,
} = require('../../helpers/plantillaSam');
const { interpretarToml, parametrosDe } = require('../../helpers/tomlMinimo');

const plantilla = cargarPlantilla();
const recursos = plantilla.Resources || {};
const salidas = plantilla.Outputs || {};

const deTipo = (tipo) => Object.entries(recursos).filter(([, recurso]) => recurso.Type === tipo);
const unico = (tipo) => {
  const encontrados = deTipo(tipo);
  expect({ tipo, cantidad: encontrados.length }).toEqual({ tipo, cantidad: 1 });
  return encontrados[0];
};
const esVerdadero = (valor) => valor === true || valor === 'true';
/** La plantilla como texto, sin los campos `Description` (que son documentación, no recursos). */
const textoSinDescripciones = () =>
  JSON.stringify(plantilla, (clave, valor) => (clave === 'Description' ? undefined : valor));
const comoLista = (valor) => (valor === undefined ? [] : Array.isArray(valor) ? valor : [valor]);

/** Funciones que usan la base: las que reciben `DB_CREDENTIALS_PARAMETER`. */
const funcionesConBase = () =>
  funciones(plantilla).filter(
    ([, recurso]) => entornoDe(recurso, plantilla).DB_CREDENTIALS_PARAMETER !== undefined,
  );

/** Nombre de la condición de CloudFormation de un recurso (o `undefined`). */
const condicionDe = (recurso) => recurso.Condition;

/** ¿Se crea el recurso/salida con `HabilitarWeb` = `valor`? */
function seCreaCon(elemento, valor) {
  if (!condicionDe(elemento)) return true;
  return Boolean(
    evaluar(
      { Condition: condicionDe(elemento) },
      { plantilla, parametros: { HabilitarWeb: valor } },
    ),
  );
}

describe('[DEPLOY-01 D] base de datos', () => {
  const [idBase, base] = unico('AWS::RDS::DBInstance');
  const propiedades = base.Properties;

  test('[D1] motor, versión y clase desde parámetros; almacenamiento, cifrado, respaldos y contraseña administrada', () => {
    expect(propiedades.Engine).toBe('postgres');
    expect(propiedades.EngineVersion).toEqual({ Ref: 'DbEngineVersion' });
    expect(String(plantilla.Parameters.DbEngineVersion.Default)).toMatch(/^16(\.|$)/);
    expect(propiedades.DBInstanceClass).toEqual({ Ref: 'DbInstanceClass' });
    expect(plantilla.Parameters.DbInstanceClass.Default).toBe('db.t4g.micro');
    expect(Number(propiedades.AllocatedStorage)).toBe(20);
    expect(esVerdadero(propiedades.PubliclyAccessible)).toBe(true);
    expect(esVerdadero(propiedades.StorageEncrypted)).toBe(true);
    expect(Number(propiedades.BackupRetentionPeriod)).toBe(7);
    expect(esVerdadero(propiedades.ManageMasterUserPassword)).toBe(true);
  });

  test('[D1, D12] DeletionProtection sale de DbDeletionProtection: true con "true" y false con "false"', () => {
    const parametro = plantilla.Parameters.DbDeletionProtection;
    expect(parametro).toBeDefined();
    expect(parametro.AllowedValues?.map(String)).toEqual(['true', 'false']);

    const con = (valor) =>
      evaluar(propiedades.DeletionProtection, {
        plantilla,
        parametros: { DbDeletionProtection: valor },
      });
    expect(esVerdadero(con('true'))).toBe(true);
    expect(esVerdadero(con('false'))).toBe(false);
  });

  test('[D1, D12] DeletionPolicy y UpdateReplacePolicy son Snapshot', () => {
    expect(base.DeletionPolicy).toBe('Snapshot');
    expect(base.UpdateReplacePolicy).toBe('Snapshot');
  });

  test('[D2] el grupo de parámetros de la base fuerza SSL (rds.force_ssl = 1) y la base lo usa', () => {
    const [idGrupo, grupo] = unico('AWS::RDS::DBParameterGroup');

    expect(String(grupo.Properties.Parameters['rds.force_ssl'])).toBe('1');
    expect(propiedades.DBParameterGroupName).toEqual({ Ref: idGrupo });
  });

  test('[D2] las funciones que usan la base reciben DB_SSL=true', () => {
    const conBase = funcionesConBase();
    expect(conBase.length).toBeGreaterThanOrEqual(3);

    for (const [id, recurso] of conBase) {
      expect({ funcion: id, dbSsl: String(entornoDe(recurso, plantilla).DB_SSL) }).toEqual({
        funcion: id,
        dbSsl: 'true',
      });
    }
  });

  test('[D3] el grupo de seguridad de la base solo abre el puerto 5432', () => {
    const grupos = deTipo('AWS::EC2::SecurityGroup');
    const idsDeGrupo = comoLista(propiedades.VPCSecurityGroups).map(
      (valor) => valor.Ref || valor['Fn::GetAtt']?.[0],
    );
    expect(idsDeGrupo.length).toBeGreaterThan(0);
    const reglas = [
      ...idsDeGrupo.flatMap((id) => comoLista(recursos[id]?.Properties?.SecurityGroupIngress)),
      ...deTipo('AWS::EC2::SecurityGroupIngress')
        .map(([, recurso]) => recurso.Properties)
        .filter((reglaSuelta) => {
          const destino = reglaSuelta.GroupId?.Ref || reglaSuelta.GroupId?.['Fn::GetAtt']?.[0];
          return idsDeGrupo.includes(destino);
        }),
    ];

    expect(grupos.length).toBeGreaterThan(0);
    expect(reglas.length).toBeGreaterThan(0);
    for (const regla of reglas) {
      expect({ desde: Number(regla.FromPort), hasta: Number(regla.ToPort) }).toEqual({
        desde: 5432,
        hasta: 5432,
      });
      expect(String(regla.IpProtocol)).toBe('tcp');
    }
  });

  test('[D4] DB_HOST y DB_PORT salen de !GetAtt del DBInstance, no de parámetros', () => {
    expect(plantilla.Parameters).not.toHaveProperty('DbHost');
    expect(plantilla.Parameters).not.toHaveProperty('DbPort');
    for (const [id, recurso] of funcionesConBase()) {
      const variables = entornoDe(recurso, plantilla);
      for (const nombre of ['DB_HOST', 'DB_PORT']) {
        const valor = variables[nombre]?.['Fn::GetAtt'];
        expect({ funcion: id, variable: nombre, base: valor?.[0] }).toEqual({
          funcion: id,
          variable: nombre,
          base: idBase,
        });
      }
    }
  });
});

describe('[DEPLOY-01 D] web opcional: S3 y CloudFront', () => {
  const [idBucket, bucket] = unico('AWS::S3::Bucket');
  const [idDistribucion, distribucion] = unico('AWS::CloudFront::Distribution');

  test('[D11] HabilitarWeb: true/false, y con false no se crean el bucket ni la distribución; con true sí', () => {
    const parametro = plantilla.Parameters.HabilitarWeb;
    expect(parametro).toBeDefined();
    expect(parametro.AllowedValues?.map(String)).toEqual(['true', 'false']);

    for (const [id, recurso] of [
      [idBucket, bucket],
      [idDistribucion, distribucion],
    ]) {
      expect({
        recurso: id,
        conFalse: seCreaCon(recurso, 'false'),
        conTrue: seCreaCon(recurso, 'true'),
      }).toEqual({
        recurso: id,
        conFalse: false,
        conTrue: true,
      });
    }
  });

  test('[D11] con false tampoco se crean WebUrl, WebBucketName ni WebDistributionId; DbEndpoint y HttpApiUrl sí', () => {
    for (const nombre of ['WebUrl', 'WebBucketName', 'WebDistributionId']) {
      expect({ salida: nombre, conFalse: seCreaCon(salidas[nombre] || {}, 'false') }).toEqual({
        salida: nombre,
        conFalse: false,
      });
    }
    for (const nombre of ['HttpApiUrl', 'DbEndpoint']) {
      expect({ salida: nombre, conFalse: seCreaCon(salidas[nombre] || {}, 'false') }).toEqual({
        salida: nombre,
        conFalse: true,
      });
    }
  });

  test('[D11] lo que depende del bucket (política, OAC) tampoco se crea con false', () => {
    const dependientes = [
      ...deTipo('AWS::S3::BucketPolicy'),
      ...deTipo('AWS::CloudFront::OriginAccessControl'),
    ];
    expect(dependientes.length).toBeGreaterThan(0);
    for (const [id, recurso] of dependientes) {
      expect({ recurso: id, conFalse: seCreaCon(recurso, 'false') }).toEqual({
        recurso: id,
        conFalse: false,
      });
    }
  });

  test('[D11, D7] con HabilitarWeb = false, CORS_ALLOWED_ORIGIN de la salud es el valor de CorsAllowedOrigin', () => {
    expect(plantilla.Parameters.CorsAllowedOrigin).toBeDefined();
    const salud = funcionConConcurrenciaDe(CONCURRENCIA.salud.parametro, plantilla);
    const valor = entornoDe(salud[1], plantilla).CORS_ALLOWED_ORIGIN;

    const resultado = evaluar(valor, {
      plantilla,
      parametros: { HabilitarWeb: 'false', CorsAllowedOrigin: 'https://origen.prueba.test' },
    });

    expect(resultado).toBe('https://origen.prueba.test');
  });

  test('[D5] el bucket bloquea el acceso público (los cuatro valores en true) y cifra por defecto', () => {
    const bloqueo = bucket.Properties.PublicAccessBlockConfiguration;

    expect(
      ['BlockPublicAcls', 'BlockPublicPolicy', 'IgnorePublicAcls', 'RestrictPublicBuckets'].map(
        (n) => esVerdadero(bloqueo?.[n]),
      ),
    ).toEqual([true, true, true, true]);
    expect(
      comoLista(bucket.Properties.BucketEncryption?.ServerSideEncryptionConfiguration).length,
    ).toBeGreaterThan(0);
  });

  test('[D5] la política del bucket solo permite s3:GetObject a CloudFront, con aws:SourceArn de la distribución', () => {
    const [, politica] = unico('AWS::S3::BucketPolicy');
    const sentencias = comoLista(politica.Properties.PolicyDocument.Statement);

    expect(sentencias.length).toBeGreaterThan(0);
    for (const sentencia of sentencias) {
      expect(sentencia.Effect).toBe('Allow');
      expect(comoLista(sentencia.Action)).toEqual(['s3:GetObject']);
      expect(JSON.stringify(sentencia.Principal)).toContain('cloudfront.amazonaws.com');
      const condicion = JSON.stringify(sentencia.Condition);
      // Las claves de condición de IAM no distinguen mayúsculas de minúsculas.
      expect(condicion.toLowerCase()).toContain('aws:sourcearn');
      expect(condicion).toContain(idDistribucion);
    }
  });

  test('[D6] la distribución usa OAC hacia el bucket, https, index.html y PriceClass_100', () => {
    const [idOac] = unico('AWS::CloudFront::OriginAccessControl');
    const config = distribucion.Properties.DistributionConfig;
    const origenes = comoLista(config.Origins);

    expect(origenes.length).toBeGreaterThan(0);
    expect(JSON.stringify(origenes)).toContain(idBucket);
    expect(
      origenes.every(
        (origen) =>
          origen.OriginAccessControlId?.['Fn::GetAtt']?.[0] === idOac ||
          origen.OriginAccessControlId?.Ref === idOac,
      ),
    ).toBe(true);
    expect(config.DefaultCacheBehavior.ViewerProtocolPolicy).toBe('redirect-to-https');
    expect(config.DefaultRootObject).toBe('index.html');
    expect(config.PriceClass).toBe('PriceClass_100');
  });

  test('[D6] los errores 403 y 404 responden /index.html con 200', () => {
    const errores = comoLista(distribucion.Properties.DistributionConfig.CustomErrorResponses);

    for (const codigo of [403, 404]) {
      const regla = errores.find((error) => Number(error.ErrorCode) === codigo);
      expect({ codigo, regla: Boolean(regla) }).toEqual({ codigo, regla: true });
      expect(regla.ResponsePagePath).toBe('/index.html');
      expect(Number(regla.ResponseCode)).toBe(200);
    }
  });
});

describe('[DEPLOY-01 D] salidas, entorno y nombres', () => {
  test('[D8] el stack tiene las salidas HttpApiUrl, WebUrl, WebBucketName, WebDistributionId y DbEndpoint', () => {
    expect(Object.keys(salidas)).toEqual(
      expect.arrayContaining([
        'HttpApiUrl',
        'WebUrl',
        'WebBucketName',
        'WebDistributionId',
        'DbEndpoint',
      ]),
    );
  });

  test('[D10] Entorno admite solo dev y prod', () => {
    expect(plantilla.Parameters.Entorno.AllowedValues).toEqual(['dev', 'prod']);
  });

  test('[D10] todo nombre de parámetro de Parameter Store lleva ${Entorno}', () => {
    const rutas = textoSinDescripciones().match(/\/comparador\/[^"\\\s,]*/g) || [];

    expect(rutas.length).toBeGreaterThan(0);
    expect(rutas.filter((ruta) => !ruta.includes('${Entorno}'))).toEqual([]);
  });

  test('[D10] los recursos con nombre propio llevan ${Entorno}', () => {
    const propiedadesConNombre = [
      'FunctionName',
      'DBInstanceIdentifier',
      'BucketName',
      'QueueName',
      'LogGroupName',
      'GroupName',
      'Name',
    ];
    const sinEntorno = [];
    for (const [id, recurso] of Object.entries(recursos)) {
      for (const propiedad of propiedadesConNombre) {
        const valor = recurso.Properties?.[propiedad];
        if (valor !== undefined && !comoTexto(valor).includes('${Entorno}')) {
          sinEntorno.push(`${id}.${propiedad}`);
        }
      }
    }

    expect(sinEntorno).toEqual([]);
  });

  test('[D13] DbName es un parámetro de la plantilla, la base lo usa y comparador_test no se crea', () => {
    const [, base] = unico('AWS::RDS::DBInstance');

    expect(plantilla.Parameters.DbName).toBeDefined();
    expect(base.Properties.DBName).toEqual({ Ref: 'DbName' });
    expect(textoSinDescripciones()).not.toContain('comparador_test');
  });
});

describe('[DEPLOY-01 D, E1] valores por entorno en samconfig.toml', () => {
  const configuracion = interpretarToml(
    fs.readFileSync(path.join(RAIZ_REPO, 'infra', 'samconfig.toml'), 'utf8'),
  );
  const parametros = (entorno) =>
    parametrosDe(configuracion[entorno].deploy.parameters.parameter_overrides);

  test.each([
    ['dev', { HabilitarWeb: 'false', DbDeletionProtection: 'false', DbName: 'comparador_dev' }],
    ['prod', { HabilitarWeb: 'true', DbDeletionProtection: 'true', DbName: 'comparador_prod' }],
  ])('%s: HabilitarWeb, DbDeletionProtection y DbName (D11, D12, D13)', (entorno, esperado) => {
    expect(parametros(entorno)).toMatchObject({ ...esperado, Entorno: entorno });
  });
});

describe('[DEPLOY-01 D9] sam validate', () => {
  const hayEnPath =
    spawnSync('sam', ['--version'], { shell: process.platform === 'win32' }).status === 0;
  const siHaySam = hayEnPath ? test : test.skip;

  siHaySam(
    '[D9] sam validate --lint --template-file infra/template.yaml termina con código 0',
    () => {
      const resultado = spawnSync(
        'sam',
        ['validate', '--lint', '--template-file', path.relative(RAIZ_REPO, RUTA_PLANTILLA)],
        { cwd: RAIZ_REPO, shell: process.platform === 'win32', encoding: 'utf8', timeout: 120000 },
      );

      expect({
        codigo: resultado.status,
        salida: `${resultado.stdout}${resultado.stderr}`,
      }).toMatchObject({
        codigo: 0,
      });
    },
  );
});
