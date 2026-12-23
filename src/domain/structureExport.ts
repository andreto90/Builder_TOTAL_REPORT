import * as XLSXStyle from 'xlsx-js-style';
import type {
  OutputSectionDefinition,
  OutputValidationRule,
  StructureField,
  TechnicalFamily,
} from './types.ts';
import type { NormativeAnnexInterpretation } from './annexInterpreterTypes.ts';
import {
  buildWizardLiveOutputPreview,
  getColumnTypeBadgeMeta,
  type WizardOutputFormatSettings,
} from './wizardStructurePreview.ts';
import {
  getPreviewSurfaceTheme,
  type PreviewSurfaceThemeId,
} from './previewSurfaceThemes.ts';

export type ProcessedStructureExportFormat = 'xlsx' | 'csv' | 'json';

export interface ProcessedStructureExportInput {
  outputName: string;
  outputCode: string;
  family: TechnicalFamily;
  jurisdiction: string;
  regulator: string;
  fileNamePattern?: string;
  formatSettings: Pick<
    WizardOutputFormatSettings,
    'delimiter' | 'decimalSeparator' | 'includeHeader' | 'encoding' | 'quoteChar' | 'lineEnding'
  >;
  fields: StructureField[];
  /** Optional subset/order of fields currently visible in the on-screen preview table */
  visibleFields?: StructureField[];
  /** Number of sample preview rows to render in the Excel Vista_Previa_Estructura sheet */
  previewSampleRowCount?: number;
  /** Selected preview background theme to preserve in the Excel preview sheet */
  previewThemeId?: PreviewSurfaceThemeId;
  /** Optional label when preview is filtered to a specific section or search */
  previewFilterNote?: string;
  sections?: OutputSectionDefinition[];
  validationRules?: OutputValidationRule[];
  interpretation?: NormativeAnnexInterpretation | null;
  exportedAtIso?: string;
}

export interface TextExportArtifact {
  fileName: string;
  mimeType: string;
  content: string;
}

export interface BinaryExportArtifact {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}

type ExcelCellStyle = {
  font?: {
    name?: string;
    sz?: number;
    bold?: boolean;
    italic?: boolean;
    color?: { rgb: string };
  };
  fill?: {
    patternType?: 'solid';
    fgColor?: { rgb: string };
  };
  alignment?: {
    horizontal?: 'left' | 'center' | 'right';
    vertical?: 'top' | 'center' | 'bottom';
    wrapText?: boolean;
  };
  border?: {
    top?: { style: 'thin' | 'medium'; color: { rgb: string } };
    bottom?: { style: 'thin' | 'medium'; color: { rgb: string } };
    left?: { style: 'thin' | 'medium'; color: { rgb: string } };
    right?: { style: 'thin' | 'medium'; color: { rgb: string } };
  };
};

// Handle ESM/CJS default export interop cleanly across Node tsx and Vite browser bundles
const XLSX: typeof XLSXStyle =
  ((XLSXStyle as unknown as { default?: typeof XLSXStyle }).default) || XLSXStyle;

function sanitizeFileBase(raw: string): string {
  const cleaned = (raw || 'estructura_salida')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || 'estructura_salida';
}

function csvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[;"\r\n,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDelimiterLabel(
  family: TechnicalFamily,
  delimiter: WizardOutputFormatSettings['delimiter']
): string {
  if (family !== 'CSV' && family !== 'TXT') return 'N/A';
  if (delimiter === '\t') return 'Tabulador (\\t)';
  if (delimiter === 'Ancho fijo') return 'Ancho fijo posicional';
  if (delimiter === ';') return 'Punto y coma (;)';
  if (delimiter === ',') return 'Coma (,)';
  if (delimiter === '|') return 'Pipe (|)';
  return String(delimiter);
}

function makeThinBorder(rgb = 'CBD5E1'): ExcelCellStyle['border'] {
  return {
    top: { style: 'thin', color: { rgb } },
    bottom: { style: 'thin', color: { rgb } },
    left: { style: 'thin', color: { rgb } },
    right: { style: 'thin', color: { rgb } },
  };
}

function setStyledCell(
  ws: XLSXStyle.WorkSheet,
  rowIdx: number,
  colIdx: number,
  value: string | number,
  style: ExcelCellStyle
) {
  const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
  const cellType = typeof value === 'number' ? 'n' : 's';
  ws[addr] = { v: value, t: cellType, s: style };
}

function finalizeSheetRange(
  ws: XLSXStyle.WorkSheet,
  rowCount: number,
  colCount: number
) {
  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: Math.max(0, rowCount - 1), c: Math.max(0, colCount - 1) },
  });
}

