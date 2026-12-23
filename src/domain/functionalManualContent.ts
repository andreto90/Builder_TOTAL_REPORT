export type ManualDiagramId = 'wizard-flow' | 'architecture' | 'excel-anatomy';

export type ManualPartId = 'functional' | 'design-engineering';

export interface ManualPartMeta {
  id: ManualPartId;
  code: string;
  label: string;
  title: string;
  description: string;
}

export interface ManualFigure {
  id: string;
  figureNumber: string;
  title: string;
  caption: string;
  src: string;
  moduleTag: string;
}

export interface ManualTable {
  title?: string;
  headers: string[];
  rows: string[][];
}

export interface ManualCallout {
  tone: 'info' | 'success' | 'warning';
  title: string;
  body: string;
}

export interface ManualSubsection {
  title: string;
  paragraphs?: string[];
  bullets?: Array<{ lead?: string; text: string }>;
  table?: ManualTable;
  callout?: ManualCallout;
  figure?: ManualFigure;
  diagramId?: ManualDiagramId;
}

export interface ManualChapter {
  id: string;
  part: ManualPartId;
  number: string;
  shortTitle: string;
  title: string;
  summary: string;
  audience: string;
  subsections: ManualSubsection[];
}

export interface ManualDocumentMetadata {
  productName: string;
  documentTitle: string;
  documentSubtitle: string;
  version: string;
  editionDate: string;
  scopeSummary: string;
  stats: Array<{ label: string; value: string; detail: string }>;
}

export const MANUAL_PARTS: Record<ManualPartId, ManualPartMeta> = {
  functional: {
    id: 'functional',
    code: 'PARTE I',
    label: 'Manual Funcional del Producto',
    title: 'Parte I — Manual Funcional y Guía Operativa del Producto',
    description:
      'Explicación amplia y detallada del funcionamiento integral de TÓTAL REPORT®, su catálogo, el Asistente para Construcción de Tipos de Salidas, la interpretación normativa TOTALiA®, el editor visual tipo Power Query, la exportación ejecutiva, el gobierno de versiones y el diagnóstico operativo.',
  },
  'design-engineering': {
    id: 'design-engineering',
    code: 'PARTE II',
    label: 'Principios de Diseño UX y Buenas Prácticas de Desarrollo',
    title: 'Parte II — Anexo Independiente: Principios de Diseño UI/UX y Buenas Prácticas de Desarrollo',
    description:
      'Apartado técnico-metodológico independiente del manual operativo que documenta los criterios de diseño visual, ergonomía de experiencia de usuario (UI/UX), arquitectura de software, resiliencia y aseguramiento de calidad aplicados en la construcción de la plataforma.',
  },
};

export const MANUAL_METADATA: ManualDocumentMetadata = {
  productName: 'TÓTAL REPORT® · TOTALiA®',
  documentTitle: 'Manual Funcional, Principio de Diseño y Buenas Prácticas de Desarrollo',
  documentSubtitle:
    'Configurador de Salidas y Entregas Regulatorias — Guía integral del Asistente para Construcción de Tipos de Salidas',
  version: 'Edición 2026 · v2.5',
  editionDate: 'Diciembre 2026',
  scopeSummary:
    'Documento oficial dividido en dos bloques independientes: Parte I (Capítulos 01–06) dedicada íntegramente a la operación funcional detallada del producto y del Asistente para Construcción de Tipos de Salidas; y Parte II (Apartados 07–08) destinada en forma separada a los Principios de Diseño UI/UX y a las Buenas Prácticas de Desarrollo aplicadas.',
  stats: [
    {
      label: 'Módulos funcionales',
      value: '7',
      detail: 'Catálogo, Tipos, Diseñador, Asociaciones, Gobierno, Pruebas y Ayuda',
    },
    {
      label: 'Pasos del asistente',
      value: '4',
      detail: 'Flujo guiado con retorno exacto desde Opciones Avanzadas',
    },
    {
      label: 'Anexos en TOTALiA®',
      value: 'Hasta 20',
      detail: 'Carga multidocumento con progreso real y conciliación normativa',
    },
    {
      label: 'Bloques documentales',
      value: '2 partes',
      detail: 'Manual Funcional (01–06) + Anexo Diseño UX y Desarrollo (07–08)',
    },
  ],
};

export const MANUAL_DIAGRAM_META: Record<
  ManualDiagramId,
  { figureCode: string; title: string; caption: string }
> = {
  'wizard-flow': {
    figureCode: 'Gráfico 1',
    title: 'Flujo integral del Asistente para Construcción de Tipos de Salidas',
    caption:
      'Recorrido guiado en 4 pasos con doble entrada (TOTALiA® multidocumento o configuración manual), motor de conciliación normativa, mesa interactiva tipo Power Query y continuidad bidireccional con Opciones Avanzadas.',
  },
  'excel-anatomy': {
    figureCode: 'Gráfico 2',
    title: 'Anatomía del Libro Excel Ejecutivo (.xlsx) de Estructura Procesada',
    caption:
      'Estructura multipestaña que preserva todas las hojas técnicas existentes e incorpora al inicio Vista_Previa_Estructura con los datos de prueba visibles en pantalla y la paleta del tema de fondo elegido.',
  },
  architecture: {
    figureCode: 'Gráfico 3',
    title: 'Arquitectura por Capas, Resiliencia y Buenas Prácticas de Desarrollo',
    caption:
      'Separación estricta entre interfaz React, motores puros de dominio TypeScript, transporte streaming NDJSON con reintentos/respaldo y generadores deterministas de artefactos.',
  },
};

