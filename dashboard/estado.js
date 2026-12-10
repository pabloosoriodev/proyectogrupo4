window.ESTADO = {
  proyecto: {
    nombre: "Comparador de precios entre comercios/supermercados",
    fecha: "2026-12-10",
    demoDay: "",
    fuentesUsadas: "repo (rama main en GitHub, 16d4d12), GitHub PRs #1–#25 (gh), informes/VEREDICTO-*.md, Jira KAN (KAN-1 a KAN-4, KAN-7, KAN-8), docs/cambios/CAMBIO-01 a 03",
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
      id: "HU-02", titulo: "Reconocer el mismo producto por nombre similar (v5)",
      estado: "Hecho",
      claveJira: "KAN-2", urlJira: "https://grupo4aifirst.atlassian.net/browse/KAN-2",
      pr: { numero: 24, url: "https://github.com/pabloosoriodev/proyectogrupo4/pull/24", estado: "fusionado" },
      veredicto: "verde",
      noVerificado: 3,
      bloqueadaPor: ["HU-01"]
    },
    {
      id: "HU-03", titulo: "Buscar productos",
      estado: "Hecho",
      claveJira: "KAN-3", urlJira: "https://grupo4aifirst.atlassian.net/browse/KAN-3",
      pr: { numero: 9, url: "https://github.com/pabloosoriodev/proyectogrupo4/pull/9", estado: "fusionado" },
      veredicto: "verde",
      noVerificado: 4,
      bloqueadaPor: ["HU-01"]
    },
    {
      id: "HU-04", titulo: "Comparar precios de un producto entre comercios",
      estado: "Hecho",
      claveJira: "KAN-4", urlJira: "https://grupo4aifirst.atlassian.net/browse/KAN-4",
      pr: { numero: 12, url: "https://github.com/pabloosoriodev/proyectogrupo4/pull/12", estado: "fusionado" },
      veredicto: "verde",
      noVerificado: 4,
      bloqueadaPor: ["HU-02", "HU-03"]
    }
  ],
  errores: [],
  cambios: [
    { id: "CAMBIO-01", titulo: "Comercios Wong, Plaza Vea y Metro; Perú y soles; precio regular y de oferta", decision: "ahora", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/docs/cambios/CAMBIO-01-analisis-impacto.md" },
    { id: "CAMBIO-02", titulo: "Entorno de desarrollo también en AWS (stack comparador-dev)", decision: "ahora", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/docs/cambios/CAMBIO-02-entorno-dev-aws.md" },
    { id: "CAMBIO-03", titulo: "Preparación del primer despliegue a dev y perfil dmc-deploy-dev", decision: "ahora", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/docs/cambios/CAMBIO-03-primer-despliegue-dev.md" }
  ],
  funcionaHoy: [
    { texto: "Se obtienen los precios de Wong, Plaza Vea y Metro desde sus webs (en local), con reintentos y cola de errores si una web falla", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-01.md" },
    { texto: "El mismo producto de distintos comercios queda agrupado, sin mezclar tamaños, sabores ni versiones (por ejemplo, la torta de 6 y la de 10 porciones van aparte)", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-02-V5.md" },
    { texto: "Los grupos ya guardados se pueden rehacer con la regla nueva (npm run db:reagrupar) sin detener la web", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/pull/25" },
    { texto: "El usuario busca un producto por nombre, marca o modelo y ve los resultados en soles", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-03.md" },
    { texto: "El usuario compara el precio de un producto entre los comercios y ve cuál es el más barato", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-04.md" },
    { texto: "El recorrido completo buscar → comparar funciona en un navegador real (prueba E2E)", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-E2E-BUSCAR-COMPARAR.md" },
    { texto: "La infraestructura de AWS está lista para desplegar (plantilla válida, conexión cifrada a la base, usuarios con permisos mínimos), aún sin desplegar", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-DEPLOY-01-E3.md" }
  ],
  rubrica: [
    { criterio: "1 · Especificación", autoevaluacion: null, evidencia: [
      { texto: "PRD v1.2 (reglas de negocio y registro de cambios)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/PRD.md" },
      { texto: "Historias de usuario HU-01 a HU-04", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/hus" },
      { texto: "Historias y tareas en Jira (KAN)", url: "https://grupo4aifirst.atlassian.net/issues?jql=project%20%3D%20KAN%20ORDER%20BY%20key%20ASC" },
      { texto: "Contratos observables por unidad (HU-01 a HU-04, DEPLOY-01, DEPLOY-02)", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/contratos" },
      { texto: "Pedidos de cambio CAMBIO-01 a CAMBIO-03", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/docs/cambios" }
    ] },
    { criterio: "2 · Arquitectura y decisiones", autoevaluacion: null, evidencia: [
      { texto: "Technical Design Document", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/TECH-DESIGN.md" },
      { texto: "ADRs 0001–0012 (ADR-0005 enmendado por HU-02 v5)", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/adrs" },
      { texto: "Contrato de la API (openapi.yaml)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/openapi.yaml" },
      { texto: "Diagramas de arquitectura", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/docs/diagramas" },
      { texto: "Plan de despliegue y gates", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/DEPLOY-PLAN.md" },
      { texto: "Security pass", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/SECURITY-REPORT.md" }
    ] },
    { criterio: "3 · Construcción con agentes", autoevaluacion: null, evidencia: [
      { texto: "Plan y DoD del Sprint 0", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/SPRINT0.md" },
      { texto: "Mapa de propiedad de rutas por rol (CLAUDE.md)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/CLAUDE.md" },
      { texto: "Encargos del LEAD a TESTER y DEV", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/encargos" },
      { texto: "Informes de entrega de TESTER y DEV", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/informes" },
      { texto: "PRs #1 a #25 (todos fusionados)", url: "https://github.com/pabloosoriodev/proyectogrupo4/pulls?q=is%3Apr" }
    ] },
    { criterio: "4 · Evidencia y calidad", autoevaluacion: null, evidencia: [
      { texto: "12 veredictos en verde con evidencia por punto", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/informes" },
      { texto: "Veredicto HU-02 v5 (integración 466/466 y verificación con datos reales)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-02-V5.md" },
      { texto: "Pruebas de caja negra (unitarias, integración y E2E)", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/tests" }
    ] }
  ],
  huecos: [
    { texto: "No hay nada desplegado en AWS: todo lo que depende de AWS real sigue NO VERIFICADO (aceptado por el humano). El gate G-D (permisos de escritura del perfil) está parcial", criterio: "C4", dueno: "", fecha: "" },
    { texto: "Los NO VERIFICADO de HU-01 a HU-04 están aceptados por el humano, pero no comprobados (AWS, navegador real, rendimiento p95)", criterio: "C4", dueno: "", fecha: "" },
    { texto: "La prueba E2E no se volvió a correr después de HU-02 v5 (falta el navegador de Playwright en esta máquina)", criterio: "C4", dueno: "", fecha: "" },
    { texto: "El modo Docker de las pruebas de DEPLOY-02 no se verificó después del cambio a psql nativo", criterio: "C4", dueno: "", fecha: "" },
    { texto: "No hay pipeline de CI: las pruebas se corren a mano", criterio: "C4", dueno: "", fecha: "" },
    { texto: "Plaza Vea respondió HTTP 500 a la búsqueda «azúcar» el 2026-12-10 (quedó en la cola de errores)", criterio: "C4", dueno: "", fecha: "" },
    { texto: "Punto abierto 1 del PRD (filtro por distancia en km) sin resolver", criterio: "C1", dueno: "", fecha: "" },
    { texto: "No existen AGENTS.md ni docs/puertas.md en main", criterio: "C2", dueno: "", fecha: "" },
    { texto: "La rama chore/entrega-demo-day (otra máquina) toca .agents/** y skills-lock.json, rutas solo del LEAD o humano", criterio: "C3", dueno: "", fecha: "" }
  ],
  dejoFuera: []
};
