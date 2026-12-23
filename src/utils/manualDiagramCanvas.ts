import type { ManualDiagramId } from '../domain/functionalManualContent';

export interface RasterizedGraphic {
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 1.5
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawArrowRight(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y: number,
  x2: number,
  color = '#64748B'
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2 - 7, y);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y);
  ctx.lineTo(x2 - 9, y - 5);
  ctx.lineTo(x2 - 9, y + 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(' ');
  let line = '';
  let currY = y;
  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, currY);
      line = words[i];
      currY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currY);
    currY += lineHeight;
  }
  return currY;
}

function canvasToGraphic(canvas: HTMLCanvasElement, logicalW: number, logicalH: number): RasterizedGraphic {
  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { dataUrl, bytes, width: logicalW, height: logicalH };
}

/**
 * Renders crisp 2x high-DPI executive architecture and workflow diagrams onto an offscreen canvas
 * so both PDF and Word (.docx) manuals embed razor-sharp, domain-authentic visuals.
 */
export function renderExecutiveDiagramToPng(diagramId: ManualDiagramId): RasterizedGraphic {
  const W = 1040;
  const H = 410;
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Clean neutral canvas backdrop
  drawRoundedRect(ctx, 0, 0, W, H, 10, '#F8FAFC', '#CBD5E1', 1.5);

  // Top dark navy header bar
  drawRoundedRect(ctx, 0, 0, W, 52, 10, '#0F1F38');
  ctx.fillStyle = '#0F1F38';
  ctx.fillRect(0, 36, W, 16);

  if (diagramId === 'wizard-flow') {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.fillText('FLUJO INTEGRAL DEL ASISTENTE PARA CONSTRUCCIÓN DE TIPOS DE SALIDAS (4 PASOS)', 24, 31);
    ctx.fillStyle = '#93C5FD';
    ctx.font = '600 11px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('TÓTAL REPORT® · TOTALiA®', W - 24, 31);
    ctx.textAlign = 'left';

    const steps = [
      {
        num: 'PASO 1',
        title: 'Definición inicial',
        accent: '#1E4E8C',
        bg: '#FFFFFF',
        items: [
          '• TOTALiA®: hasta 20 anexos + notas',
          '• Progreso real de carga y análisis',
          '• Suficiencia y conciliación normativa',
          '• O configuración manual guiada',
        ],
      },
      {
        num: 'PASO 2',
        title: 'Estructura y vista previa',
        accent: '#0F1F38',
        bg: '#EFF6FF',
        items: [
          '• Cinta viva (separador, decimal, UTF-8)',
          '• Arrastre vertical y horizontal',
          '• Tabla, Archivo crudo o Dividida',
          '• 5 temas de Fondo + Ampliar + Excel',
        ],
      },
      {
        num: 'PASO 3',
        title: 'Asociar formatos',
        accent: '#1E4E8C',
        bg: '#FFFFFF',
        items: [
          '• Formatos destino compatibles',
          '• Modalidades de transmisión',
          '• Validación de vigencia única',
          '• Sin duplicar estructuras',
        ],
      },
      {
        num: 'PASO 4',
        title: 'Revisión y creación',
        accent: '#0F766E',
        bg: '#F0FDFA',
        items: [
          '• Resumen ejecutivo y readiness',
          '• Exportación .xlsx / .csv / .json',
          '• Trazabilidad TOTALiA® completa',
          '• Creación de borrador controlado',
        ],
      },
    ];

    const boxW = 224;
    const boxH = 210;
    const startX = 28;
    const gap = 30;
    const y = 78;

    steps.forEach((st, idx) => {
      const x = startX + idx * (boxW + gap);
      drawRoundedRect(ctx, x, y, boxW, boxH, 8, st.bg, '#CBD5E1', 1.2);
      drawRoundedRect(ctx, x, y, boxW, 34, 8, st.accent);
      ctx.fillStyle = st.accent;
      ctx.fillRect(x, y + 22, boxW, 12);

      ctx.fillStyle = '#DBEAFE';
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.fillText(st.num, x + 12, y + 15);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(st.title, x + 12, y + 29);

      ctx.fillStyle = '#1E293B';
      ctx.font = '11.5px system-ui, -apple-system, sans-serif';
      let ty = y + 58;
      st.items.forEach((line) => {
        ty = drawWrappedText(ctx, line, x + 12, ty, boxW - 24, 16) + 8;
      });

      if (idx < steps.length - 1) {
        drawArrowRight(ctx, x + boxW + 4, y + boxH / 2, x + boxW + gap - 4, '#1E4E8C');
      }
    });

    // Bottom bidirectional bar for Opciones Avanzadas round-trip
    drawRoundedRect(ctx, 28, 314, W - 56, 70, 8, '#FFFFFF', '#93C5FD', 1.5);
    ctx.fillStyle = '#1E4E8C';
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      'CONTINUIDAD BIDIRECCIONAL  ⇄  OPCIONES AVANZADAS / DIAGRAMADOR VISUAL (7 PASOS)',
      48,
      340
    );
    ctx.fillStyle = '#334155';
    ctx.font = '11.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      'Desde cualquier paso se puede abrir el Diseñador Avanzado (reglas DAQUE, mapeos detallados, empaquetado) y regresar al punto exacto del asistente sin perder archivos TOTALiA® ni ajustes.',
      48,
      364
    );
  } else if (diagramId === 'excel-anatomy') {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
    ctx.fillText('ANATOMÍA DEL LIBRO EXCEL EJECUTIVO DE ESTRUCTURA (.XLSX)', 24, 31);
    ctx.fillStyle = '#93C5FD';
    ctx.font = '600 11px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('5 HOJAS FORMATEADAS · CERO PÉRDIDA', W - 24, 31);
    ctx.textAlign = 'left';

    const sheets = [
      {
        tab: '1. Vista_Previa_Estructura',
        badge: 'NUEVA · PRINCIPAL',
        accent: '#0F1F38',
        bg: '#EFF6FF',
        border: '#1E4E8C',
        lines: [
          'Columnas visibles exactas',
          'Encabezado técnico 4 filas',
          'Datos de prueba en pantalla',
          'Muestra física serializada',
          'Replica tema de Fondo',
        ],
      },
      {
        tab: '2. Resumen_Salida',
        badge: 'PRESERVADA',
        accent: '#1E3A5F',
        bg: '#FFFFFF',
        border: '#CBD5E1',
        lines: [
          'Identificación institucional',
          'Parámetros técnicos físicos',
          'Separador y codificación',
          'Tema visual seleccionado',
          'Trazabilidad TOTALiA®',
        ],
      },
      {
        tab: '3. Diccionario_Campos',
        badge: 'PRESERVADA',
        accent: '#1E3A5F',
        bg: '#FFFFFF',
        border: '#CBD5E1',
        lines: [
          'Inventario 100% de campos',
          'Sección y tipo de registro',
          'Posiciones inicio / fin',
          'Obligatoriedad resaltada',
          'Evidencia y autofiltro',
        ],
      },
      {
        tab: '4. Validaciones',
        badge: 'PRESERVADA',
        accent: '#1E3A5F',
        bg: '#FFFFFF',
        border: '#CBD5E1',
        lines: [
          'Reglas técnicas y DAQUE',
          'Severidad codificada',
          'Bloqueante vs. Advertencia',
          'Condición y diagnóstico',
          'Autofiltro corporativo',
        ],
      },
      {
        tab: '5. Pendientes_Normativos',
        badge: 'PRESERVADA',
        accent: '#92400E',
        bg: '#FFFBEB',
        border: '#F59E0B',
        lines: [
          'Hallazgos sin evidencia',
          'Categoría regulatoria',
          'Motivo documentado',
          'Acción recomendada',
          'Tono ámbar ejecutivo',
        ],
      },
    ];

    const colW = 184;
    const gap = 16;
    const startX = 28;
    const y = 78;
    const cardH = 238;

    sheets.forEach((sh, idx) => {
      const x = startX + idx * (colW + gap);
      drawRoundedRect(ctx, x, y, colW, cardH, 8, sh.bg, sh.border, idx === 0 ? 2 : 1.2);
      drawRoundedRect(ctx, x, y, colW, 46, 8, sh.accent);
      ctx.fillStyle = sh.accent;
      ctx.fillRect(x, y + 32, colW, 14);

      ctx.fillStyle = '#DBEAFE';
      ctx.font = 'bold 9.5px ui-monospace, monospace';
      ctx.fillText(sh.badge, x + 10, y + 17);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 11.5px system-ui, -apple-system, sans-serif';
      ctx.fillText(sh.tab, x + 10, y + 36);

      ctx.fillStyle = '#1E293B';
      ctx.font = '11px system-ui, -apple-system, sans-serif';
      sh.lines.forEach((ln, lIdx) => {
        ctx.fillText(`• ${ln}`, x + 10, y + 72 + lIdx * 31);
      });
    });

    // Bottom styling guarantee strip
    drawRoundedRect(ctx, 28, 336, W - 56, 52, 7, '#FFFFFF', '#CBD5E1', 1.2);
    ctx.fillStyle = '#0F1F38';
    ctx.font = 'bold 11.5px system-ui, -apple-system, sans-serif';
    ctx.fillText('Acabado corporativo incluido en cada hoja:', 44, 366);
    ctx.fillStyle = '#334155';
    ctx.font = '11.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      'Banners institucionales combinados  ·  Tipografía Calibri + Consolas  ·  Bordes y filas zebra  ·  Anchos autoajustados  ·  Autofiltros activos',
      305,
      366
    );
  } else {
    // architecture
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
    ctx.fillText('ARQUITECTURA POR CAPAS, RESILIENCIA Y BUENAS PRÁCTICAS DE INGENIERÍA', 24, 31);
    ctx.fillStyle = '#93C5FD';
    ctx.font = '600 11px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('TYPESCRIPT ESTRICTO · DOMINIO PURO', W - 24, 31);
    ctx.textAlign = 'left';

    const layers = [
      {
        title: '1. Capa de Interfaz y UX (React + Tailwind CSS)',
        accent: '#1E4E8C',
        bg: '#EFF6FF',
        desc: 'Asistente 4 pasos · Editor Power Query · 5 temas WCAG AA · Centro de Ayuda · Accesibilidad semántica ARIA y teclado',
      },
      {
        title: '2. Motores Puros de Dominio (TypeScript desacoplado · 144+ pruebas unitarias)',
        accent: '#0F1F38',
        bg: '#FFFFFF',
        desc: 'Conciliación normativa (annexCoherence) · Suficiencia (annexSufficiency) · Vista previa viva · Diagramador · Sincronización de sesión',
      },
      {
        title: '3. Transporte Resiliente y Servicios de Interpretación (Express + Streaming NDJSON)',
        accent: '#0F766E',
        bg: '#F0FDFA',
        desc: 'Carga validada hasta 20 anexos · Progreso monotónico + Heartbeat · Reintentos controlados + Fallback de modelos · Claves solo en servidor',
      },
      {
        title: '4. Exportadores Deterministas y Persistencia Defensiva',
        accent: '#334155',
        bg: '#FFFFFF',
        desc: 'Excel multipestaña estilizado (.xlsx) · Manuales PDF y Word (.docx) con capturas y gráficos · CSV UTF-8 BOM · JSON · Respaldo local seguro',
      },
    ];

    const startY = 74;
    const rowH = 68;
    const rowGap = 14;

    layers.forEach((layer, idx) => {
      const y = startY + idx * (rowH + rowGap);
      drawRoundedRect(ctx, 28, y, W - 56, rowH, 8, layer.bg, '#CBD5E1', 1.2);
      drawRoundedRect(ctx, 28, y, 10, rowH, 4, layer.accent);
      ctx.fillStyle = layer.accent;
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(layer.title, 52, y + 26);
      ctx.fillStyle = '#334155';
      ctx.font = '11.5px system-ui, -apple-system, sans-serif';
      ctx.fillText(layer.desc, 52, y + 48);
    });
  }

  return canvasToGraphic(canvas, W, H);
}

/**
 * Fetches an image asset from /public (e.g. /manual/11_asistente_paso2_estructura.png)
 * and resolves both its raw PNG bytes and natural aspect dimensions for zero-distortion
 * embedding inside PDF and Word documents.
 */
export async function loadPublicImageAsGraphic(
  src: string
): Promise<RasterizedGraphic | null> {
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    const arrayBuffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image blob'));
      reader.readAsDataURL(blob);
    });

    const dims = await new Promise<{ width: number; height: number }>((resolve) => {
      const img = new Image();
      img.onload = () =>
        resolve({
          width: img.naturalWidth || 1440,
          height: img.naturalHeight || 900,
        });
      img.onerror = () => resolve({ width: 1440, height: 900 });
      img.src = dataUrl;
    });

    return {
      dataUrl,
      bytes,
      width: dims.width,
      height: dims.height,
    };
  } catch {
    return null;
  }
}