export const MANUAL_CHAPTERS: ManualChapter[] = [
  // ===========================================================================
  // PARTE I — MANUAL FUNCIONAL DEL PRODUCTO (CAPÍTULOS 01 A 06)
  // ===========================================================================
  {
    id: 'vision-general',
    part: 'functional',
    number: '01',
    shortTitle: 'Visión general, contexto y módulos',
    title: 'Propósito del Producto, Contexto Global y Mapa Completo de Módulos (A–G)',
    summary:
      'Funcionamiento general de TÓTAL REPORT®, barra de contexto operativo global, perfiles de usuario, catálogo de salidas y responsabilidades de cada módulo.',
    audience: 'Analistas funcionales, implementadores regulatorios y responsables de reporte',
    subsections: [
      {
        title: '1.1 Propósito funcional y regla de desacoplamiento regulatorio',
        paragraphs: [
          'TÓTAL REPORT® es una plataforma empresarial especializada en la configuración, validación, versionado, asociación y simulación de salidas de reporte ante organismos de supervisión financiera (SFC, Supersolidaria, DIAN, SBS, BCRP y otros reguladores de América y Europa). Permite a los equipos funcionales y regulatorios responder a nuevas circulares y anexos técnicos sin programar código por cada reporte.',
          'El producto opera bajo una regla estructural central: el diseño de una salida (columnas, longitudes, delimitadores, codificación, validaciones y secciones) es completamente independiente tanto de los formatos regulatorios a los que se asocia como de los lotes de datos de cada periodo de corte. Gracias a esta separación, una misma salida aprobada puede reutilizarse en múltiples formatos y periodos sin duplicar estructuras.',
        ],
        callout: {
          tone: 'info',
          title: 'Separación operativa clave: Salida Configurada vs. Formato vs. Lote de Corte',
          body: 'Una salida publicada no se edita directamente para proteger la trazabilidad de entregas oficiales. Para ajustar una salida vigente se utiliza "Crear revisión" (generando una nueva versión borrador), mientras que "Variante" deriva una estructura vinculada para otro regulador o modalidad y "Duplicar" crea una copia independiente.',
        },
        figure: {
          id: 'fig-catalogo',
          figureNumber: 'Figura 1',
          title: 'Catálogo Principal de Salidas Configuradas (Módulo A)',
          caption:
            'Vista consolidada del catálogo con indicadores de gobierno, filtros por familia/estado/entidad reguladora, acciones protegidas según estado de publicación y acceso directo al Asistente para Construcción de Tipos de Salidas.',
          src: '/manual/01_catalogo_salidas.png',
          moduleTag: 'Módulo A · Salidas configuradas',
        },
      },
      {
        title: '1.2 Barra de contexto operativo global y roles de usuario',
        paragraphs: [
          'En la parte superior de la aplicación permanece visible una barra de contexto global que gobierna simultáneamente todos los módulos de la sesión. Cualquier cambio en estos selectores actualiza al instante la vigencia evaluada, los lotes disponibles y las acciones permitidas:',
        ],
        bullets: [
          {
            lead: 'Periodo de corte:',
            text: 'Define la periodicidad (Mensual, Semanal, Bimestral, Trimestral, Semestral o Anual) y la fecha exacta de corte que se inyecta en nombres dinámicos de archivo, registros de cabecera y evaluación de lotes compatibles.',
          },
          {
            lead: 'Ambiente operativo (QA / Producción):',
            text: 'Distingue pruebas controladas en QA frente a configuraciones con reglas estrictas de gobierno y entrega en Producción.',
          },
          {
            lead: 'Entidad reportante:',
            text: 'Identifica la institución financiera supervisada activa y filtra formatos, catálogos y lotes pertenecientes a dicha entidad.',
          },
          {
            lead: 'Perfil / Rol activo:',
            text: 'Controla las atribuciones disponibles en pantalla según el rol seleccionado: Implementador técnico/regulatorio (diseña borradores y pruebas), Responsable del formato (revisa y asocia), Aprobador/Gobierno (aprueba y publica versiones inmutables), Administrador de ambiente y Operador de reporte (simula y descarga entregas).',
          },
        ],
      },
      {
        title: '1.3 Funcionamiento detallado del Catálogo (Módulo A) y Mapa de Módulos A–G',
        paragraphs: [
          'Desde el Módulo A (Salidas configuradas) el usuario consulta todas las salidas del inventario mediante búsqueda libre por nombre, código o regulador, combinada con filtros por Tipo de Archivo (CSV, TXT, XML, AVRO, XBRL, PDF, XLSX), Estado (Borrador, En revisión, Aprobada, Publicada) y Entidad Supervisora. Antes de crear una salida nueva, dispone del botón "Buscar salidas similares y reutilizables" para evitar duplicidades.',
        ],
        table: {
          title: 'Mapa funcional de los 7 módulos integrados de TÓTAL REPORT®',
          headers: ['Módulo', 'Nombre', 'Qué permite hacer el usuario paso a paso'],
          rows: [
            [
              'A',
              'Salidas configuradas',
              'Consultar el catálogo, filtrar por familia/estado/regulador, abrir el Asistente de creación, consultar versiones publicadas en solo lectura, crear revisiones controladas, derivar variantes, duplicar, exportar respaldo JSON o descargar manuales.',
            ],
            [
              'B',
              'Tipos de salida',
              'Explorar la ficha técnica de cada familia física soportada (CSV delimitado, TXT posicional de ancho fijo, XML con esquema XSD, Apache AVRO, instancia XBRL 2.1, PDF documental y XLSX regulatorio), sus reglas de empaquetado y compatibilidades.',
            ],
            [
              'C',
              'Diseñador de salidas',
              'Configuración avanzada en 7 pasos: identidad, parámetros físicos, mapeo de orígenes de datos y constantes, diagramador visual de secciones y posiciones, reglas de validación DAQUE, comparación normativa lado a lado y empaquetado final.',
            ],
            [
              'D',
              'Formatos y asociaciones',
              'Vincular salidas aprobadas o publicadas a uno o varios formatos regulatorios y modalidades de transmisión (Inicial, Corrección, Reemplazo), garantizando unicidad de vigencia sin duplicar definiciones de columnas.',
            ],
            [
              'E',
              'Versiones y publicación',
              'Gestionar el ciclo de vida formal (Borrador → En revisión → Aprobada → Publicada), auditar cambios entre versiones y revisar alertas de cambios normativos detectadas por TOTALiA®.',
            ],
            [
              'F',
              'Pruebas y generación',
              'Ejecutar simulaciones sobre el periodo y entidad activos, revisar diagnósticos técnicos y de calidad DAQUE, previsualizar el archivo resultante y descargar los artefactos físicos generados.',
            ],
            [
              'G',
              'Ayuda',
              'Consultar este manual interactivo con buscador, gráficos explicativos y capturas reales ampliables, así como descargar las ediciones oficiales en PDF (.pdf) y Word (.docx).',
            ],
          ],
        },
      },
    ],
  },
  {
    id: 'asistente-paso1',
    part: 'functional',
    number: '02',
    shortTitle: 'Asistente: Paso 1 y TOTALiA®',
    title: 'Asistente para Construcción de Tipos de Salidas — Paso 1 e Interpretación TOTALiA®',
    summary:
      'Guía operativa del flujo guiado en 4 pasos, carga multidocumento de hasta 20 anexos normativos, barras de progreso, suficiencia documental, conciliación de coherencia y modo manual.',
    audience: 'Analistas funcionales, especialistas en normatividad e implementadores',
    subsections: [
      {
        title: '2.1 Recorrido completo del Asistente en 4 pasos',
        paragraphs: [
          'Al pulsar "Crear nueva salida" en el catálogo principal se abre el Asistente para Construcción de Tipos de Salidas. Su finalidad es guiar al usuario desde el anexo normativo (o desde cero) hasta un borrador listo y verificado en cuatro pasos secuenciales: (1) Definición inicial, (2) Estructura y vista previa interactiva, (3) Asociar formatos y (4) Revisión y creación.',
          'Durante todo el proceso el asistente valida los avances, ofrece tooltips explicativos, conserva la sesión activa incluso si el usuario decide pasar temporalmente a Opciones Avanzadas y permite exportar la estructura procesada en cualquier momento desde los Pasos 2 y 4.',
        ],
        diagramId: 'wizard-flow',
      },
      {
        title: '2.2 Operación del Modo Con anexo normativo (TOTALiA®)',
        paragraphs: [
          'Al elegir el modo "Con anexo normativo (TOTALiA®)", la pantalla presenta deliberadamente solo los controles necesarios para cargar y contextualizar la documentación regulatoria, evitando saturar al usuario con formularios prematuros antes de ejecutar la interpretación.',
        ],
        bullets: [
          {
            lead: '1. Carga multidocumento de hasta 20 archivos:',
            text: 'El usuario puede arrastrar o seleccionar simultáneamente hasta 20 documentos en distintos formatos (PDF, XLSX, XLS, CSV, TXT, DOCX, XML, JSON o imágenes). Cada archivo se clasifica con un rol documental específico —Anexo técnico, Circular / Resolución normativa, Instructivo de diligenciamiento, Diccionario de datos o Archivo de muestra— para que TOTALiA® pondere correctamente cada fuente.',
          },
          {
            lead: '2. Notas y aclaraciones escritas opcionales:',
            text: 'Mediante el campo de contexto escrito el usuario puede precisar criterios operativos adicionales que complementen los documentos adjuntos (por ejemplo, aclarar el separador esperado, indicar qué hoja del Excel contiene la tabla oficial o señalar exclusiones de un borrador normativo).',
          },
          {
            lead: '3. Barras de progreso reales al subir y al analizar:',
            text: 'Al adjuntar archivos se muestra el avance real de carga por documento y por lote. Al pulsar "Analizar con TOTALiA®", una barra de progreso activa informa en tiempo real cada etapa del procesamiento (preparación del paquete, lectura documental, interpretación normativa, validación de coherencia y construcción de propuesta) evitando bloqueos o errores de desconexión inesperados.',
          },
          {
            lead: '4. Evaluación explícita de suficiencia documental:',
            text: 'Si los documentos cargados no contienen información suficiente para determinar columnas, tipos de dato, longitudes o formato físico, TOTALiA® no inventa campos ficticios: presenta un diagnóstico claro dividido en "Evidencias encontradas" y "Información faltante requerida" para que el usuario complete el paquete documental o continúe de forma consciente.',
          },
          {
            lead: '5. Conciliación estricta entre análisis normativo y estructura propuesta:',
            text: 'Antes de habilitar la vista preliminar, el motor concilia lo interpretado en los documentos (tipo de salida esperado por el ente de control: CSV, TXT posicional, XML, XLSX, XBRL, AVRO o PDF; codificación UTF-8 o ISO-8859-1; separador; presencia de Cabecera, Detalle y Cierre) con la estructura preliminar de columnas, garantizando plena coherencia documental.',
          },
          {
            lead: '6. Protección contra pérdida de archivos al pulsar Siguiente:',
            text: 'Si el usuario cargó anexos pero intenta avanzar al Paso 2 sin haber ejecutado todavía el análisis, el sistema conserva íntegro el paquete cargado y solicita confirmación explícita, impidiendo que se pierdan los archivos o notas redactadas.',
          },
        ],
        figure: {
          id: 'fig-paso1-totalia',
          figureNumber: 'Figura 2',
          title: 'Asistente Paso 1 — Carga Multidocumento con TOTALiA®',
          caption:
            'Interfaz depurada previa al análisis con selector entre TOTALiA® y configuración manual, área de carga para hasta 20 anexos normativos con clasificación de rol, notas escritas de apoyo e indicador de avance en 4 pasos.',
          src: '/manual/10_asistente_paso1_totalia.png',
          moduleTag: 'Asistente · Paso 1 (TOTALiA®)',
        },
      },
      {
        title: '2.3 Operación del Modo Configuración Manual',
        paragraphs: [
          'Cuando el analista desea construir un tipo de salida directamente sin pasar por interpretación documental, selecciona "Configuración manual". En esta vista define los datos esenciales de partida:',
        ],
        bullets: [
          {
            lead: 'Identificación y código único:',
            text: 'Nombre descriptivo de la salida y código técnico sugerido automáticamente (validado en tiempo real contra el catálogo existente para impedir duplicados).',
          },
          {
            lead: 'Jurisdicción y entidad supervisora:',
            text: 'Selección de país/jurisdicción y organismo receptor (o registro de regulador personalizado cuando aplique).',
          },
          {
            lead: 'Familia técnica inicial y sugerencias de reutilización:',
            text: 'Elección entre CSV, TXT posicional, XML, AVRO, XBRL, PDF o XLSX. En paralelo, el asistente identifica si ya existen salidas similares en el catálogo para proponer su reutilización en lugar de crear una nueva desde cero.',
          },
        ],
      },
    ],
  },
  {
    id: 'editor-power-query',
    part: 'functional',
    number: '03',
    shortTitle: 'Paso 2: Editor visual y fondos',
    title: 'Paso 2 del Asistente — Editor Visual de Estructura tipo Power Query y Selector de Fondo',
    summary:
      'Manual operativo detallado de la mesa interactiva de columnas: cinta de formato en vivo, reordenamiento vertical y horizontal, inspector de propiedades, vista ampliada, 5 temas de fondo y asistencia contextual.',
    audience: 'Analistas funcionales, implementadores y equipos de pruebas',
    subsections: [
      {
        title: '3.1 Cinta superior de configuración técnica en tiempo real',
        paragraphs: [
          'El Paso 2 funciona tanto para estructuras propuestas por TOTALiA® como para salidas creadas manualmente. Su parte superior incorpora una cinta de parámetros técnicos inspirada en el flujo de importación de archivos de Excel Power Query: cada ajuste actualiza de inmediato la tabla de datos de muestra y la salida física serializada.',
        ],
        bullets: [
          {
            lead: 'Formato de salida y Codificación:',
            text: 'Permite alternar la familia técnica (CSV, TXT posicional, XML, AVRO, XBRL, XLSX, PDF) y la codificación de caracteres (UTF-8, UTF-8 con BOM, ISO-8859-1 / Latin-1).',
          },
          {
            lead: 'Separador de columnas / Ancho fijo:',
            text: 'Permite elegir entre punto y coma (;), coma (,), barra vertical (|), tabulación (TAB) o modo Ancho fijo (posicional). En modo Ancho fijo el sistema recalcula automáticamente las posiciones de inicio y fin contiguas cada vez que se reordena o redimensiona una columna.',
          },
          {
            lead: 'Fila de encabezados, Separador decimal, Calificador y Fin de línea:',
            text: 'Controla si el archivo incluye o no línea de encabezados, si los montos usan punto (.) o coma (,) decimal, el calificador de texto (comillas dobles o ninguno) y el salto de línea estándar (CRLF Windows o LF Unix).',
          },
        ],
        figure: {
          id: 'fig-paso2-claro',
          figureNumber: 'Figura 3',
          title: 'Asistente Paso 2 — Organizador Vertical y Tabla Interactiva',
          caption:
            'Panel izquierdo colapsable para ordenar columnas verticalmente y vista tabla derecha con insignias interactivas de tipo de dato (FEC, ABC, 1.2, CAT), franja de calidad, buscador de columnas, botón Fondo, Ampliar y menú Exportar.',
          src: '/manual/11_asistente_paso2_estructura.png',
          moduleTag: 'Asistente · Paso 2 (Vista Tabla)',
        },
      },
      {
        title: '3.2 Organización vertical, arrastre horizontal e inspector de columnas',
        paragraphs: [
          'El editor ofrece dos formas sincronizadas de manipular la estructura del reporte para adaptarse a la preferencia del usuario funcional:',
        ],
        bullets: [
          {
            lead: 'Panel vertical de columnas (izquierda):',
            text: 'Muestra todas las columnas en secuencia vertical con su número correlativo (#01, #02…), nombre, tipo, obligatoriedad y sección (Cabecera, Detalle, Cierre). Se pueden reordenar arrastrando con el mouse (drag-and-drop), pulsando las flechas subir/bajar, añadir nuevas columnas o eliminar campos, y colapsar el panel cuando se desea máximo espacio horizontal.',
          },
          {
            lead: 'Manipulación directa en encabezados de tabla (derecha):',
            text: 'Desde la propia tabla el usuario puede arrastrar encabezados de un lado a otro, mover columnas con las flechas laterales, buscar una columna específica por nombre o pulsar la insignia de tipo (ABC, 123, 1.2, FEC, LOG, CAT) para cambiar el tipo de dato en un clic.',
          },
          {
            lead: 'Semáforo de calidad por columna:',
            text: 'Cada encabezado exhibe una línea superior de estado (verde = completa y lista, ámbar = por revisar, rojo = requiere corrección) y el pie de tabla contabiliza en vivo cuántas columnas están completas y cuántas requieren atención.',
          },
          {
            lead: 'Barra inspectora inferior sincronizada:',
            text: 'Al seleccionar cualquier columna se despliega el inspector para editar sin salir de la tabla su etiqueta legible, nombre técnico, longitud máxima, cantidad de decimales, máscara de formato (ej. YYYYMMDD o 0.00), alineación (izquierda/derecha), carácter de relleno (0 o espacio), obligatoriedad y valor por defecto.',
          },
          {
            lead: 'Filas proporcionales, vista ampliada y sugerencias proactivas:',
            text: 'El selector Auto calcula automáticamente la cantidad de filas de muestra para igualar el alto del listado de columnas (o permite fijar 15, 20 o 25 filas). El botón Ampliar expande el editor a pantalla completa conservando todas las herramientas. Además, tooltips y cintas de sugerencia advierten si falta configurar parámetros o si existe conflicto técnico (por ejemplo, coma decimal combinada con separador coma).',
          },
        ],
        figure: {
          id: 'fig-paso2-oscuro',
          figureNumber: 'Figura 4',
          title: 'Tema Oscuro Técnico e Inspector de Columna Activo',
          caption:
            'Mesa de trabajo configurada con fondo Oscuro técnico mientras el inspector inferior muestra las propiedades editables de la columna seleccionada en tiempo real.',
          src: '/manual/12_asistente_paso2_oscuro.png',
          moduleTag: 'Asistente · Paso 2 (Oscuro técnico + Inspector)',
        },
      },
      {
        title: '3.3 Modos de visualización (Tabla, Archivo crudo, Dividida) y 5 colores de fondo',
        paragraphs: [
          'En la barra superior del previsualizador el usuario puede alternar libremente entre tres vistas sincronizadas: Vista tabla (lectura tabular tipo hoja de cálculo), Archivo crudo (muestra exacta línea por línea con delimitadores resaltados, espacios visibles y regla posicional para ancho fijo) y Vista Dividida (tabla en la mitad superior y archivo crudo serializado en la mitad inferior).',
          'A través del botón Fondo —disponible tanto en la vista estándar como en la vista ampliada— se elige entre cinco colores de superficie de trabajo. La preferencia se recuerda automáticamente en el navegador y se replica también en la hoja principal al exportar a Excel:',
        ],
        table: {
          title: 'Catálogo de temas de color de fondo disponibles en la vista de estructura',
          headers: ['Tema de fondo', 'Color base', 'Cuándo resulta más conveniente'],
          rows: [
            ['Blanco clásico', '#FFFFFF', 'Presentaciones corporativas, validación estándar y máxima nitidez de contraste.'],
            ['Gris pizarra suave', '#EEF2F6', 'Reduce el deslumbramiento en revisiones prolongadas de tablas con muchas columnas.'],
            ['Papel técnico marfil', '#FAF7F0', 'Tono cálido de lectura relajada similar a papel de auditoría financiera.'],
            ['Azul institucional tenue', '#F0F6FC', 'Superficie suave con acento corporativo alineado a TÓTAL REPORT®.'],
            ['Oscuro técnico', '#0F172A', 'Trabajo en ambientes de baja iluminación con cifras y delimitadores de alto contraste.'],
          ],
        },
        figure: {
          id: 'fig-paso2-dividida',
          figureNumber: 'Figura 5',
          title: 'Vista Dividida en Tema Azul Institucional Tenue',
          caption:
            'Comparación simultánea de la grilla de columnas arriba y el archivo físico serializado abajo con delimitadores resaltados en color y codificación activa.',
          src: '/manual/13_asistente_paso2_dividida.png',
          moduleTag: 'Asistente · Paso 2 (Dividida · Azul tenue)',
        },
      },
    ],
  },
  {
    id: 'continuidad-y-cierre',
    part: 'functional',
    number: '04',
    shortTitle: 'Pasos 3–4, Avanzadas y Gobierno',
    title: 'Pasos 3 y 4 del Asistente, Retorno desde Opciones Avanzadas y Ciclo de Gobierno (D–F)',
    summary:
      'Asociación de formatos sin duplicar estructuras, revisión final de preparación, continuidad exacta al abrir Opciones Avanzadas, publicación inmutable y simulación de entregas.',
    audience: 'Implementadores regulatorios, responsables de formato y aprobadores',
    subsections: [
      {
        title: '4.1 Paso 3 (Asociar formatos) y Paso 4 (Revisión y creación)',
        paragraphs: [
          'En el Paso 3 el usuario selecciona uno o varios formatos regulatorios destino compatibles con la entidad y jurisdicción activas, define la modalidad de transmisión (Inicial, Corrección o Reemplazo) y recibe validación inmediata sobre conflictos de vigencia activa. Este paso también puede omitirse temporalmente si primero se desea finalizar la estructura.',
          'En el Paso 4 (Revisión y creación) se presenta la ficha consolidada del borrador antes de guardarlo en el catálogo: identificación, familia física, resumen de columnas y validaciones, lista de verificación de preparación (readiness), trazabilidad documental de TOTALiA® y botón directo para exportar la estructura procesada.',
        ],
        figure: {
          id: 'fig-paso4',
          figureNumber: 'Figura 6',
          title: 'Asistente Paso 4 — Revisión Final, Exportación y Creación de Borrador',
          caption:
            'Panel de confirmación ejecutiva previo a crear la salida con indicadores de preparación, menú de exportación multipestaña y acceso directo para crear borrador o continuar en el Diseñador Avanzado.',
          src: '/manual/14_asistente_paso4_revision.png',
          moduleTag: 'Asistente · Paso 4 (Revisión)',
        },
      },
      {
        title: '4.2 Continuidad bidireccional con Opciones Avanzadas (Diseñador en 7 pasos)',
        paragraphs: [
          'Si durante cualquiera de los cuatro pasos del asistente el usuario necesita afinar reglas complejas —como validaciones cruzadas DAQUE, mapeos detallados contra tablas de origen de datos, fórmulas de transformación, diagramación multipropósito o empaquetado de contenedores—, puede pulsar "Opciones avanzadas".',
          'Al ingresar al Diseñador de Salidas (Módulo C) aparece una barra superior fija que recuerda en qué paso del asistente se encontraba el usuario y ofrece el botón "Volver al asistente". Al regresar, el asistente restaura exactamente el paso previo incorporando los cambios realizados en Opciones Avanzadas, sin perder los archivos subidos en TOTALiA®, los resultados del análisis ni los formatos marcados en el Paso 3.',
        ],
      },
      {
        title: '4.3 Operación posterior en Gobierno, Asociaciones y Pruebas (Módulos D, E y F)',
        bullets: [
          {
            lead: 'Módulo D — Formatos y asociaciones:',
            text: 'Administra la matriz de asociaciones por referencia entre salidas y formatos regulatorios. Permite activar o desactivar asociaciones por ambiente (QA / Producción) y garantiza que no existan dos salidas activas superpuestas para un mismo formato, modalidad y vigencia.',
          },
          {
            lead: 'Módulo E — Versiones, publicación y alertas TOTALiA®:',
            text: 'Ejecuta el flujo de gobierno (Enviar a revisión → Aprobar → Publicar). Una vez publicada, la versión queda bloqueada contra edición directa para respaldo de auditoría; cualquier cambio futuro se tramita como una nueva revisión controlada.',
          },
          {
            lead: 'Módulo F — Pruebas y generación:',
            text: 'Permite seleccionar una salida asociada, ejecutar una corrida de simulación contra el lote de datos del periodo global, revisar cada validación técnica y DAQUE (con estado Aprobado, Advertencia o Bloqueante) y descargar el archivo físico final listo para transmisión.',
          },
        ],
        figure: {
          id: 'fig-asociaciones',
          figureNumber: 'Figura 7',
          title: 'Matriz de Asociaciones y Reutilización por Referencia (Módulo D)',
          caption:
            'Gobierno centralizado que vincula una única salida aprobada con múltiples formatos regulatorios y modalidades sin duplicar columnas ni validaciones.',
          src: '/manual/09_modulo_d_formatos_asociaciones.png',
          moduleTag: 'Módulo D · Asociaciones',
        },
      },
    ],
  },
  {
    id: 'exportacion-excel',
    part: 'functional',
    number: '05',
    shortTitle: 'Exportación y Libro Excel (.xlsx)',
    title: 'Exportación de Estructura Procesada y Diseño del Libro Excel Ejecutivo (.xlsx)',
    summary:
      'Conservación fiel de las columnas, el tema de fondo y los datos de prueba visibles en pantalla dentro de un libro Excel multipestaña formateado, más CSV, JSON, muestra física y ficha HTML.',
    audience: 'Usuarios funcionales, auditores, comités técnicos y equipos de revisión',
    subsections: [
      {
        title: '5.1 Anatomía y uso del Libro Excel Ejecutivo (.xlsx)',
        paragraphs: [
          'Tanto desde el botón Exportar del Paso 2 (y su vista ampliada) como desde el Paso 4 del asistente, el usuario puede descargar la estructura procesada en formato Excel (.xlsx). El archivo conserva íntegramente todas las hojas técnicas existentes del diccionario y agrega como primera pestaña la hoja Vista_Previa_Estructura, reproduciendo exactamente lo que el usuario configuró y visualizó en pantalla.',
        ],
        diagramId: 'excel-anatomy',
        table: {
          title: 'Contenido detallado de cada hoja del Libro Excel de Estructura (.xlsx)',
          headers: ['Hoja del libro', 'Estado', 'Información contenida y presentación'],
          rows: [
            [
              'Vista_Previa_Estructura',
              'Hoja 1 · Principal',
              'Refleja exactamente las columnas visibles y su orden actual, encabezados técnicos en 4 niveles (#/tipo/obligatoriedad, etiqueta funcional, nombre técnico y longitud/máscara), todas las filas de datos de prueba visibles en pantalla, bloque inferior con la muestra física serializada del archivo, autofiltro activo y paleta cromática coherente con el color de Fondo seleccionado.',
            ],
            [
              'Resumen_Salida',
              'Preservada · Formateada',
              'Ficha ejecutiva organizada por bloques temáticos: identificación de la salida, regulador y jurisdicción, parámetros físicos del archivo (familia, separador, codificación, decimal, fin de línea), tema de vista previa aplicado y trazabilidad documental TOTALiA®.',
            ],
            [
              'Diccionario_Campos',
              'Preservada · Formateada',
              'Inventario completo del 100% de los campos definidos en todas las secciones (Cabecera, Detalle, Cierre), indicando orden, tipo, longitud, decimales, posiciones inicio/fin, obligatoriedad resaltada visualmente, origen de evidencia normativa y autofiltro.',
            ],
            [
              'Validaciones',
              'Preservada · Formateada',
              'Listado de reglas técnicas y de negocio con severidad resaltada (Bloqueante en rojo suave, Advertencia en ámbar), condición evaluada y mensaje de diagnóstico. Se incluye automáticamente cuando la salida posee validaciones.',
            ],
            [
              'Pendientes_Normativos',
              'Preservada · Formateada',
              'Consolidado en tono ámbar ejecutivo con todos los aspectos sin sustento completo detectados por TOTALiA® durante la lectura de anexos, su motivo y la acción recomendada. Se incluye cuando existen pendientes abiertos.',
            ],
          ],
        },
      },
      {
        title: '5.2 Otros formatos de exportación disponibles en el asistente',
        bullets: [
          {
            lead: 'Diccionario de campos (.csv):',
            text: 'Exporta el inventario tabular de columnas en UTF-8 con BOM y delimitador punto y coma (;) para abrir de forma limpia en Excel en español preservando tildes y eñes.',
          },
          {
            lead: 'Especificación técnica estructurada (.json):',
            text: 'Genera el contrato íntegro de la salida (metadatos, parámetros físicos, secciones, campos, validaciones y resumen TOTALiA®) para intercambio con herramientas de integración o control de versiones.',
          },
          {
            lead: 'Archivo de muestra física (.csv / .txt / .xml / etc.):',
            text: 'Descarga directamente las filas de prueba serializadas con los parámetros físicos activos (separador, relleno posicional, codificación y salto de línea) para inspeccionar el archivo tal como lo recibirá el ente de control.',
          },
          {
            lead: 'Ficha visual referenciada (.html):',
            text: 'Genera una ficha autocontenida imprimible con el encabezado técnico de la salida, tabla de columnas y muestra de registros lista para comités o aprobaciones por correo.',
          },
        ],
      },
    ],
  },
  {
    id: 'diagnosticos-faq',
    part: 'functional',
    number: '06',
    shortTitle: 'Diagnósticos y preguntas frecuentes',
    title: 'Diagnósticos Operativos, Códigos de Control y Preguntas Frecuentes',
    summary:
      'Guía práctica de resolución de mensajes y códigos de diagnóstico durante la configuración, pruebas y generación de salidas regulatorias.',
    audience: 'Operadores de reporte, mesa de ayuda y responsables de formato',
    subsections: [
      {
        title: '6.1 Referencia de códigos de diagnóstico más frecuentes',
        table: {
          headers: ['Código', 'Causa operativa', 'Efecto en el sistema', 'Cómo resolverlo'],
          rows: [
            [
              'CES-DAT-000',
              'No existe un lote de datos compatible cargado para la entidad y el periodo seleccionados en la barra superior.',
              'Permite diseñar, validar estructura y guardar borrador, pero impide descargar el archivo físico operativo final.',
              'Verifique el periodo/entidad en la barra superior o seleccione un informe con lote disponible en el Paso 3 del Diseñador.',
            ],
            [
              'CES-MAP-001',
              'Uno o más campos obligatorios no tienen asignado un campo origen, constante o fórmula.',
              'Bloquea la aprobación de la validación de configuración.',
              'Ingrese al mapeo de campos en el Diseñador Avanzado y complete el origen o valor por defecto del campo faltante.',
            ],
            [
              'CES-VAL-001',
              'Un valor del lote excede la longitud máxima permitida en caracteres o bytes.',
              'Detiene la serialización para prevenir truncamiento silencioso de identificaciones o saldos.',
              'Revise la longitud especificada en el anexo técnico o depure el registro en la fuente de datos.',
            ],
            [
              'DAQUE-PRE-001',
              'La certificación de calidad de datos (DAQUE) del formato no está vigente para el periodo de corte.',
              'Impide habilitar la entrega oficial en Producción.',
              'Ejecute la validación DAQUE sobre el corte activo desde el Módulo F antes de transmitir.',
            ],
          ],
        },
      },
      {
        title: '6.2 Preguntas frecuentes de operación diaria',
        bullets: [
          {
            lead: '¿Por qué no puedo editar directamente una salida en estado Publicada?',
            text: 'Las salidas publicadas son inmutables para asegurar trazabilidad ante auditorías del ente de control. Pulse "Crear revisión" para generar una nueva versión editable (por ejemplo, v1.4 → v1.5) sin alterar la versión vigente.',
          },
          {
            lead: '¿Qué ocurre si cambio el color de fondo en el Paso 2 y luego exporto a Excel?',
            text: 'La selección del botón Fondo se guarda automáticamente en el navegador y se traslada a la paleta visual de la hoja Vista_Previa_Estructura del libro Excel (.xlsx), manteniendo consistencia entre la pantalla y el documento exportado.',
          },
          {
            lead: '¿Se pierden mis anexos cargados en TOTALiA® si abro Opciones Avanzadas?',
            text: 'No. El asistente guarda una instantánea completa de la sesión (paso actual, paquete documental, estructura y asociaciones) y habilita el botón "Volver al asistente" en la barra superior para retomar exactamente en el mismo punto.',
          },
          {
            lead: '¿Qué debo hacer si TOTALiA® indica que falta información en los documentos?',
            text: 'Revise el detalle de evidencias encontradas y faltantes que muestra el asistente, adjunte el anexo técnico o diccionario faltante (hasta 20 archivos en total) o agregue notas aclaratorias escritas y vuelva a ejecutar el análisis.',
          },
        ],
      },
    ],
  },

  // ===========================================================================
  // PARTE II — ANEXO INDEPENDIENTE: PRINCIPIOS DE DISEÑO UX Y BUENAS PRÁCTICAS
  // ===========================================================================
  {
    id: 'diseno-ux',
    part: 'design-engineering',
    number: '07',
    shortTitle: 'Anexo A · Principios de Diseño UX',
    title: 'Anexo Independiente A — Principios de Diseño Visual y Experiencia de Usuario (UI / UX)',
    summary:
      'Apartado dedicado exclusivamente a los principios de diseño, jerarquía visual, usabilidad, ergonomía y accesibilidad considerados en la construcción de TÓTAL REPORT®.',
    audience: 'Dirección de producto, diseño UX/UI y comités de experiencia de usuario',
    subsections: [
      {
        title: '7.1 Enfoque general de diseño aplicado al producto',
        paragraphs: [
          'Este apartado, independiente del manual operativo de la Parte I, documenta los criterios de diseño visual y experiencia de usuario que guiaron la construcción de toda la interfaz —con especial énfasis en el Asistente para Construcción de Tipos de Salidas y el editor visual de estructura— para entregar una herramienta sobria, clara y orientada a analistas financieros y regulatorios.',
        ],
        callout: {
          tone: 'info',
          title: 'Criterio rector de experiencia de usuario',
          body: 'Cada pantalla prioriza claridad operativa, previsibilidad y confort en jornadas prolongadas: mostrar únicamente la información pertinente en cada etapa, permitir manipulación directa sin menús ocultos y asegurar lectura inequívoca de cifras, tipos de dato y delimitadores.',
        },
      },
      {
        title: '7.2 Principios de Diseño UI / UX cumplidos y su aplicación concreta',
        table: {
          title: 'Matriz de criterios de Diseño Visual y Experiencia de Usuario (UI / UX)',
          headers: ['Principio de Diseño / UX', 'Qué se tuvo en cuenta y cómo se implementó', 'Valor directo para el usuario'],
          rows: [
            [
              'Estética institucional sobria (regla 60-30-10)',
              'Paleta corporativa en azul marino (#0F1F38), acento técnico controlado (#1E4E8C) y neutros pizarra; superficies planas con bordes finos de 1 px sin sombras excesivas, tarjetas anidadas ni ornamentos decorativos.',
              'Interfaz profesional de banca y cumplimiento, serena y libre de fatiga visual.',
            ],
            [
              'Divulgación progresiva y reducción de ruido',
              'Antes de analizar con TOTALiA® el Paso 1 muestra solo los insumos requeridos; el inspector de columna aparece al seleccionar un campo y el modo Ampliar se abre bajo demanda.',
              'Disminuye la carga cognitiva y acelera el recorrido sin sacrificar potencia técnica.',
            ],
            [
              'Manipulación directa inspirada en Excel Power Query',
              'Cinta superior viva de formato/separador/codificación, reordenamiento vertical y horizontal por arrastre, cambio de tipo directo en encabezado (ABC, 123, 1.2, FEC, LOG, CAT) y vista dividida simultánea.',
              'Curva de aprendizaje mínima para usuarios funcionales acostumbrados a herramientas de datos.',
            ],
            [
              'Ergonomía visual, 5 temas de fondo y contraste WCAG AA',
              'Cinco superficies calibradas (Blanco clásico, Gris pizarra, Papel marfil, Azul tenue y Oscuro técnico) con relación de contraste >= 4.5:1, cifras tabulares alineadas (tabular-nums) y semántica reforzada con iconos y texto (nunca solo color).',
              'Lectura precisa de saldos, fechas y longitudes durante jornadas extensas.',
            ],
            [
              'Retroalimentación continua y prevención de errores',
              'Barras de progreso reales en carga y análisis, tooltips explicativos en controles clave, sugerencias proactivas ante conflictos (ej. coma decimal con separador coma) y confirmación protectora antes de descartar archivos cargados.',
              'Evita sorpresas, reduce errores de configuración y da control permanente al usuario.',
            ],
            [
              'Accesibilidad semántica y navegación por teclado',
              'Controles HTML nativos, roles ARIA en diálogos, pestañas y menús, etiquetas descriptivas en botones iconográficos y cierre consistente con tecla Escape o clic externo.',
              'Experiencia predecible, inclusiva y conforme a estándares modernos de accesibilidad.',
            ],
          ],
        },
      },
    ],
  },
  {
    id: 'buenas-practicas',
    part: 'design-engineering',
    number: '08',
    shortTitle: 'Anexo B · Buenas Prácticas de Desarrollo',
    title: 'Anexo Independiente B — Buenas Prácticas de Desarrollo, Arquitectura e Ingeniería',
    summary:
      'Apartado técnico independiente que reúne las decisiones de arquitectura por capas, tipado estricto, resiliencia en comunicación, determinismo regulatorio, seguridad y pruebas automatizadas.',
    audience: 'Arquitectura TI, ingeniería de software, seguridad y aseguramiento de calidad',
    subsections: [
      {
        title: '8.1 Arquitectura por capas y separación de responsabilidades',
        paragraphs: [
          'La plataforma se diseñó bajo una arquitectura desacoplada por capas en la que las reglas de negocio regulatorias, la conciliación normativa, la generación de vistas previas y la exportación de archivos viven en módulos TypeScript puros completamente independientes de React y del navegador. Esto permite probar, auditar y evolucionar la lógica sin introducir efectos colaterales en la interfaz.',
        ],
        diagramId: 'architecture',
      },
      {
        title: '8.2 Catálogo de Buenas Prácticas de Desarrollo aplicadas',
        table: {
          title: 'Estándares de ingeniería y aseguramiento de calidad verificados',
          headers: ['Buena práctica de desarrollo', 'Implementación técnica concreta', 'Beneficio en calidad, seguridad y mantenimiento'],
          rows: [
            [
              'Dominio puro desacoplado de la interfaz',
              'Motores puros especializados: conciliación normativa (annexCoherence), suficiencia documental (annexSufficiency), vista previa viva (wizardStructurePreview), guía contextual (wizardGuidance), exportación (structureExport), temas (previewSurfaceThemes) y progreso (totaliaProgress).',
              'Pruebas ultrarrápidas en milisegundos, cero acoplamiento al DOM y alta mantenibilidad a largo plazo.',
            ],
            [
              'Tipado estricto TypeScript de extremo a extremo',
              'Contratos tipados compartidos entre dominio, servidor y componentes, validados continuamente con compilación estática (tsc --noEmit) y compilación de producción Vite.',
              'Detecta incompatibilidades en tiempo de compilación y elimina fallos silenciosos en producción.',
            ],
            [
              'Transporte resiliente con streaming NDJSON y respaldo',
              'Carga previa validada en servidor hasta 20 documentos, streaming de eventos NDJSON con progreso monotónico, heartbeats periódicos, reintentos controlados, cadena de modelos de respaldo y clasificación clara de errores.',
              'Previene caídas por timeout o errores genéricos de red y mantiene trazabilidad del estado real.',
            ],
            [
              'Determinismo regulatorio y control anti-alucinación',
              'Generación determinista de datos de muestra, recálculo exacto de posiciones fijas, conciliación obligatoria frente a evidencias del anexo y prohibición de fabricar columnas ausentes.',
              'Garantiza que la vista previa, el diccionario y el archivo exportado coincidan con rigor auditable.',
            ],
            [
              'Seguridad de credenciales y persistencia defensiva',
              'Claves API manejadas únicamente en servidor (nunca expuestas en el cliente), sanitización de nombres y contenidos exportados, y almacenamiento local con detección y recuperación ante cuotas o respaldos dañados.',
              'Protege secretos operativos y resguarda la configuración del usuario ante fallos del navegador.',
            ],
            [
              'Verificación automatizada multicapa',
              'Suite de pruebas unitarias automatizadas sobre todos los motores puros de dominio y servidor, complementada con verificación visual e interactiva en navegador real comprobando descargas reales (.xlsx, .pdf, .docx).',
              'Cada ajuste se valida de extremo a extremo sin degradar funcionalidades previas.',
            ],
          ],
        },
      },
    ],
  },
];

