window.ESTADO = {
  proyecto: {
    nombre: "Comparador de precios entre comercios/supermercados",
    fecha: "2026-12-10",
    demoDay: "2026-12-10",
    fuentesUsadas: "repo (rama main en GitHub, d85a3b4), GitHub PRs #1–#46 (gh: 45 fusionados y el #45 cerrado sin fusionar, reemplazado por el #46), informes/VEREDICTO-*.md (21), Jira KAN (KAN-1 a KAN-4, KAN-7, KAN-8; todas Finalizada), docs/cambios/CAMBIO-01 a 03, AWS en solo lectura (stack comparador-dev, logs del scraper, API de dev, Parameter Store, programador y límites de Lambda)",
    equipo: [
      { nombre: "Aguilar Espinoza, Guillermo", presenta: true },
      { nombre: "Osorio Sarmiento, Pablo", presenta: true },
      { nombre: "Sulca Talavera, William", presenta: true }
    ]
  },
  hus: [
    {
      id: "HU-01", titulo: "Actualizar precios diariamente mediante scraping",
      estado: "Hecho",
      claveJira: "KAN-1", urlJira: "https://grupo4aifirst.atlassian.net/browse/KAN-1",
      pr: { numero: 3, url: "https://github.com/pabloosoriodev/proyectogrupo4/pull/3", estado: "fusionado" },
      veredicto: "verde",
      noVerificado: 1
    },
    {
      id: "HU-02", titulo: "Reconocer el mismo producto por nombre similar (v5)",
      estado: "Hecho",
      claveJira: "KAN-2", urlJira: "https://grupo4aifirst.atlassian.net/browse/KAN-2",
      pr: { numero: 24, url: "https://github.com/pabloosoriodev/proyectogrupo4/pull/24", estado: "fusionado" },
      veredicto: "verde",
      noVerificado: 1,
      bloqueadaPor: ["HU-01"]
    },
    {
      id: "HU-03", titulo: "Buscar productos",
      estado: "Hecho",
      claveJira: "KAN-3", urlJira: "https://grupo4aifirst.atlassian.net/browse/KAN-3",
      pr: { numero: 9, url: "https://github.com/pabloosoriodev/proyectogrupo4/pull/9", estado: "fusionado" },
      veredicto: "verde",
      noVerificado: 0,
      bloqueadaPor: ["HU-01"]
    },
    {
      id: "HU-04", titulo: "Comparar precios de un producto entre comercios",
      estado: "Hecho",
      claveJira: "KAN-4", urlJira: "https://grupo4aifirst.atlassian.net/browse/KAN-4",
      pr: { numero: 12, url: "https://github.com/pabloosoriodev/proyectogrupo4/pull/12", estado: "fusionado" },
      veredicto: "verde",
      noVerificado: 0,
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
    { texto: "El entorno de desarrollo está desplegado en AWS (stack comparador-dev, región us-east-2, 22 recursos): la API responde y llega a la base de datos con conexión cifrada y usuarios de permisos mínimos", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-DEPLOY-DEV-PASO5.md" },
    { texto: "En AWS, el scraping real cargó 886 productos de Wong (298), Plaza Vea (300) y Metro (288), sin errores y con la cola de fallos vacía", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-DEPLOY-DEV-PASO6.md" },
    { texto: "El usuario busca un producto por nombre, marca o modelo y ve los resultados en soles; la API de dev devuelve, por ejemplo, 217 resultados para «leche», 20 por página", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-03.md" },
    { texto: "El usuario compara el precio de un producto entre los comercios y ve cuál es el más barato, con la fecha de captura de cada precio", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-04.md" },
    { texto: "El recorrido completo buscar → comparar funciona en un navegador real contra la API real de dev (prueba E2E, 6 de 6 corridas)", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/TESTER-VERIFICACION-POSTERIOR.md" },
    { texto: "Las búsquedas y la comparación responden rápido: el 95 % de las peticiones tarda menos de 0,4 s (búsqueda) y 0,6 s (precios), sin contar la conexión", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-VERIFICACION-POSTERIOR.md" },
    { texto: "El mismo producto de distintos comercios queda agrupado, sin mezclar tamaños, sabores ni versiones (por ejemplo, la torta de 6 y la de 10 porciones van aparte)", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-02-V5.md" },
    { texto: "Los productos de Plaza Vea se agrupan con los de Wong y Metro: 39 productos comparan precio entre Plaza Vea y otro comercio (antes 18), y en 75 grupos revisados con varios comercios no hubo ninguna mezcla errónea", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-CALIDAD-AGRUPACION.md" },
    { texto: "Los precios de oferta y regular que guardamos coinciden con los que muestra cada web: 9 de 9 productos con oferta revisados en un navegador (3 por comercio)", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-01.md" },
    { texto: "La API de desarrollo atiende tráfico normal sin errores (579 de 579 respuestas correctas con 8 usuarios, el 95 % en menos de 0,2 s) y protege la base de datos: limita cuántas peticiones atiende a la vez y la base soporta 30 conexiones simultáneas con margen", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-03.md" },
    { texto: "El scraper respeta el límite de 2 peticiones por segundo y las reglas de robots.txt de Wong en una corrida real (11 peticiones, ninguna bloqueada ni fuera de las reglas del sitio)", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-VERIFICACION-HU01-HU02.md" },
    { texto: "Si un comercio falla, el error se registra con su motivo y no se pierde: la cola de fallos se probó en AWS por sus dos caminos (el scraper publica el fallo, y un mensaje que no se puede procesar llega a la cola de fallos tras 3 reintentos)", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-01.md" },
    { texto: "El scraping corre solo cada día a las 06:00 (hora de Lima) en el entorno de desarrollo: hoy se ejecutó solo a esa hora y cargó 898 productos (Plaza Vea 300, Metro 299, Wong 299) sin errores y con la cola de fallos vacía", evidencia: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-01.md" }
  ],
  rubrica: [
    { criterio: "1 · Especificación", autoevaluacion: null, evidencia: [
      { texto: "PRD (reglas de negocio y registro de cambios)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/PRD.md" },
      { texto: "Historias de usuario HU-01 a HU-04", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/hus" },
      { texto: "Historias y tareas en Jira (KAN)", url: "https://grupo4aifirst.atlassian.net/issues?jql=project%20%3D%20KAN%20ORDER%20BY%20key%20ASC" },
      { texto: "Contratos observables por unidad (HU-01 a HU-04, DEPLOY-01, DEPLOY-02)", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/contratos" },
      { texto: "Pedidos de cambio CAMBIO-01 a CAMBIO-03", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/docs/cambios" }
    ] },
    { criterio: "2 · Arquitectura y decisiones", autoevaluacion: null, evidencia: [
      { texto: "Technical Design Document", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/TECH-DESIGN.md" },
      { texto: "ADRs 0001–0012", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/adrs" },
      { texto: "Contrato de la API (openapi.yaml)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/openapi.yaml" },
      { texto: "Diagramas de arquitectura", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/docs/diagramas" },
      { texto: "Plan de despliegue, gates y registro de ejecución a dev", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/DEPLOY-PLAN.md" },
      { texto: "Security pass", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/SECURITY-REPORT.md" }
    ] },
    { criterio: "3 · Construcción con agentes", autoevaluacion: null, evidencia: [
      { texto: "Plan y DoD del Sprint 0", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/SPRINT0.md" },
      { texto: "Mapa de propiedad de rutas por rol (CLAUDE.md)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/CLAUDE.md" },
      { texto: "Encargos del LEAD a TESTER y DEV", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/encargos" },
      { texto: "Informes de entrega de TESTER y DEV", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/informes" },
      { texto: "PRs #1 a #46 (45 fusionados; el #45 se cerró y lo reemplazó el #46)", url: "https://github.com/pabloosoriodev/proyectogrupo4/pulls?q=is%3Apr" }
    ] },
    { criterio: "4 · Evidencia y calidad", autoevaluacion: null, evidencia: [
      { texto: "21 veredictos del LEAD con evidencia por punto", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/informes" },
      { texto: "Calidad de la agrupación medida con datos reales (precisión y recall, antes y después del diccionario de envases)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-CALIDAD-AGRUPACION.md" },
      { texto: "Registro de los NO VERIFICADO aceptados por el humano, con riesgo residual y qué los cerraría", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-ACEPTACION-NO-VERIFICADOS.md" },
      { texto: "Despliegue a dev en 6 pasos, con smoke tests y scraping real en AWS", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-DEPLOY-DEV-PASO6.md" },
      { texto: "Verificación posterior de los NO VERIFICADO de HU-01 a HU-04 (E2E, p95, conexiones, migración, Docker)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-VERIFICACION-POSTERIOR.md" },
      { texto: "Veredicto HU-02 v5 (integración 466/466 y verificación con datos reales)", url: "https://github.com/pabloosoriodev/proyectogrupo4/blob/main/informes/VEREDICTO-HU-02-V5.md" },
      { texto: "Pruebas de caja negra (unitarias, integración y E2E)", url: "https://github.com/pabloosoriodev/proyectogrupo4/tree/main/tests" }
    ] }
  ],
  huecos: [
    { texto: "Solo está desplegado el entorno dev (stack comparador-dev); no hay despliegue a producción", criterio: "C4", dueno: "", fecha: "" },
    { texto: "La reserva de concurrencia de la Lambda de productos en dev es de 10 en AWS: una ráfaga de más de 10 peticiones simultáneas recibe 503 (con 20 usuarios sin pausa y 7.195 peticiones, 205 respondieron 503). El cambio a 30 ya está fusionado en main (PR #43) pero no está desplegado: AWS sigue con 10 (consultado hoy). La reserva de prod sigue en 10 y se verá más adelante junto con sus gates", criterio: "C4", dueno: "", fecha: "" },
    { texto: "La cuota de Lambda de la cuenta es de 1000 ejecuciones concurrentes (era de 10; consultada en AWS hoy), con 976 sin reservar tras las reservas de dev", criterio: "C4", dueno: "", fecha: "" },
    { texto: "Gates abiertos para prod: CORS sin localhost (SEC-07; hoy el CORS apunta a localhost también en la configuración de prod), revisión humana de ADR-0003 (base expuesta a internet, SEC-01) y etiqueta vX.Y.Z en main (hoy no hay ninguna)", criterio: "C2", dueno: "", fecha: "" },
    { texto: "NO VERIFICADO de HU-01 #2, aceptado por el humano: el límite de peticiones y robots.txt está verificado contra Wong desde una IP local (11 peticiones, máximo 2 por segundo, ningún bloqueo); siguen sin verificar la Lambda, Plaza Vea, Metro y un 429 o 403 real", criterio: "C4", dueno: "", fecha: "" },
    { texto: "HU-02 #2, hallazgo abierto: db:reagrupar lee todas las publicaciones sin bloqueo; si el scraper confirma datos entre su lectura y su aplicación, el mismo producto queda en dos grupos y no se comparan sus precios (probado: 6 de 7 casos pasan y 1 falla, sin cuelgues ni deadlock). La mitigación vigente es no ejecutarlo mientras el scraper trabaja; falta la decisión del humano entre mantenerla y documentarla, o corregir el código y el contrato", criterio: "C4", dueno: "", fecha: "" },
    { texto: "Wong da 485 productos desde una IP local y 298 o 299 desde la Lambda en AWS con las mismas 5 búsquedas; no se ha explicado la diferencia", criterio: "C4", dueno: "", fecha: "" },
    { texto: "Sin diccionario de marcas, algún producto sin marca en la web usa el comercio como marca (por ejemplo «Wong»); quedan unos 15 productos de Plaza Vea que difieren en una palabra de su equivalente en Wong o Metro y no se agruparon, para no arriesgar mezclas", criterio: "C4", dueno: "", fecha: "" },
    { texto: "Desde la red donde se midió, ~10 % de las conexiones a API Gateway esperan 10 s (dos IP no responden); conviene probar la demo desde otra red", criterio: "C4", dueno: "", fecha: "" },
    { texto: "Plaza Vea respondió HTTP 500 a la búsqueda «azúcar» el 2026-12-10 en una corrida local (quedó en la cola de errores local); la corrida en AWS no tuvo errores", criterio: "C4", dueno: "", fecha: "" },
    { texto: "No hay pipeline de CI: las pruebas se corren a mano (no existe la carpeta .github)", criterio: "C4", dueno: "", fecha: "" },
    { texto: "El programador del scraping (06:00 Lima) está activo en dev y la base de datos de dev está encendida, así que ambos generan costo mientras no se decida detenerlos", criterio: "C2", dueno: "", fecha: "" },
    { texto: "Punto abierto 1 del PRD (filtro por distancia en km) sin resolver", criterio: "C1", dueno: "", fecha: "" },
    { texto: "No existen AGENTS.md ni docs/puertas.md en main", criterio: "C2", dueno: "", fecha: "" },
    { texto: "La rama chore/entrega-demo-day (otra máquina) toca .agents/**, skills-lock.json y dashboard/estado.js, rutas solo del LEAD o humano", criterio: "C3", dueno: "", fecha: "" }
  ],
  dejoFuera: []
};