function writeBannerRows(params: {
  ws: XLSXStyle.WorkSheet;
  colCount: number;
  title: string;
  subtitle: string;
  merges: XLSXStyle.Range[];
  rowsMeta: XLSXStyle.RowInfo[];
  bannerBg?: string;
  subBannerBg?: string;
}) {
  const {
    ws,
    colCount,
    title,
    subtitle,
    merges,
    rowsMeta,
    bannerBg = '0F1F38',
    subBannerBg = '1E3A5F',
  } = params;

  const titleStyle: ExcelCellStyle = {
    font: { name: 'Calibri', sz: 13, bold: true, color: { rgb: 'FFFFFF' } },
    fill: { patternType: 'solid', fgColor: { rgb: bannerBg } },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
  };
  const subtitleStyle: ExcelCellStyle = {
    font: { name: 'Calibri', sz: 9.5, italic: false, color: { rgb: 'DCE9F7' } },
    fill: { patternType: 'solid', fgColor: { rgb: subBannerBg } },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
  };

  for (let c = 0; c < colCount; c++) {
    setStyledCell(ws, 0, c, c === 0 ? title : '', titleStyle);
    setStyledCell(ws, 1, c, c === 0 ? subtitle : '', subtitleStyle);
  }
  if (colCount > 1) {
    merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } });
    merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: colCount - 1 } });
  }
  rowsMeta[0] = { hpt: 28 };
  rowsMeta[1] = { hpt: 20 };
  rowsMeta[2] = { hpt: 8 }; // Clean visual breathing room row
}

/**
 * Builds a complete, machine-readable JSON specification of the processed output structure,
 * including reconciled technical parameters, sections, ordered fields, validations, and
 * TOTALiA® normative traceability when present.
 */
export function buildProcessedStructureJsonExport(
  input: ProcessedStructureExportInput
): TextExportArtifact {
  const base = sanitizeFileBase(input.outputCode || input.outputName);
  const exportedAt = input.exportedAtIso || new Date().toISOString();

  const sections =
    input.sections && input.sections.length > 0
      ? input.sections
      : Array.from(
          new Map(
            input.fields.map((f, idx) => {
              const sec = f.recordSection || 'Detalle';
              const key = `${sec}::${f.recordTypeCode || ''}`;
              return [
                key,
                {
                  id: f.sectionId || `SEC-${idx + 1}`,
                  recordSection: sec,
                  recordTypeCode: f.recordTypeCode || '',
                  name: f.recordTypeCode ? `${sec} (${f.recordTypeCode})` : sec,
                  order: idx + 1,
                },
              ];
            })
          ).values()
        );

  const payload = {
    schemaVersion: '1.0',
    exportedAt,
    output: {
      code: input.outputCode,
      name: input.outputName,
      family: input.family,
      jurisdiction: input.jurisdiction,
      regulator: input.regulator,
      fileNamePattern: input.fileNamePattern || '',
      formatParameters: {
        delimiter: formatDelimiterLabel(input.family, input.formatSettings.delimiter),
        delimiterRaw: input.formatSettings.delimiter,
        encoding: input.formatSettings.encoding,
        decimalSeparator: input.formatSettings.decimalSeparator,
        includeHeader: input.formatSettings.includeHeader,
        quoteChar: input.formatSettings.quoteChar,
        lineEnding: input.formatSettings.lineEnding,
      },
    },
    normativeContext: input.interpretation
      ? {
          sourceFileName: input.interpretation.sourceFileName,
          normativeReference: input.interpretation.detectedDocumentMeta?.normativeReference || '',
          formatCode: input.interpretation.detectedDocumentMeta?.formatCode || '',
          periodicity: input.interpretation.detectedDocumentMeta?.periodicity || '',
          confidenceLevel: input.interpretation.confidenceLevel,
          sufficiencyStatus: input.interpretation.sufficiencyAssessment?.status || '',
          formatRationale: input.interpretation.sufficiencyAssessment?.formatRationale || '',
          coherenceSummary: input.interpretation.sufficiencyAssessment?.coherenceSummary || '',
          summary: input.interpretation.summary,
        }
      : null,
    sections,
    fields: input.fields.map((f, idx) => ({
      order: f.order || idx + 1,
      recordSection: f.recordSection || 'Detalle',
      recordTypeCode: f.recordTypeCode || '',
      label: f.label,
      technicalName: f.technicalName,
      dataType: f.dataType,
      physicalType: f.physicalType,
      length: f.length,
      lengthUnit: f.lengthUnit || 'Caracteres',
      startPosition: f.startPosition ?? null,
      endPosition: f.endPosition ?? null,
      precision: f.precision ?? null,
      scale: f.scale ?? null,
      required: f.required,
      formatMask: f.formatMask || '',
      alignment: f.alignment || '',
      paddingChar: f.paddingChar || '',
      defaultValue: f.defaultValue || '',
      allowedValues: f.allowedValues || [],
      evidenceLevel: f.evidenceLevel || '',
      documentLocation: f.documentLocation || '',
      evidenceSourceRef: f.evidenceSourceRef || '',
      description: f.description || '',
    })),
    validationRules: (input.validationRules || []).map((r) => ({
      code: r.code,
      name: r.name,
      layer: r.layer,
      severity: r.severity,
      conditionExpression: r.conditionExpression,
      diagnosticMessage: r.diagnosticMessage,
      evidenceSourceRef: r.evidenceSourceRef || '',
    })),
    uninterpretedItems: input.interpretation?.uninterpretedItems || [],
    deliveryRequirements: input.interpretation?.deliveryRequirements || null,
  };

  return {
    fileName: `${base}_estructura_procesada.json`,
    mimeType: 'application/json;charset=utf-8',
    content: JSON.stringify(payload, null, 2),
  };
}

