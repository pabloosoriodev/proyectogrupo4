'use strict';

/**
 * Nombres y valores tomados textualmente de `contratos/CONTRATO-DEPLOY-02.md` (v2, Aprobado),
 * secciones A, B y C ("Nombres que no se negocian").
 */

const ARCHIVO_SCRIPT = 'db/setup-aws.sql';
const USUARIOS = Object.freeze({
  api: 'comparador_api',
  scraper: 'comparador_scraper',
  migraciones: 'comparador_migraciones',
});
const VARIABLES_CONTRASENA = Object.freeze({
  api: 'api_password',
  scraper: 'scraper_password',
  migraciones: 'migraciones_password',
});
const VARIABLE_BASE = 'db_name';
const BASE_POR_DEFECTO = 'comparador_dev';
const CODIGO_SIN_PERMISO = '42501';
const TABLA_MIGRACIONES = 'pgmigrations';
const MIGRACIONES_EXISTENTES = 5;

/** Mensaje de variable faltante (A2): `Falta la contrasena: ejecuta psql con -v <variable>=<valor>`. */
const mensajeFalta = (variable) => `Falta la contrasena: ejecuta psql con -v ${variable}=`;

module.exports = {
  ARCHIVO_SCRIPT,
  USUARIOS,
  VARIABLES_CONTRASENA,
  VARIABLE_BASE,
  BASE_POR_DEFECTO,
  CODIGO_SIN_PERMISO,
  TABLA_MIGRACIONES,
  MIGRACIONES_EXISTENTES,
  mensajeFalta,
};
