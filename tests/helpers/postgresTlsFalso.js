'use strict';

/**
 * Servidor PostgreSQL FALSO con TLS para DEPLOY-01, sección I (decisión 21). No es una base: solo
 * habla lo justo del protocolo v3 para observar desde afuera cómo se conecta un cliente.
 *
 * - Si el cliente abre con `SSLRequest`, responde `S` y negocia TLS con el certificado que se le
 *   pasa (si no se le pasa ninguno, responde `N` y sigue sin TLS).
 * - Acepta cualquier usuario sin contraseña (`AuthenticationOk`).
 * - Solo responde `SELECT 1` (protocolo simple o extendido). Cualquier otra consulta recibe un error,
 *   así ningún comando avanza más allá de la conexión.
 *
 * Por cada conexión registra:
 *   { primerMensaje: 'SSLRequest'|'StartupMessage'|…, tls: boolean, errorTls: string|null,
 *     inicio: {usuario, base}|null, inicioPorTls: boolean, consultas: string[], cerrada: boolean }
 *
 * Con TLS 1.3, Node valida el certificado del servidor DESPUÉS del handshake: si lo rechaza, cierra
 * el socket antes de mandar el `StartupMessage`. Por eso "certificado rechazado" se observa aquí
 * como `inicio === null` y `consultas` vacío, aunque `tls` sea `true`.
 */

const net = require('net');
const tls = require('tls');
const { HOST_LOCAL } = require('../fixtures/red');

const CODIGO_SSL_REQUEST = 80877103;
const CODIGO_GSSENC_REQUEST = 80877104;
const CODIGO_CANCEL_REQUEST = 80877102;
const CODIGO_STARTUP_V3 = 196608;

const NOMBRES_PRIMER_MENSAJE = {
  [CODIGO_SSL_REQUEST]: 'SSLRequest',
  [CODIGO_GSSENC_REQUEST]: 'GSSENCRequest',
  [CODIGO_CANCEL_REQUEST]: 'CancelRequest',
  [CODIGO_STARTUP_V3]: 'StartupMessage',
};

const int16 = (n) => {
  const b = Buffer.alloc(2);
  b.writeInt16BE(n);
  return b;
};
const int32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n);
  return b;
};
const cadena = (texto) => Buffer.from(`${texto}\0`, 'utf8');

function mensaje(tipo, cuerpo = Buffer.alloc(0)) {
  return Buffer.concat([Buffer.from(tipo, 'ascii'), int32(cuerpo.length + 4), cuerpo]);
}

const listoParaConsultas = () => mensaje('Z', Buffer.from('I'));
const descripcionSelectUno = () =>
  mensaje(
    'T',
    Buffer.concat([
      int16(1),
      cadena('?column?'),
      int32(0),
      int16(0),
      int32(23), // int4
      int16(4),
      int32(-1),
      int16(0),
    ]),
  );
const filaUno = () => mensaje('D', Buffer.concat([int16(1), int32(1), Buffer.from('1')]));
const comandoCompleto = (etiqueta) => mensaje('C', cadena(etiqueta));
const errorDeConsulta = (texto) =>
  mensaje(
    'E',
    Buffer.concat([
      Buffer.from('S'),
      cadena('ERROR'),
      Buffer.from('V'),
      cadena('ERROR'),
      Buffer.from('C'),
      cadena('XX000'),
      Buffer.from('M'),
      cadena(texto),
      Buffer.from([0]),
    ]),
  );

function respuestaDeInicio() {
  const parametros = [
    ['server_version', '16.0'],
    ['server_encoding', 'UTF8'],
    ['client_encoding', 'UTF8'],
    ['DateStyle', 'ISO, MDY'],
    ['integer_datetimes', 'on'],
    ['standard_conforming_strings', 'on'],
    ['TimeZone', 'UTC'],
  ];
  return Buffer.concat([
    mensaje('R', int32(0)),
    ...parametros.map(([clave, valor]) =>
      mensaje('S', Buffer.concat([cadena(clave), cadena(valor)])),
    ),
    mensaje('K', Buffer.concat([int32(4242), int32(2424)])),
    listoParaConsultas(),
  ]);
}

const esSelectUno = (consulta) => /^\s*select\s+1\s*;?\s*$/i.test(consulta);
const MENSAJE_SOLO_SELECT_1 = 'servidor de prueba del TESTER: solo responde SELECT 1';

