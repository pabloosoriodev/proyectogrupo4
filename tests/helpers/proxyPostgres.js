'use strict';

/**
 * Proxy TCP de PostgreSQL (protocolo v3, sin SSL) entre un comando del DEV y la base local. No
 * importa código del DEV: observa el tráfico desde afuera.
 *
 * - **Guarda de seguridad:** solo deja pasar conexiones a `basePermitida` (por defecto
 *   `comparador_test`). Cualquier otra base (por ejemplo `comparador_dev`) se corta antes de llegar
 *   al servidor y queda en `rechazadas`.
 * - Registra el texto de cada sentencia que manda el cliente (`Q` y `P`) en `sentencias`.
 * - `antesDeEnviar({ texto, conexion })` (opcional, async) se llama antes de reenviar cada sentencia.
 *   Si devuelve una promesa, la sentencia espera a que se resuelva (sirve para pausar antes de un
 *   `COMMIT` y mirar `pg_locks`).
 * - `cortarEnTransaccionTrasEscritura`: después de la primera sentencia de escritura
 *   (`INSERT`/`UPDATE`/`DELETE`) cuya respuesta deja la sesión **dentro de una transacción**
 *   (`ReadyForQuery` con estado `T`), corta las dos puntas. El servidor ve que el cliente se fue y
 *   deshace la transacción abierta (caso RG7).
 *
 * Cada conexión expone `puertoLocalHaciaServidor`: el `client_port` con el que el servidor la ve en
 * `pg_stat_activity`.
 */

const net = require('net');
const { HOST_LOCAL } = require('../fixtures/red');
const { BASE_DE_PRUEBAS } = require('../fixtures/hu01/contratoHu01');

const CODIGO_SSL_REQUEST = 80877103;
const ESCRITURA = /\b(insert|update|delete)\b/i;

function textoDeSentencia(tipo, cuerpo) {
  if (tipo === 'Q') return cuerpo.toString('utf8').replace(/\0$/, '');
  if (tipo === 'P') return cuerpo.toString('utf8').split('\0')[1] || '';
  return null;
}

/**
 * @param {{hostServidor: string, puertoServidor: number, basePermitida?: string,
 *   antesDeEnviar?: Function, cortarEnTransaccionTrasEscritura?: boolean}} opciones
 */
function iniciarProxyPostgres({
  hostServidor,
  puertoServidor,
  basePermitida = BASE_DE_PRUEBAS,
  antesDeEnviar,
  cortarEnTransaccionTrasEscritura = false,
}) {
  const sentencias = [];
  const rechazadas = [];
  const conexiones = [];
  const sockets = new Set();
  let cortes = 0;

  const servidor = net.createServer((cliente) => {
    sockets.add(cliente);
    const conexion = { base: null, usuario: null, puertoLocalHaciaServidor: null, cortada: false };
    conexiones.push(conexion);
    const haciaServidor = net.connect({ host: hostServidor, port: puertoServidor });
    sockets.add(haciaServidor);
    haciaServidor.once('connect', () => {
      conexion.puertoLocalHaciaServidor = haciaServidor.localPort;
    });

    const cerrarTodo = () => {
      cliente.destroy();
      haciaServidor.destroy();
    };
    cliente.on('error', cerrarTodo);
    haciaServidor.on('error', cerrarTodo);
    cliente.on('close', () => haciaServidor.destroy());
    haciaServidor.on('close', () => cliente.destroy());

    let escrituraPendiente = false;
    haciaServidor.on('data', (trozo) => {
      cliente.write(trozo);
      if (!escrituraPendiente) return;
      // ReadyForQuery: 'Z', largo 5, estado ('I' fuera de transacción, 'T' dentro, 'E' con error).
      for (let i = trozo.indexOf(0x5a); i !== -1; i = trozo.indexOf(0x5a, i + 1)) {
        if (i + 5 < trozo.length && trozo.readInt32BE(i + 1) === 5) {
          const estado = String.fromCharCode(trozo[i + 5]);
          escrituraPendiente = false;
          if (estado === 'T') {
            conexion.cortada = true;
            cortes += 1;
            cerrarTodo();
          }
          return;
        }
      }
    });

    let pendiente = Buffer.alloc(0);
    let esperandoInicio = true;
    let cadena = Promise.resolve();

    function reenviar(mensaje) {
      if (!haciaServidor.destroyed) haciaServidor.write(mensaje);
    }

    async function procesarMensaje(tipo, mensaje, cuerpo) {
      const texto = textoDeSentencia(tipo, cuerpo);
      if (texto !== null) {
        sentencias.push({ texto, conexion });
        if (antesDeEnviar) await antesDeEnviar({ texto, conexion });
        if (
          cortarEnTransaccionTrasEscritura &&
          cortes === 0 &&
          ESCRITURA.test(texto) &&
          !/^\s*select\b/i.test(texto) // un SELECT … FOR UPDATE no es una escritura
        ) {
          escrituraPendiente = true;
        }
      }
      reenviar(mensaje);
    }

    cliente.on('data', (trozo) => {
      pendiente = Buffer.concat([pendiente, trozo]);
      for (;;) {
        if (esperandoInicio) {
          if (pendiente.length < 8) return;
          const largo = pendiente.readInt32BE(0);
          if (pendiente.length < largo) return;
          const mensaje = pendiente.subarray(0, largo);
          pendiente = pendiente.subarray(largo);
          if (mensaje.readInt32BE(4) === CODIGO_SSL_REQUEST) {
            // Sin SSL en local (DB_SSL=false): se responde "no" y se espera el StartupMessage.
            cliente.write('N');
            continue;
          }
          const partes = mensaje.subarray(8).toString('utf8').split('\0');
          const parametros = {};
          for (let i = 0; i + 1 < partes.length; i += 2) {
            if (partes[i]) parametros[partes[i]] = partes[i + 1];
          }
          conexion.base = parametros.database || parametros.user;
          conexion.usuario = parametros.user;
          if (conexion.base !== basePermitida) {
            rechazadas.push(conexion.base);
            cerrarTodo();
            return;
          }
          esperandoInicio = false;
          const copia = Buffer.from(mensaje);
          cadena = cadena.then(() => reenviar(copia));
          continue;
        }
        if (pendiente.length < 5) return;
        const tipo = String.fromCharCode(pendiente[0]);
        const largo = pendiente.readInt32BE(1);
        if (pendiente.length < largo + 1) return;
        const mensaje = Buffer.from(pendiente.subarray(0, largo + 1));
        pendiente = pendiente.subarray(largo + 1);
        const cuerpo = mensaje.subarray(5);
        cadena = cadena.then(() => procesarMensaje(tipo, mensaje, cuerpo));
      }
    });
  });

  return new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(0, HOST_LOCAL, () => {
      resolve({
        host: HOST_LOCAL,
        puerto: servidor.address().port,
        sentencias,
        rechazadas,
        conexiones,
        cortes: () => cortes,
        cerrar: () =>
          new Promise((fin) => {
            for (const socket of sockets) socket.destroy();
            servidor.close(() => fin());
          }),
      });
    });
  });
}

module.exports = { iniciarProxyPostgres };