/**
 * Builds a UTF-8 BOM semicolon-delimited CSV field dictionary ready to open directly in Excel.
 */
export function buildProcessedStructureCsvDictionaryExport(
  input: ProcessedStructureExportInput
): TextExportArtifact {
  const base = sanitizeFileBase(input.outputCode || input.outputName);
  const headers = [
    'Orden',
    'Sección',
    'Tipo Registro',
    'Etiqueta',
    'Nombre Técnico',
    'Tipo de Dato',
    'Longitud',
    'Pos. Inicio',
    'Pos. Fin',
    'Obligatorio',
    'Máscara / Formato',
    'Decimales',
    'Alineación',
    'Relleno',
    'Valores Permitidos',
    'Nivel Evidencia',
    'Referencia Documental',
  ];

  const rows = input.fields.map((f, idx) =>
    [
      f.order || idx + 1,
      f.recordSection || 'Detalle',
      f.recordTypeCode || '',
      f.label,
      f.technicalName,
      f.dataType,
      f.length,
      f.startPosition ?? '',
      f.endPosition ?? '',
      f.required ? 'Sí' : 'No',
      f.formatMask || '',
      f.scale ?? '',
      f.alignment || '',
      f.paddingChar === ' ' ? 'Espacio' : f.paddingChar || '',
      (f.allowedValues || []).join(' | '),
      f.evidenceLevel || f.evidenceState || '',
      f.documentLocation || f.evidenceSourceRef || '',
    ]
      .map(csvCell)
      .join(';')
  );

  const bom = '\uFEFF';
  return {
    fileName: `${base}_diccionario_estructura.csv`,
    mimeType: 'text/csv;charset=utf-8',
    content: `${bom}${headers.map(csvCell).join(';')}\r\n${rows.join('\r\n')}`,
  };
}

/**
 * Builds a richly formatted, executive multi-sheet Excel (.xlsx) workbook documenting
 * both the live on-screen structure & sample data (`Vista_Previa_Estructura`) and all
 * technical reference sheets (`Resumen_Salida`, `Diccionario_Campos`, `Validaciones`,
 * `Pendientes_Normativos`) without removing any existing sheet.
 */