/** Habla el protocolo desde el `StartupMessage` sobre `flujo` (socket TCP o TLS). */
function atenderProtocolo(flujo, conexion, inicial = Buffer.alloc(0)) {
  let pendiente = inicial;
  let esperandoInicio = true;
  let descartarHastaSync = false;

  function responder(tipo, cuerpo) {
    if (descartarHastaSync && tipo !== 'S') return;
    switch (tipo) {
      case 'Q': {
        const consulta = cuerpo.toString('utf8').replace(/\0$/, '');
        conexion.consultas.push(consulta);
        if (esSelectUno(consulta)) {
          flujo.write(
            Buffer.concat([
              descripcionSelectUno(),
              filaUno(),
              comandoCompleto('SELECT 1'),
              listoParaConsultas(),
            ]),
          );
        } else {
          flujo.write(
            Buffer.concat([errorDeConsulta(MENSAJE_SOLO_SELECT_1), listoParaConsultas()]),
          );
        }
        return;
      }
      case 'P': {
        const [, consulta = ''] = cuerpo.toString('utf8').split('\0');
        conexion.consultas.push(consulta);
        if (esSelectUno(consulta)) {
          flujo.write(mensaje('1'));
        } else {
          flujo.write(errorDeConsulta(MENSAJE_SOLO_SELECT_1));
          descartarHastaSync = true;
        }
        return;
      }
      case 'B':
        flujo.write(mensaje('2'));
        return;
      case 'D':
        if (String.fromCharCode(cuerpo[0]) === 'S') flujo.write(mensaje('t', int16(0)));
        flujo.write(descripcionSelectUno());
        return;
      case 'E':
        flujo.write(Buffer.concat([filaUno(), comandoCompleto('SELECT 1')]));
        return;
      case 'C':
        flujo.write(mensaje('3'));
        return;
      case 'S':
        descartarHastaSync = false;
        flujo.write(listoParaConsultas());
        return;
      case 'X':
        flujo.end();
        return;
      default:
        // 'H' (Flush) y otros: nada que responder.
        return;
    }
  }

  function procesar() {
    for (;;) {
      if (esperandoInicio) {
        if (pendiente.length < 8) return;
        const largo = pendiente.readInt32BE(0);
        if (pendiente.length < largo) return;
        const cuerpo = pendiente.subarray(4, largo);
        pendiente = pendiente.subarray(largo);
        if (cuerpo.readInt32BE(0) !== CODIGO_STARTUP_V3) {
          flujo.destroy();
          return;
        }
        const partes = cuerpo.subarray(4).toString('utf8').split('\0');
        const parametros = {};
        for (let i = 0; i + 1 < partes.length; i += 2) {
          if (partes[i]) parametros[partes[i]] = partes[i + 1];
        }
        conexion.inicio = { usuario: parametros.user, base: parametros.database };
        conexion.inicioPorTls = conexion.tls;
        esperandoInicio = false;
        flujo.write(respuestaDeInicio());
        continue;
      }
      if (pendiente.length < 5) return;
      const tipo = String.fromCharCode(pendiente[0]);
      const largo = pendiente.readInt32BE(1);
      if (pendiente.length < largo + 1) return;
      const cuerpo = pendiente.subarray(5, largo + 1);
      pendiente = pendiente.subarray(largo + 1);
      responder(tipo, cuerpo);
    }
  }

  flujo.on('data', (trozo) => {
    pendiente = Buffer.concat([pendiente, trozo]);
    procesar();
  });
  if (pendiente.length) procesar();
}

/**
 * @param {{certificado?: string|Buffer, clave?: string|Buffer, host?: string}} opciones PEM del
 *   certificado del servidor y su clave. Sin certificado, el servidor no ofrece TLS.
 * @returns {Promise<{host: string, puerto: number, conexiones: object[], esperarCierre: Function,
 *   cerrar: Function}>}
 */
function iniciarPostgresTlsFalso({ certificado, clave, host = HOST_LOCAL } = {}) {
  const conexiones = [];
  const sockets = new Set();
  const contexto = certificado ? tls.createSecureContext({ cert: certificado, key: clave }) : null;

  const servidor = net.createServer((socket) => {
    sockets.add(socket);
    const conexion = {
      primerMensaje: null,
      tls: false,
      errorTls: null,
      inicio: null,
      inicioPorTls: false,
      consultas: [],
      cerrada: false,
    };
    conexiones.push(conexion);
    socket.on('error', () => {});
    socket.once('close', () => {
      conexion.cerrada = true;
      sockets.delete(socket);
    });

    let pendiente = Buffer.alloc(0);
    const alRecibir = (trozo) => {
      pendiente = Buffer.concat([pendiente, trozo]);
      if (pendiente.length < 8) return;
      const codigo = pendiente.readInt32BE(4);
      conexion.primerMensaje =
        conexion.primerMensaje || NOMBRES_PRIMER_MENSAJE[codigo] || `desconocido (${codigo})`;

      if (codigo === CODIGO_SSL_REQUEST || codigo === CODIGO_GSSENC_REQUEST) {
        const resto = pendiente.subarray(8);
        pendiente = resto;
        if (codigo === CODIGO_SSL_REQUEST && contexto) {
          socket.removeListener('data', alRecibir);
          socket.write('S');
          const seguro = new tls.TLSSocket(socket, { isServer: true, secureContext: contexto });
          seguro.on('secure', () => {
            conexion.tls = true;
          });
          seguro.on('error', (error) => {
            conexion.errorTls = error.code || error.message;
          });
          atenderProtocolo(seguro, conexion);
          return;
        }
        socket.write('N');
        return;
      }

      socket.removeListener('data', alRecibir);
      atenderProtocolo(socket, conexion, pendiente);
    };
    socket.on('data', alRecibir);
  });

  async function esperarCierre(timeoutMs = 10000) {
    const limite = Date.now() + timeoutMs;
    while (Date.now() < limite) {
      if (conexiones.length && conexiones.every((c) => c.cerrada)) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  return new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(0, host, () => {
      resolve({
        host,
        puerto: servidor.address().port,
        conexiones,
        esperarCierre,
        cerrar: () =>
          new Promise((fin) => {
            for (const socket of sockets) socket.destroy();
            servidor.close(() => fin());
          }),
      });
    });
  });
}

module.exports = { iniciarPostgresTlsFalso, MENSAJE_SOLO_SELECT_1 };
