'use strict';

/**
 * Servidor PostgreSQL falso (protocolo v3), para ver desde fuera con qué credenciales se conecta
 * un proceso y qué consultas envía, sin tocar ninguna base real.
 *
 * - Pide la contraseña en texto plano (AuthenticationCleartextPassword) y registra, por conexión,
 *   `user`, `database` y la contraseña recibida.
 * - `modo: 'aceptar'`: autentica y responde cualquier consulta. Un `SELECT` devuelve una fila con
 *   una columna entera `1`; el resto, solo `CommandComplete`. Admite consulta simple y extendida.
 * - `modo: 'rechazar'`: tras recibir la contraseña responde un error FATAL `28P01` y cierra.
 * - A un `SSLRequest` responde `N` (sin SSL) y sigue.
 */

const net = require('net');

const CODIGO_SSL_REQUEST = 80877103;
const CODIGO_GSSENC_REQUEST = 80877104;
const CODIGO_STARTUP_V3 = 196608;

function mensaje(tipo, cuerpo = Buffer.alloc(0)) {
  const cabecera = Buffer.alloc(5);
  cabecera.write(tipo, 0, 'ascii');
  cabecera.writeInt32BE(cuerpo.length + 4, 1);
  return Buffer.concat([cabecera, cuerpo]);
}

function entero32(valor) {
  const buffer = Buffer.alloc(4);
  buffer.writeInt32BE(valor, 0);
  return buffer;
}

function entero16(valor) {
  const buffer = Buffer.alloc(2);
  buffer.writeInt16BE(valor, 0);
  return buffer;
}

const texto = (valor) => Buffer.from(`${valor}\0`, 'utf8');

const PEDIR_CLAVE = mensaje('R', entero32(3));
const AUTENTICADO = mensaje('R', entero32(0));
const LISTO = mensaje('Z', Buffer.from('I'));
const PARSE_COMPLETO = mensaje('1');
const BIND_COMPLETO = mensaje('2');
const SIN_DATOS = mensaje('n');

const DESCRIPCION_FILA = mensaje(
  'T',
  Buffer.concat([
    entero16(1),
    texto('?column?'),
    entero32(0),
    entero16(0),
    entero32(23), // int4
    entero16(4),
    entero32(-1),
    entero16(0),
  ]),
);
const FILA_UNO = mensaje('D', Buffer.concat([entero16(1), entero32(1), Buffer.from('1')]));

function completado(consulta) {
  const verbo = (String(consulta).trim().split(/\s+/)[0] || 'SELECT').toUpperCase();
  return mensaje('C', texto(verbo === 'SELECT' ? 'SELECT 1' : verbo));
}

function errorFatal(codigo, detalle) {
  return mensaje(
    'E',
    Buffer.concat([
      Buffer.from('S'),
      texto('FATAL'),
      Buffer.from('V'),
      texto('FATAL'),
      Buffer.from('C'),
      texto(codigo),
      Buffer.from('M'),
      texto(detalle),
      Buffer.from([0]),
    ]),
  );
}

const esSelect = (consulta) => /^\s*select\b/i.test(String(consulta));

function leerParametrosDeInicio(cuerpo) {
  const parametros = {};
  const partes = cuerpo.toString('utf8').split('\0');
  for (let i = 0; i + 1 < partes.length; i += 2) {
    if (!partes[i]) break;
    parametros[partes[i]] = partes[i + 1];
  }
  return parametros;
}

/**
 * @param {{modo?: 'aceptar'|'rechazar', host?: string}} opciones
 * @returns {Promise<{puerto: number, conexiones: object[], consultas: () => string[],
 *   cerrar: () => Promise<void>}>}
 */
