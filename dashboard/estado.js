window.ESTADO = {
  proyecto: {
    nombre: "Comparador de precios entre comercios/supermercados",
    fecha: "2026-12-09",
    demoDay: "",
    fuentesUsadas: "repo (rama chore/e2e-buscar-comparar-precios, sin cambios locales de código), GitHub PRs (gh, PR #1 a #15), hus/, informes/VEREDICTO-*.md, docs/cambios/, Jira KAN (leído hoy, estados y vínculos). Sin Confluence",
    equipo: []
  },
  hus: [
    {
      id: "HU-01", titulo: "Actualizar precios diariamente mediante scraping",
      estado: "Hecho",
      claveJira: "KAN-1", urlJira: "https://grupo4aifirst.atlassian.net/browse/KAN-1",
      pr: { numero: 3, url: "https://github.com/pabloosoriodev/proyectogrupo4/pull/3", estado: "fusionado" },
      veredicto: "verde",
      noVerificado: 3
    },
    {
      id: "HU-02", titulo: "Reconocer el mismo producto por nombre similar",
      estado: "Hecho",
      claveJira: "KAN-2", urlJira: "https://grupo4aifirst.atlassian.net/browse/KAN-2",
      pr: { numero: 6, url: "https://github.com/pabloosoriodev/proyectogrupo4/pull/6", estado: "fusionado" },
      veredicto: "verde",
      noVerificado: 3
    },
    {
      id: "HU-03", titulo: "Buscar productos",
      estado: "Hecho",
      claveJira: "KAN-3", urlJira: "https://grupo4aifirst.atlassian.net/browse/KAN-3",
      pr: { numero: 9, url: "https://github.com/pabloosoriodev/proyectogrupo4/pull/9", estado: "fusionado" },
      veredicto: "verde",
      noVerificado: 4
    },
    {
      id: "HU-04", titulo: "Comparar precios de un producto entre comercios",
      estado: "Hecho",
      claveJira: "KAN-4", urlJira: "https://grupo4aifirst.atlassian.net/browse/KAN-4",
      pr: { numero: 12, url: "https://github.com/pabloosoriodev/proyectogrupo4/pull/12", estado: "fusionado" },
      veredicto: "verde",
      noVerificado: 4
    }
  ],
  errores: [],
  cambios: [
    { id: "CAMBIO-01", titulo: "Comercios Wong, Plaza Vea y Metro; Perú y soles; precio regular y de oferta", decision: "ahora", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/docs/cambios/CAMBIO-01-analisis-impacto.md" },
    { id: "CAMBIO-02", titulo: "Entorno de desarrollo también en AWS", decision: "ahora", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/docs/cambios/CAMBIO-02-entorno-dev-aws.md" }
  ],
  funcionaHoy: [
    { texto: "Los precios de Wong, Plaza Vea y Metro se capturan de sus webs reales (1.412 precios en la última prueba local, 3 comercios en verde y 0 fallidos). Solo en local: aún no hay nada desplegado en AWS", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-04.md" },
    { texto: "Los productos iguales de distintos comercios se agrupan por nombre similar, marca y tamaño (955 productos agrupados, 263 en dos o más comercios)", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/pull/6" },
    { texto: "Se pueden buscar productos por nombre, marca o categoría, sin registrarse, con filtros y paginación", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/pull/9" },
    { texto: "Se puede ver el precio de un producto en cada comercio, ordenado del más barato al más caro, con oferta, fecha y enlace al comercio", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/pull/12" },
    { texto: "Buscar un producto y abrir su comparación de precios funciona de punta a punta en un navegador real (Chromium) contra la app local con datos reales", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-E2E-BUSCAR-COMPARAR.md" }
  ],
  rubrica: [
    { criterio: "1 · Especificación", autoevaluacion: null, evidencia: [
      { texto: "PRD (reglas de negocio y registro de cambios)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/PRD.md" },
      { texto: "Historias de usuario HU-01 a HU-04", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/hus" },
      { texto: "Contratos observables de cada unidad", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/contratos" },
      { texto: "CAMBIO-01: análisis de impacto", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/docs/cambios/CAMBIO-01-analisis-impacto.md" },
      { texto: "CAMBIO-02: entorno de desarrollo en AWS", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/docs/cambios/CAMBIO-02-entorno-dev-aws.md" }
    ] },
    { criterio: "2 · Arquitectura y decisiones", autoevaluacion: null, evidencia: [
      { texto: "TECH-DESIGN", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/TECH-DESIGN.md" },
      { texto: "12 ADRs", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/adrs" },
      { texto: "Contrato de la API (openapi.yaml)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/openapi.yaml" },
      { texto: "Plan de despliegue", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/DEPLOY-PLAN.md" },
      { texto: "Informe de seguridad", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/SECURITY-REPORT.md" },
      { texto: "Diagrama de componentes", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/docs/diagramas/componentes.html" },
      { texto: "Diagrama del modelo de datos", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/docs/diagramas/modelo-datos.html" },
      { texto: "Diagrama del scraping diario", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/docs/diagramas/scraping-diario.html" }
    ] },
    { criterio: "3 · Construcción con agentes", autoevaluacion: null, evidencia: [
      { texto: "Reglas del proyecto y propiedad de rutas por rol (CLAUDE.md)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/CLAUDE.md" },
      { texto: "Encargos al DEV y al TESTER", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/encargos" },
      { texto: "Informes del DEV y del TESTER", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/informes" },
      { texto: "Skills del equipo (roles, contrato y veredicto)", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/.agents/skills" }
    ] },
    { criterio: "4 · Evidencia y calidad", autoevaluacion: null, evidencia: [
      { texto: "Veredicto de HU-01", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-01.md" },
      { texto: "Veredicto de HU-02", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-02.md" },
      { texto: "Veredicto de HU-03", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-03.md" },
      { texto: "Veredicto de HU-04 (con la reverificación sobre main y con datos reales)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-04.md" },
      { texto: "Veredictos de DEPLOY-01 (entregas 1 y 2)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-DEPLOY-01-E2.md" },
      { texto: "Veredicto del E2E de buscar y comparar precios (PR #15 fusionado)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-E2E-BUSCAR-COMPARAR.md" }
    ] }
  ],
  huecos: [
    { texto: "No hay CI: el lint y las pruebas se verificaron en un clon limpio de main con Node 22, no en un pipeline (no existe .github/workflows). El humano aceptó esa evidencia (opción A, 2026-12-09)", criterio: "C4", dueno: "", fecha: "" },
    { texto: "Nada está desplegado en AWS. La entrega 3 de DEPLOY-01 (conexión TLS a RDS con el bundle de certificados) está construida y con veredicto verde (401/401, commit d485608) en la rama remota feature/deploy-01-entrega-3, pero sin PR ni merge en main (KAN-7 DEPLOY-01 sigue «En curso» en Jira), así que main aún no la incluye; sin ella la conexión real a RDS fallaría", criterio: "C2", dueno: "", fecha: "" },
    { texto: "Las cuatro HUs están «Finalizada» en Jira (KAN-1 a KAN-4) y fusionadas en main, pero cada veredicto de HU conserva NO VERIFICADO (3, 3, 4 y 4: AWS desplegado, webs reales, rendimiento, `down` de migraciones). Los de HU-03 y HU-04 mencionan el navegador real, que el E2E del PR #15 cubrió solo en parte (sigue sin ejecutarse en un pipeline de CI)", criterio: "C4", dueno: "", fecha: "" },
    { texto: "El ADR-0006 aún dice que la búsqueda reutiliza el índice de la agrupación y SPRINT0 conserva los DoD 18 a 20 del maquetado estático, que HU-03 reemplazó", criterio: "C2", dueno: "", fecha: "" },
    { texto: "El PRD no registra las variantes de producto (criterio 8 de HU-02) ni el cambio a un entorno de desarrollo en AWS", criterio: "C1", dueno: "", fecha: "" }
  ],
  dejoFuera: []
};