export function getChaptersByPart(part: ManualPartId): ManualChapter[] {
  return MANUAL_CHAPTERS.filter((ch) => ch.part === part);
}

export function filterManualChapters(query: string): ManualChapter[] {
  const q = query.trim().toLowerCase();
  if (!q) return MANUAL_CHAPTERS;
  return MANUAL_CHAPTERS.filter((chapter) => {
    if (
      chapter.title.toLowerCase().includes(q) ||
      chapter.shortTitle.toLowerCase().includes(q) ||
      chapter.summary.toLowerCase().includes(q)
    ) {
      return true;
    }
    return chapter.subsections.some((sub) => {
      if (sub.title.toLowerCase().includes(q)) return true;
      if (sub.paragraphs?.some((p) => p.toLowerCase().includes(q))) return true;
      if (
        sub.bullets?.some(
          (b) =>
            (b.lead || '').toLowerCase().includes(q) ||
            b.text.toLowerCase().includes(q)
        )
      ) {
        return true;
      }
      if (
        sub.table?.rows.some((row) =>
          row.some((cell) => cell.toLowerCase().includes(q))
        )
      ) {
        return true;
      }
      if (sub.callout?.body.toLowerCase().includes(q)) return true;
      return false;
    });
  });
}

export function collectManualFigures(): ManualFigure[] {
  const result: ManualFigure[] = [];
  for (const ch of MANUAL_CHAPTERS) {
    for (const sub of ch.subsections) {
      if (sub.figure) result.push(sub.figure);
    }
  }
  return result;
}
