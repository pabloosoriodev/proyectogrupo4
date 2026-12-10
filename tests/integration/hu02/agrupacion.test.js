'use strict';

/**
 * Contrato HU-02, comportamientos G (agrupación), V (variantes), E (resto vacío o con contenido)
 * y P1 (un precio por comercio: las dos filas siguen). Cada caso corre `npm run scrape:local`
 * con webs VTEX falsas y se observa en `publicacion` y `producto_grupo`.
 */

const {
  SLUG_A,
  prod,
  catalogoDe,
  exigirBaseHu02,
  contextoDeSuite,
  ejecutarBien,
  agruparPar,
  esperarMismoGrupo,
  esperarGruposDistintos,
} = require('../../helpers/escenarioHu02');
const {
  partirDeBaseLimpiaHu02,
  publicacionesConGrupo,
  contarGrupos,
  insertarGrupos,
  similitud,
} = require('../../helpers/baseHu02');

jest.setTimeout(180000);

const COCA = 'Coca Cola';

describe('[HU-02] agrupación', () => {
  const ctx = contextoDeSuite();

  beforeAll(exigirBaseHu02);
  beforeEach(partirDeBaseLimpiaHu02);
  afterEach(ctx.cerrarTodo);

  describe('[G] agrupación', () => {
    test('[G1] "Coca Cola 1.5L" y "Gaseosa Coca-Cola 1,5 L" (umbral 0.6, "gaseosa" genérico) → mismo grupo y un solo producto_grupo', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Coca Cola 1.5L', marca: 'Coca Cola' },
        { nombre: 'Gaseosa Coca-Cola 1,5 L', marca: 'Coca-Cola' },
      );

      esperarMismoGrupo(a, b);
      expect(await contarGrupos()).toBe(1);
    });

    test('[G2] mismos nombres con tamaños distintos (1.5L y 500 ml) → grupos distintos de 1500 ml y 500 ml', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Coca Cola 1.5L', marca: COCA },
        { nombre: 'Coca Cola 500 ml', marca: COCA },
      );

      esperarGruposDistintos(a, b);
      expect(await contarGrupos()).toBe(2);
      expect([a.tamano_valor, a.tamano_unidad]).toEqual([1500, 'ml']);
      expect([b.tamano_valor, b.tamano_unidad]).toEqual([500, 'ml']);
    });

    test('[G3] marcas distintas (Costeño y Paisana, 1 kg) → grupos distintos', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Arroz Costeño 1 kg', marca: 'Costeño' },
        { nombre: 'Arroz Paisana 1 kg', marca: 'Paisana' },
      );

      esperarGruposDistintos(a, b);
      expect(await contarGrupos()).toBe(2);
    });

    test.each([
      [
        'marcas distintas',
        { nombre: 'Gaseosa Fresca 1 L', marca: 'Marca Uno' },
        { nombre: 'Gaseosa Fresca 1 L', marca: 'Marca Dos' },
      ],
      [
        'tamaños distintos',
        { nombre: 'Gaseosa Fresca 1 L', marca: 'Marca Uno' },
        { nombre: 'Gaseosa Fresca 2 L', marca: 'Marca Uno' },
      ],
    ])('[G4] con UMBRAL_SIMILITUD = 0 y %s siguen en grupos distintos', async (_caso, a, b) => {
      const resultado = await agruparPar(ctx, a, b, { umbral: 0 });

      esperarGruposDistintos(resultado.a, resultado.b);
    });

    test('[G5] producto sin ningún grupo con su marca y tamaño → se crea un producto_grupo nuevo y la publicación apunta a él', async () => {
      const escenario = await ctx.preparar({
        comercios: [{ clave: 'wong', catalogo: catalogoDe(prod('Arroz Costeño 1 kg', 'Costeño')) }],
      });
      await ejecutarBien(escenario);

      const [fila] = await publicacionesConGrupo(SLUG_A);
      expect(fila.grupo_id).not.toBeNull();
      expect(await contarGrupos()).toBe(1);
    });

    test('[G6] grupo recién creado: marca, tamaño, multiplo, variantes, resto_normalizado y nombre_display = nombre_original', async () => {
      const escenario = await ctx.preparar({
        comercios: [
          {
            clave: 'wong',
            catalogo: catalogoDe(
              prod('Arroz Costeño Extra 1 kg', 'Costeño'),
              prod('Gaseosa Coca-Cola Zero Pack 6 x 330 ml', 'Coca-Cola'),
            ),
          },
        ],
      });
      await ejecutarBien(escenario);

      const filas = await publicacionesConGrupo(SLUG_A);
      const arroz = filas.find(({ nombre_original: n }) => n === 'Arroz Costeño Extra 1 kg');
      const pack = filas.find(
        ({ nombre_original: n }) => n === 'Gaseosa Coca-Cola Zero Pack 6 x 330 ml',
      );
      expect(arroz).toMatchObject({
        nombre_display: 'Arroz Costeño Extra 1 kg',
        marca_normalizada: 'costeno',
        tamano_valor: 1000,
        tamano_unidad: 'g',
        multiplo: 1,
        variantes: '',
        resto_normalizado: 'arroz extra',
      });
      expect(pack).toMatchObject({
        nombre_display: 'Gaseosa Coca-Cola Zero Pack 6 x 330 ml',
        marca_normalizada: 'coca cola',
        tamano_valor: 330,
        tamano_unidad: 'ml',
        multiplo: 6,
        variantes: 'azucar=zero',
        resto_normalizado: '',
      });
    });

    test('[G6, decisión 27] nombre_display es el nombre_original de alguna publicación del grupo (el orden de los comercios no está fijado)', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Coca Cola 1.5L', marca: COCA },
        { nombre: 'Gaseosa Coca-Cola 1,5 L', marca: 'Coca-Cola' },
      );

      esperarMismoGrupo(a, b);
      expect(b.nombre_display).toBe(a.nombre_display);
      expect([a.nombre_original, b.nombre_original]).toContain(a.nombre_display);
    });

    test('[G7] dos publicaciones del mismo comercio (url distintas) del mismo producto → mismo grupo y las dos filas se conservan', async () => {
      const escenario = await ctx.preparar({
        comercios: [
          {
            clave: 'wong',
            catalogo: catalogoDe(prod('Coca Cola 1.5L', COCA), prod('Coca Cola 1,5 L', COCA)),
          },
        ],
      });
      await ejecutarBien(escenario);

      const filas = await publicacionesConGrupo(SLUG_A);
      expect(filas).toHaveLength(2);
      expect(new Set(filas.map(({ url }) => url)).size).toBe(2);
      esperarMismoGrupo(filas[0], filas[1]);
    });

    test('[G8] dos grupos candidatos con la misma similitud máxima → gana el de menor id', async () => {
      const grupo = (nombreDisplay) => ({
        nombreDisplay,
        marca: 'costeno',
        tamanoValor: 1000,
        tamanoUnidad: 'g',
        resto: 'arroz extra',
      });
      const [menor, mayor] = await insertarGrupos([
        grupo('Arroz Costeño Extra 1 kg (a)'),
        grupo('Arroz Costeño Extra 1 kg (b)'),
      ]);
      expect(BigInt(menor)).toBeLessThan(BigInt(mayor));
      const escenario = await ctx.preparar({
        comercios: [
          { clave: 'wong', catalogo: catalogoDe(prod('Arroz Costeño Extra 1 kg', 'Costeño')) },
        ],
      });
      await ejecutarBien(escenario);

      const [fila] = await publicacionesConGrupo(SLUG_A);
      expect(String(fila.grupo_id)).toBe(menor);
    });

    // v5: G9 pide restos con las mismas palabras y números (sección S). El par de la v4
    // ("Galleta" contra "Galletas") ya no cumple la regla 28 y se reemplazó.
    test('[G9] sin marca (brand vacío y sin marca inferible), mismo tamaño, mismas palabras y similitud > umbral → marca nula y mismo grupo', async () => {
      const nombreA = 'Galleta Soda Clasica 200 g';
      const nombreB = 'Galleta Clasica Soda 200 g';
      expect(await similitud('galleta soda clasica', 'galleta clasica soda')).toBeGreaterThan(0.6);

      const { a, b } = await agruparPar(ctx, { nombre: nombreA }, { nombre: nombreB });

      expect(a.marca_normalizada).toBeNull();
      expect(b.marca_normalizada).toBeNull();
      esperarMismoGrupo(a, b);
    });

    test('[G9b] un producto sin marca y otro con marca, mismo tamaño y nombres casi iguales → grupos distintos', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Galleta Soda Clasica 200 g' },
        { nombre: 'Galleta Soda Clasica 200 g', marca: 'Field' },
      );

      esperarGruposDistintos(a, b);
    });

    // v5: igual que G9, el par de la v4 ("Mayonesa" contra "Mayonesas") se reemplazó.
    test('[G9c] misma marca, sin tamaño reconocible, mismas palabras y similitud > umbral → tamaño nulo y mismo grupo', async () => {
      expect(await similitud('mayonesa clasica', 'clasica mayonesa')).toBeGreaterThan(0.6);

      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Mayonesa Clasica', marca: 'Alacena' },
        { nombre: 'Clasica Mayonesa', marca: 'Alacena' },
      );

      for (const fila of [a, b]) {
        expect(fila.tamano_valor).toBeNull();
        expect(fila.tamano_unidad).toBeNull();
      }
      esperarMismoGrupo(a, b);
    });

    test('[G9d] un producto sin tamaño y otro con tamaño, misma marca → grupos distintos', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Mayonesa Clasica', marca: 'Alacena' },
        { nombre: 'Mayonesa Clasica 500 g', marca: 'Alacena' },
      );

      esperarGruposDistintos(a, b);
    });

    test('[G10] "Coca Cola 330 ml" y "Coca Cola Pack 6 x 330 ml" → grupos distintos; el segundo con 330 ml y multiplo 6', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Coca Cola 330 ml', marca: COCA },
        { nombre: 'Coca Cola Pack 6 x 330 ml', marca: COCA },
      );

      esperarGruposDistintos(a, b);
      expect(a.multiplo).toBe(1);
      expect([b.tamano_valor, b.tamano_unidad, b.multiplo]).toEqual([330, 'ml', 6]);
    });

    test('[G11] multipaquetes de distinta cantidad (6 x 330 ml y 12 x 330 ml) → grupos distintos', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Coca Cola Pack 6 x 330 ml', marca: COCA },
        { nombre: 'Coca Cola Pack 12 x 330 ml', marca: COCA },
      );

      esperarGruposDistintos(a, b);
    });

    test('[G12] mismo multipaquete escrito distinto ("Pack 6 x 330 ml" y "x6 330 ml") → mismo grupo', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Coca Cola Pack 6 x 330 ml', marca: COCA },
        { nombre: 'Gaseosa Coca-Cola x6 330 ml', marca: 'Coca-Cola' },
      );

      esperarMismoGrupo(a, b);
      expect(a.multiplo).toBe(6);
    });
  });

  describe('[V] variantes', () => {
    test.each([
      [
        'V1 Zero contra sin variante',
        { nombre: 'Coca Cola 1.5L', marca: COCA },
        { nombre: 'Coca Cola Zero 1.5L', marca: COCA },
        ['', 'azucar=zero'],
      ],
      [
        'V3 variantes incompatibles (entera y descremada)',
        { nombre: 'Leche Gloria Entera 1L', marca: 'Gloria' },
        { nombre: 'Leche Gloria Descremada 1L', marca: 'Gloria' },
        ['tipo=entera', 'tipo=descremada'],
      ],
      [
        'V7 variante en uno solo ("Sin Azúcar")',
        { nombre: 'Coca Cola 1.5L', marca: COCA },
        { nombre: 'Coca Cola Sin Azúcar 1.5L', marca: COCA },
        ['', 'azucar=zero'],
      ],
      [
        'V8 dimensión distinta (lata y botella)',
        { nombre: 'Coca Cola Zero Lata 330 ml', marca: COCA },
        { nombre: 'Coca Cola Zero Botella 330 ml', marca: COCA },
        ['azucar=zero|presentacion=lata', 'azucar=zero|presentacion=botella'],
      ],
    ])(
      '[%s] → grupos distintos con la clave de variantes esperada',
      async (_caso, a, b, claves) => {
        const resultado = await agruparPar(ctx, a, b);

        esperarGruposDistintos(resultado.a, resultado.b);
        expect([resultado.a.variantes, resultado.b.variantes]).toEqual(claves);
      },
    );

    test.each([
      [
        'V2 misma variante',
        { nombre: 'Coca Cola Zero 1.5L', marca: COCA },
        { nombre: 'Gaseosa Coca-Cola Zero 1,5 L', marca: 'Coca-Cola' },
      ],
      [
        'V4 sinónimos (zero y cero)',
        { nombre: 'Coca Cola Zero 1.5L', marca: COCA },
        { nombre: 'Coca Cola Cero 1.5L', marca: COCA },
      ],
      [
        'V5 variante en otra posición',
        { nombre: 'Leche Gloria Entera 1L', marca: 'Gloria' },
        { nombre: 'Gloria Leche Entera 1 L', marca: 'Gloria' },
      ],
    ])('[%s] → mismo grupo', async (_caso, a, b) => {
      const resultado = await agruparPar(ctx, a, b);

      esperarMismoGrupo(resultado.a, resultado.b);
    });

    test('[V6] variantes incompatibles de V3 con UMBRAL_SIMILITUD = 0 → siguen en grupos distintos', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Leche Gloria Entera 1L', marca: 'Gloria' },
        { nombre: 'Leche Gloria Descremada 1L', marca: 'Gloria' },
        { umbral: 0 },
      );

      esperarGruposDistintos(a, b);
    });
  });

  describe('[E] resto del nombre vacío o con contenido', () => {
    test('[E1] ambos restos vacíos y con marca → mismo grupo', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Coca Cola 1.5L', marca: COCA },
        { nombre: 'Gaseosa Coca-Cola 1,5 L', marca: 'Coca-Cola' },
      );

      expect([a.resto_normalizado, b.resto_normalizado]).toEqual(['', '']);
      esperarMismoGrupo(a, b);
    });

    test('[E2] ambos restos vacíos y sin marca ("Gaseosa 1.5L" y "Bebida 1.5L") → grupos distintos', async () => {
      const { a, b } = await agruparPar(ctx, { nombre: 'Gaseosa 1.5L' }, { nombre: 'Bebida 1.5L' });

      expect(a.marca_normalizada).toBeNull();
      esperarGruposDistintos(a, b);
    });

    test('[E3] uno con resto vacío y otro con contenido ("retornable") → grupos distintos', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Coca Cola 1.5L', marca: COCA },
        { nombre: 'Coca Cola Retornable 1.5L', marca: COCA },
      );

      esperarGruposDistintos(a, b);
    });

    test('[E4] ambos con contenido y similares (similitud 1) → mismo grupo', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Arroz Costeño Extra 1 kg', marca: 'Costeño' },
        { nombre: 'Arroz Extra Costeño 1 kg', marca: 'Costeño' },
      );

      esperarMismoGrupo(a, b);
    });

    test('[E5] la similitud de "arroz extra" y "arroz superior" es ≈ 0.29 con pg_trgm', async () => {
      const valor = await similitud('arroz extra', 'arroz superior');

      // Si no coincide con el contrato no se ajusta: se pregunta al LEAD (encargo, punto 4).
      expect(valor).toBeGreaterThan(0.24);
      expect(valor).toBeLessThan(0.34);
    });

    test('[E5] ambos con contenido y distintos (similitud ≈ 0.29) con UMBRAL_SIMILITUD = 0.6 → grupos distintos', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Arroz Costeño Extra 1 kg', marca: 'Costeño' },
        { nombre: 'Arroz Costeño Superior 1 kg', marca: 'Costeño' },
      );

      esperarGruposDistintos(a, b);
    });

    test('[E6] el resto vacío no decide solo: "Coca Cola 1.5L" y "Coca Cola Zero 1.5L" → grupos distintos', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Coca Cola 1.5L', marca: COCA },
        { nombre: 'Coca Cola Zero 1.5L', marca: COCA },
      );

      expect([a.resto_normalizado, b.resto_normalizado]).toEqual(['', '']);
      esperarGruposDistintos(a, b);
    });
  });

  describe('[P1] un precio por comercio: las dos filas siguen', () => {
    test('Wong con dos publicaciones del mismo grupo (6.00 sin oferta y 7.00 con oferta 5.50) → las dos filas siguen con el mismo grupo_id y sus precios', async () => {
      const escenario = await ctx.preparar({
        comercios: [
          {
            clave: 'wong',
            catalogo: catalogoDe(
              prod('Coca Cola 1.5L', COCA, { listPrice: 6, price: 6 }),
              prod('Coca Cola 1,5 L', COCA, { listPrice: 7, price: 5.5 }),
            ),
          },
        ],
      });
      await ejecutarBien(escenario);

      const filas = await publicacionesConGrupo(SLUG_A);
      expect(filas).toHaveLength(2);
      esperarMismoGrupo(filas[0], filas[1]);
      const porNombre = Object.fromEntries(filas.map((fila) => [fila.nombre_original, fila]));
      expect(porNombre['Coca Cola 1.5L']).toMatchObject({
        precio_regular: '6.00',
        precio_oferta: null,
      });
      expect(porNombre['Coca Cola 1,5 L']).toMatchObject({
        precio_regular: '7.00',
        precio_oferta: '5.50',
      });
    });
  });
});