function iniciarPostgresFalso({ modo = 'aceptar', host = '127.0.0.1' } = {}) {
  const conexiones = [];
  const sockets = new Set();

  const servidor = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});

    const conexion = {
      usuario: undefined,
      base: undefined,
      clave: undefined,
      consultas: [],
      ssl: false,
    };
    conexiones.push(conexion);
    let pendiente = Buffer.alloc(0);
    let iniciada = false;
    let extendida = { parse: false, bind: false, describe: false, execute: false, consulta: '' };

    function procesarInicio() {
      if (pendiente.length < 8) return false;
      const largo = pendiente.readInt32BE(0);
      if (pendiente.length < largo) return false;
      const codigo = pendiente.readInt32BE(4);
      const cuerpo = pendiente.subarray(8, largo);
      pendiente = pendiente.subarray(largo);
      if (codigo === CODIGO_SSL_REQUEST || codigo === CODIGO_GSSENC_REQUEST) {
        conexion.ssl = conexion.ssl || codigo === CODIGO_SSL_REQUEST;
        socket.write('N');
        return true;
      }
      if (codigo !== CODIGO_STARTUP_V3) {
        socket.destroy();
        return false;
      }
      const parametros = leerParametrosDeInicio(cuerpo);
      conexion.usuario = parametros.user;
      conexion.base = parametros.database;
      iniciada = true;
      socket.write(PEDIR_CLAVE);
      return true;
    }

    function procesarMensaje() {
      if (pendiente.length < 5) return false;
      const tipo = String.fromCharCode(pendiente[0]);
      const largo = pendiente.readInt32BE(1);
      if (pendiente.length < largo + 1) return false;
      const cuerpo = pendiente.subarray(5, largo + 1);
      pendiente = pendiente.subarray(largo + 1);

      if (tipo === 'p') {
        conexion.clave = cuerpo.toString('utf8').replace(/\0$/, '');
        if (modo === 'rechazar') {
          socket.end(errorFatal('28P01', 'autenticación rechazada por el servidor falso'));
          return false;
        }
        socket.write(Buffer.concat([AUTENTICADO, LISTO]));
      } else if (tipo === 'Q') {
        const consulta = cuerpo.toString('utf8').replace(/\0$/, '');
        conexion.consultas.push(consulta);
        const respuesta = consulta.trim()
          ? esSelect(consulta)
            ? [DESCRIPCION_FILA, FILA_UNO, completado(consulta)]
            : [completado(consulta)]
          : [mensaje('I')];
        socket.write(Buffer.concat([...respuesta, LISTO]));
      } else if (tipo === 'P') {
        const partes = cuerpo.toString('utf8').split('\0');
        extendida.parse = true;
        extendida.consulta = partes[1];
        conexion.consultas.push(partes[1]);
      } else if (tipo === 'B') {
        extendida.bind = true;
      } else if (tipo === 'D') {
        extendida.describe = true;
      } else if (tipo === 'E') {
        extendida.execute = true;
      } else if (tipo === 'S') {
        const select = esSelect(extendida.consulta);
        const respuesta = [];
        if (extendida.parse) respuesta.push(PARSE_COMPLETO);
        if (extendida.bind) respuesta.push(BIND_COMPLETO);
        if (extendida.describe) respuesta.push(select ? DESCRIPCION_FILA : SIN_DATOS);
        if (extendida.execute) {
          if (select) respuesta.push(FILA_UNO);
          respuesta.push(completado(extendida.consulta));
        }
        respuesta.push(LISTO);
        socket.write(Buffer.concat(respuesta));
        extendida = {
          parse: false,
          bind: false,
          describe: false,
          execute: false,
          consulta: extendida.consulta,
        };
      } else if (tipo === 'X') {
        socket.end();
        return false;
      }
      return true;
    }

    socket.on('data', (datos) => {
      pendiente = Buffer.concat([pendiente, datos]);
      let seguir = true;
      while (seguir && pendiente.length) {
        seguir = iniciada ? procesarMensaje() : procesarInicio();
      }
    });
  });

  return new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(0, host, () => {
      resolve({
        host,
        puerto: servidor.address().port,
        conexiones,
        /** Todas las consultas recibidas, en orden. */
        consultas: () => conexiones.flatMap((conexion) => conexion.consultas),
        cerrar: () =>
          new Promise((fin) => {
            for (const socket of sockets) socket.destroy();
            servidor.close(() => fin());
          }),
      });
    });
  });
}

module.exports = { iniciarPostgresFalso };