export function buildProcessedStructureXlsxExport(
  input: ProcessedStructureExportInput
): BinaryExportArtifact {
  const base = sanitizeFileBase(input.outputCode || input.outputName);
  const wb = XLSX.utils.book_new();
  const theme = getPreviewSurfaceTheme(input.previewThemeId);
  const delimiterLabel = formatDelimiterLabel(input.family, input.formatSettings.delimiter);
  const previewFields =
    input.visibleFields && input.visibleFields.length > 0
      ? input.visibleFields
      : input.fields;
  const sampleRowCount = Math.max(5, Math.min(30, input.previewSampleRowCount || 12));

  const fullSettings: WizardOutputFormatSettings = {
    delimiter: input.formatSettings.delimiter,
    decimalSeparator: input.formatSettings.decimalSeparator,
    includeHeader: input.formatSettings.includeHeader,
    encoding: input.formatSettings.encoding,
    quoteChar: input.formatSettings.quoteChar,
    lineEnding: input.formatSettings.lineEnding,
  };

  const livePreview = buildWizardLiveOutputPreview({
    fields: previewFields,
    family: input.family,
    settings: fullSettings,
    sampleRowCount,
  });

  // =========================================================================
  // SHEET 1: Vista_Previa_Estructura (On-screen structure + sample test rows)
  // =========================================================================
  {
    const ws: XLSXStyle.WorkSheet = {};
    const merges: XLSXStyle.Range[] = [];
    const rowsMeta: XLSXStyle.RowInfo[] = [];
    const headerTokens = livePreview.headerTokens;
    const totalCols = Math.max(2, headerTokens.length + 1); // Col 0 = '#' index

    const filterSuffix = input.previewFilterNote ? ` · Vista: ${input.previewFilterNote}` : '';
    writeBannerRows({
      ws,
      colCount: totalCols,
      title: `TÓTAL REPORT® · Vista previa de estructura — ${input.outputName || 'Salida Regulatoria'}`,
      subtitle: `Código: ${input.outputCode || 'N/D'}  ·  Familia: ${input.family}  ·  Separador: ${delimiterLabel}  ·  Codificación: ${input.formatSettings.encoding}  ·  ${headerTokens.length} columna(s)  ·  ${livePreview.rows.length} filas de muestra${filterSuffix}`,
      merges,
      rowsMeta,
    });

    const ex = theme.excel;
    const gridBorder = makeThinBorder(ex.borderRgb);
    const headerBottomBorder: ExcelCellStyle['border'] = {
      ...gridBorder,
      bottom: { style: 'medium', color: { rgb: theme.isDark ? '60A5FA' : '0F1F38' } },
    };

    const metaRowIdx = 3;
    const labelRowIdx = 4;
    const techRowIdx = 5;
    const specRowIdx = 6;
    const dataStartRowIdx = 7;

    // Corner '#' header cells (merged vertically across rows 3..6)
    const indexCornerStyle: ExcelCellStyle = {
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: ex.headerLabelText } },
      fill: { patternType: 'solid', fgColor: { rgb: ex.headerMetaBg } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: gridBorder,
    };
    setStyledCell(ws, metaRowIdx, 0, '#', indexCornerStyle);
    setStyledCell(ws, labelRowIdx, 0, '', indexCornerStyle);
    setStyledCell(ws, techRowIdx, 0, '', indexCornerStyle);
    setStyledCell(ws, specRowIdx, 0, '', { ...indexCornerStyle, border: headerBottomBorder });
    merges.push({ s: { r: metaRowIdx, c: 0 }, e: { r: specRowIdx, c: 0 } });

    const colWidths: XLSXStyle.ColInfo[] = [{ wch: 6 }];

    headerTokens.forEach((token, idx) => {
      const colIdx = idx + 1;
      const typeMeta = getColumnTypeBadgeMeta(token.dataType);
      const badgeText = `#${String(token.order).padStart(2, '0')} · ${typeMeta.code}${
        token.required ? ' · Oblig.' : ''
      }`;
      const specText =
        livePreview.mode === 'fixed-width'
          ? `Pos ${token.startPosition}–${token.endPosition} (${token.width} car.)`
          : `${token.width} car.${token.formatMask ? ` · ${token.formatMask}` : ''}`;

      setStyledCell(ws, metaRowIdx, colIdx, badgeText, {
        font: { name: 'Consolas', sz: 9, bold: true, color: { rgb: ex.headerMetaText } },
        fill: { patternType: 'solid', fgColor: { rgb: ex.headerMetaBg } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: gridBorder,
      });

      setStyledCell(ws, labelRowIdx, colIdx, token.label, {
        font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: ex.headerLabelText } },
        fill: { patternType: 'solid', fgColor: { rgb: ex.headerLabelBg } },
        alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
        border: gridBorder,
      });

      setStyledCell(ws, techRowIdx, colIdx, token.technicalName, {
        font: { name: 'Consolas', sz: 9, italic: false, color: { rgb: ex.headerTechText } },
        fill: { patternType: 'solid', fgColor: { rgb: ex.headerTechBg } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: gridBorder,
      });

      setStyledCell(ws, specRowIdx, colIdx, specText, {
        font: { name: 'Consolas', sz: 8.5, italic: true, color: { rgb: ex.headerTechText } },
        fill: { patternType: 'solid', fgColor: { rgb: ex.headerTechBg } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: headerBottomBorder,
      });

      const maxSampleLen = livePreview.rows.reduce((maxL, r) => {
        const cell = r.cells[idx];
        const val =
          livePreview.mode === 'fixed-width'
            ? cell?.formattedValue || ''
            : cell?.rawValue || '';
        return Math.max(maxL, val.length);
      }, 0);
      const bestWidth = Math.max(
        18,
        Math.min(
          36,
          Math.max(
            badgeText.length + 2,
            token.label.length + 3,
            token.technicalName.length + 3,
            specText.length + 2,
            maxSampleLen + 4
          )
        )
      );
      colWidths.push({ wch: bestWidth });
    });

    rowsMeta[metaRowIdx] = { hpt: 19 };
    rowsMeta[labelRowIdx] = { hpt: 24 };
    rowsMeta[techRowIdx] = { hpt: 18 };
    rowsMeta[specRowIdx] = { hpt: 18 };

    // Populate all sample rows exactly as displayed on screen
    livePreview.rows.forEach((row, rIdx) => {
      const sheetRow = dataStartRowIdx + rIdx;
      const rowFill = rIdx % 2 === 0 ? ex.rowEvenBg : ex.rowOddBg;

      setStyledCell(ws, sheetRow, 0, row.rowNumber, {
        font: { name: 'Consolas', sz: 9.5, bold: true, color: { rgb: ex.indexText } },
        fill: { patternType: 'solid', fgColor: { rgb: ex.indexBg } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: gridBorder,
      });

      row.cells.forEach((cell, cIdx) => {
        const token = headerTokens[cIdx];
        const isNumeric = token?.dataType === 'Entero' || token?.dataType === 'Decimal';
        const val =
          livePreview.mode === 'fixed-width' ? cell.formattedValue : cell.rawValue;
        setStyledCell(ws, sheetRow, cIdx + 1, val, {
          font: { name: 'Consolas', sz: 10, color: { rgb: ex.cellText } },
          fill: { patternType: 'solid', fgColor: { rgb: rowFill } },
          alignment: {
            horizontal: isNumeric ? 'right' : 'left',
            vertical: 'center',
          },
          border: gridBorder,
        });
      });

      rowsMeta[sheetRow] = { hpt: 20 };
    });

    // Serialized physical sample block right beneath the preview table
    let cursorRow = dataStartRowIdx + livePreview.rows.length + 1;
    rowsMeta[cursorRow - 1] = { hpt: 10 };

    const rawSectionHeaderStyle: ExcelCellStyle = {
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '0F1F38' } },
      fill: { patternType: 'solid', fgColor: { rgb: 'DCE9F7' } },
      alignment: { horizontal: 'left', vertical: 'center' },
      border: makeThinBorder('B4CCE6'),
    };
    const rawBlockTitle = `Muestra física serializada (${livePreview.separatorDisplayLabel} · ${input.formatSettings.encoding} · ${input.formatSettings.lineEnding})`;
    for (let c = 0; c < totalCols; c++) {
      setStyledCell(ws, cursorRow, c, c === 0 ? rawBlockTitle : '', rawSectionHeaderStyle);
    }
    if (totalCols > 1) {
      merges.push({ s: { r: cursorRow, c: 0 }, e: { r: cursorRow, c: totalCols - 1 } });
    }
    rowsMeta[cursorRow] = { hpt: 22 };
    cursorRow += 1;

    const rawLines: Array<{ tag: string; line: string }> = [];
    if (
      livePreview.includeHeader &&
      (livePreview.mode === 'delimited' || livePreview.mode === 'fixed-width') &&
      livePreview.headerLine
    ) {
      rawLines.push({ tag: 'ENC', line: livePreview.headerLine });
    }
    livePreview.rows.slice(0, 8).forEach((row) => {
      rawLines.push({
        tag: String(row.rowNumber).padStart(2, '0'),
        line: row.serializedLine,
      });
    });

    rawLines.forEach((entry, idx) => {
      const isEnc = entry.tag === 'ENC';
      const lineBg = isEnc
        ? ex.headerMetaBg
        : idx % 2 === 0
        ? ex.rawBg
        : ex.rowOddBg;
      const tagStyle: ExcelCellStyle = {
        font: {
          name: 'Consolas',
          sz: 9,
          bold: true,
          color: { rgb: isEnc ? ex.headerMetaText : ex.indexText },
        },
        fill: { patternType: 'solid', fgColor: { rgb: ex.indexBg } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: gridBorder,
      };
      const lineStyle: ExcelCellStyle = {
        font: {
          name: 'Consolas',
          sz: 9.5,
          bold: isEnc,
          color: { rgb: isEnc ? ex.headerMetaText : ex.rawText },
        },
        fill: { patternType: 'solid', fgColor: { rgb: lineBg } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: gridBorder,
      };
      setStyledCell(ws, cursorRow, 0, entry.tag, tagStyle);
      for (let c = 1; c < totalCols; c++) {
        setStyledCell(ws, cursorRow, c, c === 1 ? entry.line : '', lineStyle);
      }
      if (totalCols > 2) {
        merges.push({ s: { r: cursorRow, c: 1 }, e: { r: cursorRow, c: totalCols - 1 } });
      }
      rowsMeta[cursorRow] = { hpt: 19 };
      cursorRow += 1;
    });

    ws['!cols'] = colWidths;
    ws['!rows'] = rowsMeta;
    ws['!merges'] = merges;
    if (headerTokens.length > 0 && livePreview.rows.length > 0) {
      ws['!autofilter'] = {
        ref: XLSX.utils.encode_range({
          s: { r: specRowIdx, c: 0 },
          e: { r: dataStartRowIdx + livePreview.rows.length - 1, c: headerTokens.length },
        }),
      };
    }
    finalizeSheetRange(ws, cursorRow, totalCols);
    XLSX.utils.book_append_sheet(wb, ws, 'Vista_Previa_Estructura');
  }

  // =========================================================================
  // SHEET 2: Resumen_Salida (Preserved & executive formatted)
  // =========================================================================
  {
    const ws: XLSXStyle.WorkSheet = {};
    const merges: XLSXStyle.Range[] = [];
    const rowsMeta: XLSXStyle.RowInfo[] = [];

    writeBannerRows({
      ws,
      colCount: 2,
      title: `TÓTAL REPORT® · Resumen de Salida Regulatoria`,
      subtitle: `${input.outputName || 'Salida Regulatoria'} (${input.outputCode || 'N/D'}) · ${input.family} · ${input.jurisdiction}`,
      merges,
      rowsMeta,
    });

    const border = makeThinBorder('CBD5E1');
    const colHeaderStyle: ExcelCellStyle = {
      font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: 'FFFFFF' } },
      fill: { patternType: 'solid', fgColor: { rgb: '1E3A5F' } },
      alignment: { horizontal: 'left', vertical: 'center' },
      border,
    };
    const sectionHeaderStyle: ExcelCellStyle = {
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '0F1F38' } },
      fill: { patternType: 'solid', fgColor: { rgb: 'DCE9F7' } },
      alignment: { horizontal: 'left', vertical: 'center' },
      border: makeThinBorder('B4CCE6'),
    };

    let r = 3;
    setStyledCell(ws, r, 0, 'Parámetro', colHeaderStyle);
    setStyledCell(ws, r, 1, 'Valor configurado', colHeaderStyle);
    rowsMeta[r] = { hpt: 23 };
    r += 1;

    const addSection = (label: string) => {
      setStyledCell(ws, r, 0, label, sectionHeaderStyle);
      setStyledCell(ws, r, 1, '', sectionHeaderStyle);
      merges.push({ s: { r, c: 0 }, e: { r, c: 1 } });
      rowsMeta[r] = { hpt: 21 };
      r += 1;
    };

    let pairIndex = 0;
    const addPair = (param: string, val: string | number) => {
      const bg = pairIndex % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
      setStyledCell(ws, r, 0, param, {
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '1E293B' } },
        fill: { patternType: 'solid', fgColor: { rgb: 'F1F5F9' } },
        alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
        border,
      });
      setStyledCell(ws, r, 1, val, {
        font: { name: 'Calibri', sz: 10, color: { rgb: '0F172A' } },
        fill: { patternType: 'solid', fgColor: { rgb: bg } },
        alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
        border,
      });
      const textLen = String(val ?? '').length;
      rowsMeta[r] = { hpt: textLen > 90 ? 38 : textLen > 55 ? 28 : 20 };
      pairIndex += 1;
      r += 1;
    };

    addSection('Identificación y alcance institucional');
    addPair('Nombre funcional', input.outputName);
    addPair('Código de salida', input.outputCode);
    addPair('Familia técnica', input.family);
    addPair('Jurisdicción / País', input.jurisdiction);
    addPair('Entidad reguladora / de control', input.regulator);

    addSection('Parámetros técnicos del archivo de salida');
    addPair('Separador / Modo', delimiterLabel);
    addPair('Codificación', input.formatSettings.encoding);
    addPair('Fila de encabezados', input.formatSettings.includeHeader ? 'Sí' : 'No');
    addPair('Separador decimal', input.formatSettings.decimalSeparator);
    addPair('Fin de línea', input.formatSettings.lineEnding);
    addPair('Patrón de nombre de archivo', input.fileNamePattern || 'Estándar');
    addPair('Total de columnas', input.fields.length);
    addPair('Total de validaciones', input.validationRules?.length || 0);
    addPair('Tema visual de vista previa', theme.label);

    if (input.interpretation) {
      addSection('Trazabilidad normativa TOTALiA®');
      addPair('Fuente normativa principal', input.interpretation.sourceFileName);
      addPair(
        'Referencia normativa',
        input.interpretation.detectedDocumentMeta?.normativeReference || '—'
      );
      addPair(
        'Justificación de formato (TOTALiA®)',
        input.interpretation.sufficiencyAssessment?.formatRationale || '—'
      );
      addPair(
        'Resumen de coherencia',
        input.interpretation.sufficiencyAssessment?.coherenceSummary || '—'
      );
    }

    ws['!cols'] = [{ wch: 36 }, { wch: 76 }];
    ws['!rows'] = rowsMeta;
    ws['!merges'] = merges;
    finalizeSheetRange(ws, r, 2);
    XLSX.utils.book_append_sheet(wb, ws, 'Resumen_Salida');
  }

  // =========================================================================
  // SHEET 3: Diccionario_Campos (Preserved & richly formatted)
  // =========================================================================
  {
    const ws: XLSXStyle.WorkSheet = {};
    const merges: XLSXStyle.Range[] = [];
    const rowsMeta: XLSXStyle.RowInfo[] = [];

    const headers = [
      'Orden',
      'Sección',
      'Tipo Registro',
      'Etiqueta',
      'Nombre Técnico',
      'Tipo de Dato',
      'Longitud',
      'Pos. Inicio',
      'Pos. Fin',
      'Obligatorio',
      'Máscara / Formato',
      'Decimales',
      'Valores Permitidos',
      'Evidencia',
      'Referencia Documental',
    ];

    writeBannerRows({
      ws,
      colCount: headers.length,
      title: `TÓTAL REPORT® · Diccionario de Campos — ${input.outputName || 'Salida Regulatoria'}`,
      subtitle: `${input.fields.length} campo(s) definido(s) · Familia ${input.family} · ${delimiterLabel} · ${input.formatSettings.encoding}`,
      merges,
      rowsMeta,
    });

    const border = makeThinBorder('CBD5E1');
    const headerRowIdx = 3;
    headers.forEach((h, cIdx) => {
      setStyledCell(ws, headerRowIdx, cIdx, h, {
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: 'FFFFFF' } },
        fill: { patternType: 'solid', fgColor: { rgb: '1E3A5F' } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: {
          ...border,
          bottom: { style: 'medium', color: { rgb: '0F1F38' } },
        },
      });
    });
    rowsMeta[headerRowIdx] = { hpt: 25 };

    const centeredCols = new Set([0, 2, 5, 6, 7, 8, 9, 11]);
    const monoCols = new Set([0, 2, 4, 6, 7, 8, 10, 11]);

    input.fields.forEach((f, idx) => {
      const rIdx = headerRowIdx + 1 + idx;
      const rowBg = idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
      const rowValues: Array<string | number> = [
        f.order || idx + 1,
        f.recordSection || 'Detalle',
        f.recordTypeCode || '',
        f.label,
        f.technicalName,
        f.dataType,
        f.length,
        f.startPosition ?? '',
        f.endPosition ?? '',
        f.required ? 'Sí' : 'No',
        f.formatMask || '',
        f.scale ?? '',
        (f.allowedValues || []).join(' | '),
        f.evidenceLevel || f.evidenceState || '',
        f.documentLocation || f.evidenceSourceRef || '',
      ];

      rowValues.forEach((val, cIdx) => {
        let fillRgb = rowBg;
        let fontRgb = '0F172A';
        let bold = cIdx === 3;

        if (cIdx === 9 && val === 'Sí') {
          fillRgb = 'DCFCE7';
          fontRgb = '166534';
          bold = true;
        } else if (cIdx === 13 && String(val).includes('Explícito')) {
          fillRgb = 'DBEAFE';
          fontRgb = '1E40AF';
          bold = true;
        } else if (cIdx === 13 && String(val).includes('Pendiente')) {
          fillRgb = 'FEF3C7';
          fontRgb = '92400E';
          bold = true;
        }

        setStyledCell(ws, rIdx, cIdx, val, {
          font: {
            name: monoCols.has(cIdx) ? 'Consolas' : 'Calibri',
            sz: monoCols.has(cIdx) ? 9.5 : 10,
            bold,
            color: { rgb: fontRgb },
          },
          fill: { patternType: 'solid', fgColor: { rgb: fillRgb } },
          alignment: {
            horizontal: centeredCols.has(cIdx) ? 'center' : 'left',
            vertical: 'center',
            wrapText: cIdx === 3 || cIdx === 12 || cIdx === 14,
          },
          border,
        });
      });

      rowsMeta[rIdx] = { hpt: 21 };
    });

    ws['!cols'] = [
      { wch: 8 },
      { wch: 16 },
      { wch: 13 },
      { wch: 30 },
      { wch: 26 },
      { wch: 13 },
      { wch: 10 },
      { wch: 11 },
      { wch: 10 },
      { wch: 12 },
      { wch: 17 },
      { wch: 10 },
      { wch: 24 },
      { wch: 16 },
      { wch: 36 },
    ];
    ws['!rows'] = rowsMeta;
    ws['!merges'] = merges;
    if (input.fields.length > 0) {
      ws['!autofilter'] = {
        ref: XLSX.utils.encode_range({
          s: { r: headerRowIdx, c: 0 },
          e: { r: headerRowIdx + input.fields.length, c: headers.length - 1 },
        }),
      };
    }
    finalizeSheetRange(ws, headerRowIdx + 1 + input.fields.length, headers.length);
    XLSX.utils.book_append_sheet(wb, ws, 'Diccionario_Campos');
  }

  // =========================================================================
  // SHEET 4: Validaciones (Preserved when present & formatted)
  // =========================================================================
  if (input.validationRules && input.validationRules.length > 0) {
    const ws: XLSXStyle.WorkSheet = {};
    const merges: XLSXStyle.Range[] = [];
    const rowsMeta: XLSXStyle.RowInfo[] = [];

    const headers = [
      'Código',
      'Nombre',
      'Capa / Categoría',
      'Severidad',
      'Condición',
      'Mensaje Diagnóstico',
      'Referencia',
    ];

    writeBannerRows({
      ws,
      colCount: headers.length,
      title: `TÓTAL REPORT® · Reglas de Validación — ${input.outputName || 'Salida Regulatoria'}`,
      subtitle: `${input.validationRules.length} regla(s) configurada(s) para control de calidad y cumplimiento`,
      merges,
      rowsMeta,
    });

    const border = makeThinBorder('CBD5E1');
    const headerRowIdx = 3;
    headers.forEach((h, cIdx) => {
      setStyledCell(ws, headerRowIdx, cIdx, h, {
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: 'FFFFFF' } },
        fill: { patternType: 'solid', fgColor: { rgb: '1E3A5F' } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border,
      });
    });
    rowsMeta[headerRowIdx] = { hpt: 24 };

    input.validationRules.forEach((rule, idx) => {
      const rIdx = headerRowIdx + 1 + idx;
      const rowBg = idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
      const vals = [
        rule.code,
        rule.name,
        rule.layer,
        rule.severity,
        rule.conditionExpression,
        rule.diagnosticMessage,
        rule.evidenceSourceRef || '',
      ];
      vals.forEach((val, cIdx) => {
        let fillRgb = rowBg;
        let fontRgb = '0F172A';
        let bold = cIdx === 0 || cIdx === 1;
        if (cIdx === 3) {
          if (val === 'Bloqueante') {
            fillRgb = 'FEE2E2';
            fontRgb = '991B1B';
            bold = true;
          } else {
            fillRgb = 'FEF3C7';
            fontRgb = '92400E';
            bold = true;
          }
        }
        setStyledCell(ws, rIdx, cIdx, val, {
          font: {
            name: cIdx === 0 || cIdx === 4 ? 'Consolas' : 'Calibri',
            sz: cIdx === 0 || cIdx === 4 ? 9.5 : 10,
            bold,
            color: { rgb: fontRgb },
          },
          fill: { patternType: 'solid', fgColor: { rgb: fillRgb } },
          alignment: {
            horizontal: cIdx === 0 || cIdx === 3 ? 'center' : 'left',
            vertical: 'center',
            wrapText: true,
          },
          border,
        });
      });
      rowsMeta[rIdx] = { hpt: 24 };
    });

    ws['!cols'] = [
      { wch: 14 },
      { wch: 28 },
      { wch: 24 },
      { wch: 14 },
      { wch: 36 },
      { wch: 44 },
      { wch: 28 },
    ];
    ws['!rows'] = rowsMeta;
    ws['!merges'] = merges;
    ws['!autofilter'] = {
      ref: XLSX.utils.encode_range({
        s: { r: headerRowIdx, c: 0 },
        e: { r: headerRowIdx + input.validationRules.length, c: headers.length - 1 },
      }),
    };
    finalizeSheetRange(ws, headerRowIdx + 1 + input.validationRules.length, headers.length);
    XLSX.utils.book_append_sheet(wb, ws, 'Validaciones');
  }

  // =========================================================================
  // SHEET 5: Pendientes_Normativos (Preserved when present & formatted)
  // =========================================================================
  const uninterpreted = input.interpretation?.uninterpretedItems || [];
  if (uninterpreted.length > 0) {
    const ws: XLSXStyle.WorkSheet = {};
    const merges: XLSXStyle.Range[] = [];
    const rowsMeta: XLSXStyle.RowInfo[] = [];

    const headers = ['Aspecto', 'Categoría', 'Motivo', 'Acción Recomendada'];

    writeBannerRows({
      ws,
      colCount: headers.length,
      title: `TÓTAL REPORT® · Pendientes Normativos por Confirmar`,
      subtitle: `${uninterpreted.length} punto(s) sin evidencia completa en los anexos cargados`,
      merges,
      rowsMeta,
      bannerBg: '78350F',
      subBannerBg: '92400E',
    });

    const border = makeThinBorder('E5D5B5');
    const headerRowIdx = 3;
    headers.forEach((h, cIdx) => {
      setStyledCell(ws, headerRowIdx, cIdx, h, {
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: 'FFFFFF' } },
        fill: { patternType: 'solid', fgColor: { rgb: '92400E' } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border,
      });
    });
    rowsMeta[headerRowIdx] = { hpt: 24 };

    uninterpreted.forEach((item, idx) => {
      const rIdx = headerRowIdx + 1 + idx;
      const rowBg = idx % 2 === 0 ? 'FFFBEB' : 'FEF3C7';
      [item.aspect, item.category, item.reason, item.recommendedAction].forEach(
        (val, cIdx) => {
          setStyledCell(ws, rIdx, cIdx, val, {
            font: {
              name: 'Calibri',
              sz: 10,
              bold: cIdx === 0,
              color: { rgb: '451A03' },
            },
            fill: { patternType: 'solid', fgColor: { rgb: rowBg } },
            alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
            border,
          });
        }
      );
      rowsMeta[rIdx] = { hpt: 28 };
    });

    ws['!cols'] = [{ wch: 28 }, { wch: 26 }, { wch: 46 }, { wch: 46 }];
    ws['!rows'] = rowsMeta;
    ws['!merges'] = merges;
    finalizeSheetRange(ws, headerRowIdx + 1 + uninterpreted.length, headers.length);
    XLSX.utils.book_append_sheet(wb, ws, 'Pendientes_Normativos');
  }

  const rawBuffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return {
    fileName: `${base}_estructura_procesada.xlsx`,
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    bytes: new Uint8Array(rawBuffer),
  };
}

/**
 * Triggers a browser file download for the processed output structure in XLSX, CSV, or JSON format.
 */
export function triggerProcessedStructureDownload(
  input: ProcessedStructureExportInput,
  format: ProcessedStructureExportFormat
): string {
  let fileName = '';
  let blob: Blob;

  if (format === 'xlsx') {
    const artifact = buildProcessedStructureXlsxExport(input);
    fileName = artifact.fileName;
    blob = new Blob([artifact.bytes.slice().buffer], { type: artifact.mimeType });
  } else if (format === 'csv') {
    const artifact = buildProcessedStructureCsvDictionaryExport(input);
    fileName = artifact.fileName;
    blob = new Blob([artifact.content], { type: artifact.mimeType });
  } else {
    const artifact = buildProcessedStructureJsonExport(input);
    fileName = artifact.fileName;
    blob = new Blob([artifact.content], { type: artifact.mimeType });
  }

  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // Non-blocking fallback in headless or restricted environments
  }

  return fileName;
}
