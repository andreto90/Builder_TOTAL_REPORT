/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { jsPDF } from 'jspdf';
import {
  MANUAL_CHAPTERS,
  MANUAL_DIAGRAM_META,
  MANUAL_METADATA,
  MANUAL_PARTS,
  getChaptersByPart,
  type ManualCallout,
  type ManualChapter,
  type ManualPartMeta,
  type ManualTable,
} from '../domain/functionalManualContent';
import {
  loadPublicImageAsGraphic,
  renderExecutiveDiagramToPng,
  type RasterizedGraphic,
} from './manualDiagramCanvas';

const PAGE_W = 210; // A4 portrait mm
const PAGE_H = 297;
const MARGIN_X = 16;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 178 mm
const TOP_Y = 22;
const BOTTOM_LIMIT = PAGE_H - 20;

const COLORS = {
  navy: [15, 31, 56] as const,
  navyMid: [30, 58, 95] as const,
  accent: [30, 78, 140] as const,
  ink: [30, 41, 59] as const,
  muted: [71, 85, 105] as const,
  subtle: [100, 116, 139] as const,
  border: [203, 213, 225] as const,
  borderSoft: [226, 232, 240] as const,
  surface: [248, 250, 252] as const,
  accentTint: [239, 246, 255] as const,
  successTint: [240, 253, 250] as const,
  successInk: [15, 118, 110] as const,
  warnTint: [255, 251, 235] as const,
  warnInk: [146, 64, 14] as const,
  white: [255, 255, 255] as const,
};

/**
 * Ensures every character fits WinAnsi/Latin-1 encoding supported by jsPDF's built-in Helvetica font,
 * preventing garbled glyph substitution while preserving all Spanish diacritics and ®.
 */
function sanitizePdfText(text: string): string {
  return text
    .replace(/⇄/g, '<->')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/–/g, '-')
    .replace(/—/g, ' - ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/✓/g, 'OK')
    .replace(/\u00A0/g, ' ');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

class PdfManualBuilder {
  private doc: jsPDF;
  private y = TOP_Y;

  constructor() {
    this.doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    this.doc.setProperties({
      title: sanitizePdfText(MANUAL_METADATA.documentTitle),
      subject: sanitizePdfText(MANUAL_METADATA.documentSubtitle),
      author: 'TÓTAL REPORT®',
      creator: 'TÓTAL REPORT® · Centro de Ayuda',
    });
  }

  private addPage(): void {
    this.doc.addPage();
    this.y = TOP_Y;
  }

  private ensureSpace(requiredMm: number): void {
    if (this.y + requiredMm > BOTTOM_LIMIT) {
      this.addPage();
    }
  }

  public renderCoverPage(): void {
    const doc = this.doc;

    // Top corporate navy hero banner
    doc.setFillColor(...COLORS.navy);
    doc.rect(0, 0, PAGE_W, 88, 'F');
    doc.setFillColor(...COLORS.accent);
    doc.rect(0, 88, PAGE_W, 3.2, 'F');

    // Product label
    doc.setTextColor(147, 197, 253);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(sanitizePdfText(MANUAL_METADATA.productName.toUpperCase()), MARGIN_X, 24);

    // Document Title
    doc.setTextColor(...COLORS.white);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    const titleLines = doc.splitTextToSize(
      sanitizePdfText(MANUAL_METADATA.documentTitle),
      CONTENT_W
    );
    doc.text(titleLines, MARGIN_X, 37);

    // Document Subtitle positioned cleanly below title lines
    const subtitleY = 37 + titleLines.length * 8.2 + 2.5;
    doc.setTextColor(226, 232, 240);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.2);
    const subLines = doc.splitTextToSize(
      sanitizePdfText(MANUAL_METADATA.documentSubtitle),
      CONTENT_W
    );
    doc.text(subLines, MARGIN_X, subtitleY);

    // Edition line inside hero
    doc.setTextColor(191, 219, 254);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.text(
      sanitizePdfText(
        `${MANUAL_METADATA.version}  ·  ${MANUAL_METADATA.editionDate}  ·  Documentación Oficial Ilustrada`
      ),
      MARGIN_X,
      81
    );

    // 4-stat executive KPI strip
    let y = 102;
    const gap = 4;
    const cardW = (CONTENT_W - gap * 3) / 4;
    const cardH = 27;

    MANUAL_METADATA.stats.forEach((st, idx) => {
      const x = MARGIN_X + idx * (cardW + gap);
      doc.setFillColor(...COLORS.surface);
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.3);
      doc.roundedRect(x, y, cardW, cardH, 2, 2, 'FD');

      doc.setTextColor(...COLORS.accent);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text(sanitizePdfText(st.value), x + 3.5, y + 9.5);

      doc.setTextColor(...COLORS.navy);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(sanitizePdfText(st.label), x + 3.5, y + 15);

      doc.setTextColor(...COLORS.muted);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      const detLines = doc.splitTextToSize(sanitizePdfText(st.detail), cardW - 7);
      doc.text(detLines.slice(0, 2), x + 3.5, y + 19.5);
    });

    // Scope summary box (dynamic height so wrapped text never clips)
    y += cardH + 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    const scopeLines = doc.splitTextToSize(
      sanitizePdfText(MANUAL_METADATA.scopeSummary),
      CONTENT_W - 8
    );
    const scopeBoxH = Math.max(17, 9.5 + scopeLines.length * 3.7);
    doc.setFillColor(...COLORS.accentTint);
    doc.setDrawColor(191, 219, 254);
    doc.setLineWidth(0.3);
    doc.roundedRect(MARGIN_X, y, CONTENT_W, scopeBoxH, 2, 2, 'FD');

    doc.setTextColor(...COLORS.navy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text('ALCANCE Y ESTRUCTURA DEL DOCUMENTO', MARGIN_X + 4, y + 5.6);

    doc.setTextColor(...COLORS.ink);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    doc.text(scopeLines, MARGIN_X + 4, y + 10.5);

    // Table of Contents cleanly split into Parte I (Manual Funcional) and Parte II (Anexo Diseño UX y Desarrollo)
    y += scopeBoxH + 6.5;
    doc.setTextColor(...COLORS.navy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.text('Índice de Contenidos', MARGIN_X, y);
    y += 2.6;
    doc.setDrawColor(...COLORS.accent);
    doc.setLineWidth(0.5);
    doc.line(MARGIN_X, y, MARGIN_X + 42, y);
    y += 5;

    const renderTocPartGroup = (partMeta: ManualPartMeta, items: ManualChapter[]) => {
      doc.setFillColor(...COLORS.accentTint);
      doc.rect(MARGIN_X, y - 3.3, CONTENT_W, 5.8, 'F');
      doc.setTextColor(...COLORS.accent);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.text(
        sanitizePdfText(`${partMeta.code} - ${partMeta.label.toUpperCase()}`),
        MARGIN_X + 2.5,
        y + 0.7
      );
      y += 6.2;

      items.forEach((ch, idx) => {
        const rowH = 10.6;
        if (idx % 2 === 0) {
          doc.setFillColor(...COLORS.surface);
          doc.rect(MARGIN_X, y - 3.3, CONTENT_W, rowH, 'F');
        }
        doc.setDrawColor(...COLORS.borderSoft);
        doc.setLineWidth(0.2);
        doc.line(MARGIN_X, y + rowH - 3.3, MARGIN_X + CONTENT_W, y + rowH - 3.3);

        const badgeFill: readonly [number, number, number] =
          ch.part === 'design-engineering' ? COLORS.navyMid : COLORS.navy;
        doc.setFillColor(badgeFill[0], badgeFill[1], badgeFill[2]);
        doc.roundedRect(MARGIN_X + 2, y - 2.1, 8.5, 5.6, 1, 1, 'F');
        doc.setTextColor(...COLORS.white);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.text(ch.number, MARGIN_X + 6.25, y + 1.8, { align: 'center' });

        doc.setTextColor(...COLORS.navy);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.7);
        const titleLine = doc.splitTextToSize(sanitizePdfText(ch.title), CONTENT_W - 15)[0] || '';
        doc.text(titleLine, MARGIN_X + 13, y + 1.1);

        doc.setTextColor(...COLORS.muted);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        const sumTrunc = doc.splitTextToSize(sanitizePdfText(ch.summary), CONTENT_W - 15)[0] || '';
        doc.text(sumTrunc, MARGIN_X + 13, y + 5.2);

        y += rowH;
      });
      y += 2.6;
    };

    renderTocPartGroup(MANUAL_PARTS.functional, getChaptersByPart('functional'));
    renderTocPartGroup(
      MANUAL_PARTS['design-engineering'],
      getChaptersByPart('design-engineering')
    );

    // Cover footer notice
    doc.setTextColor(...COLORS.subtle);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(
      sanitizePdfText(
        'Parte I: Manual Funcional (01-06) | Parte II: Anexo Principios de Diseño UX y Buenas Prácticas (07-08) | 3 gráficos + 7 capturas reales.'
      ),
      MARGIN_X,
      PAGE_H - 10
    );
  }

  public renderPartDividerPage(partMeta: ManualPartMeta): void {
    this.addPage();
    const doc = this.doc;

    doc.setFillColor(...COLORS.navyMid);
    doc.roundedRect(MARGIN_X, 66, CONTENT_W, 92, 3, 3, 'F');
    doc.setFillColor(...COLORS.accent);
    doc.rect(MARGIN_X, 155, CONTENT_W, 3, 'F');

    doc.setTextColor(147, 197, 253);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(
      sanitizePdfText(`${partMeta.code}  ·  SECCIÓN INDEPENDIENTE DEL MANUAL FUNCIONAL`),
      MARGIN_X + 10,
      86
    );

    doc.setTextColor(...COLORS.white);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    const tLines = doc.splitTextToSize(sanitizePdfText(partMeta.title), CONTENT_W - 20);
    doc.text(tLines, MARGIN_X + 10, 102);

    doc.setTextColor(226, 232, 240);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const dLines = doc.splitTextToSize(sanitizePdfText(partMeta.description), CONTENT_W - 20);
    doc.text(dLines, MARGIN_X + 10, 128);

    // Summary note below card
    doc.setFillColor(...COLORS.surface);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(MARGIN_X, 174, CONTENT_W, 34, 2, 2, 'FD');
    doc.setTextColor(...COLORS.navy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Contenido de este apartado independiente', MARGIN_X + 8, 184);
    doc.setTextColor(...COLORS.ink);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      sanitizePdfText(
        '- Apartado 07 (Anexo A): Principios de Diseño Visual y Experiencia de Usuario (UI / UX).'
      ),
      MARGIN_X + 8,
      193
    );
    doc.text(
      sanitizePdfText(
        '- Apartado 08 (Anexo B): Buenas Prácticas de Desarrollo, Arquitectura e Ingeniería de Calidad.'
      ),
      MARGIN_X + 8,
      201
    );
  }

  public renderChapterHeader(chapter: ManualChapter): void {
    this.addPage();
    const doc = this.doc;
    const partMeta = MANUAL_PARTS[chapter.part];
    const unitLabel = chapter.part === 'design-engineering' ? 'APARTADO' : 'CAPÍTULO';

    // Chapter banner
    const bannerFill: readonly [number, number, number] =
      chapter.part === 'design-engineering' ? COLORS.navyMid : COLORS.navy;
    doc.setFillColor(bannerFill[0], bannerFill[1], bannerFill[2]);
    doc.roundedRect(MARGIN_X, this.y, CONTENT_W, 20, 2, 2, 'F');

    doc.setTextColor(147, 197, 253);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.text(
      sanitizePdfText(
        `${partMeta.code}  ·  ${unitLabel} ${chapter.number}  ·  ${chapter.audience.toUpperCase()}`
      ),
      MARGIN_X + 5,
      this.y + 6.5
    );

    doc.setTextColor(...COLORS.white);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.6);
    const titleLines = doc.splitTextToSize(sanitizePdfText(chapter.title), CONTENT_W - 10);
    doc.text(titleLines[0] || '', MARGIN_X + 5, this.y + 14.4);

    this.y += 24;

    // Summary line
    doc.setFillColor(...COLORS.surface);
    doc.setDrawColor(...COLORS.borderSoft);
    doc.setLineWidth(0.25);
    const summaryLines = doc.splitTextToSize(sanitizePdfText(chapter.summary), CONTENT_W - 8);
    const boxH = summaryLines.length * 4.4 + 5;
    doc.roundedRect(MARGIN_X, this.y, CONTENT_W, boxH, 1.5, 1.5, 'FD');

    doc.setTextColor(...COLORS.muted);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.8);
    doc.text(summaryLines, MARGIN_X + 4, this.y + 5.2);

    this.y += boxH + 6;
  }

  public renderSubsectionTitle(title: string): void {
    this.ensureSpace(14);
    const doc = this.doc;
    doc.setTextColor(...COLORS.accent);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(sanitizePdfText(title), MARGIN_X, this.y + 4);
    doc.setDrawColor(...COLORS.borderSoft);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, this.y + 6, MARGIN_X + CONTENT_W, this.y + 6);
    this.y += 10.5;
  }

  public renderParagraph(text: string): void {
    const doc = this.doc;
    doc.setTextColor(...COLORS.ink);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.4);
    const lines = doc.splitTextToSize(sanitizePdfText(text), CONTENT_W);
    const lineH = 4.6;

    for (const line of lines) {
      this.ensureSpace(lineH + 1);
      doc.text(line, MARGIN_X, this.y);
      this.y += lineH;
    }
    this.y += 2.6;
  }

  public renderBullets(bullets: Array<{ lead?: string; text: string }>): void {
    const doc = this.doc;
    const lineH = 4.5;
    const textX = MARGIN_X + 5.5;
    const textW = CONTENT_W - 5.5;

    for (const item of bullets) {
      const fullText = item.lead ? `${item.lead} ${item.text}` : item.text;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      const lines = doc.splitTextToSize(sanitizePdfText(fullText), textW);
      const blockH = lines.length * lineH + 2;
      this.ensureSpace(Math.min(blockH, 18));

      // Bullet dot
      doc.setFillColor(...COLORS.accent);
      doc.circle(MARGIN_X + 2, this.y - 1.2, 0.9, 'F');

      if (item.lead) {
        const cleanLead = sanitizePdfText(item.lead);
        const cleanBody = sanitizePdfText(item.text);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...COLORS.navy);
        const leadW = doc.getTextWidth(cleanLead + ' ');

        if (leadW < textW * 0.72) {
          // Print lead bold + first chunk of body on line 1, then wrap rest
          doc.text(cleanLead, textX, this.y);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(...COLORS.ink);
          const firstLineMaxW = textW - leadW;
          const words = cleanBody.split(' ');
          let firstLine = '';
          let splitIdx = 0;
          for (let i = 0; i < words.length; i++) {
            const candidate = firstLine ? `${firstLine} ${words[i]}` : words[i];
            if (doc.getTextWidth(candidate) <= firstLineMaxW) {
              firstLine = candidate;
              splitIdx = i + 1;
            } else {
              break;
            }
          }
          if (firstLine) {
            doc.text(firstLine, textX + leadW, this.y);
          }
          this.y += lineH;
          const rest = words.slice(splitIdx).join(' ');
          if (rest) {
            const restLines = doc.splitTextToSize(rest, textW);
            for (const rl of restLines) {
              this.ensureSpace(lineH + 1);
              doc.text(rl, textX, this.y);
              this.y += lineH;
            }
          }
        } else {
          // Long lead-in: bold lead lines, then normal body lines
          const leadLines = doc.splitTextToSize(cleanLead, textW);
          for (const ll of leadLines) {
            this.ensureSpace(lineH + 1);
            doc.text(ll, textX, this.y);
            this.y += lineH;
          }
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(...COLORS.ink);
          const bodyLines = doc.splitTextToSize(cleanBody, textW);
          for (const bl of bodyLines) {
            this.ensureSpace(lineH + 1);
            doc.text(bl, textX, this.y);
            this.y += lineH;
          }
        }
      } else {
        doc.setTextColor(...COLORS.ink);
        for (const ln of lines) {
          this.ensureSpace(lineH + 1);
          doc.text(ln, textX, this.y);
          this.y += lineH;
        }
      }
      this.y += 1.6;
    }
    this.y += 1.5;
  }

  public renderTable(table: ManualTable): void {
    const doc = this.doc;
    const colCount = table.headers.length;

    // Intelligent column widths for 3-col and 4-col tables
    let colWidths: number[];
    if (colCount === 3) {
      const firstNarrow = table.headers[0].length <= 8;
      colWidths = firstNarrow
        ? [18, 44, CONTENT_W - 62]
        : [46, 56, CONTENT_W - 102];
    } else if (colCount === 4) {
      colWidths = [28, 48, 48, CONTENT_W - 124];
    } else {
      const equal = CONTENT_W / colCount;
      colWidths = Array.from({ length: colCount }, () => equal);
    }

    if (table.title) {
      this.ensureSpace(16);
      doc.setTextColor(...COLORS.navy);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.text(sanitizePdfText(table.title), MARGIN_X, this.y);
      this.y += 4;
    }

    const drawHeaderRow = () => {
      const headerH = 7.6;
      this.ensureSpace(headerH + 8);
      doc.setFillColor(...COLORS.navyMid);
      doc.rect(MARGIN_X, this.y, CONTENT_W, headerH, 'F');
      doc.setTextColor(...COLORS.white);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);

      let cx = MARGIN_X;
      table.headers.forEach((h, idx) => {
        const lines = doc.splitTextToSize(sanitizePdfText(h), colWidths[idx] - 4);
        doc.text(lines[0] || '', cx + 2.2, this.y + 5.1);
        cx += colWidths[idx];
      });
      this.y += headerH;
    };

    drawHeaderRow();

    const lineH = 3.9;
    table.rows.forEach((row, rIdx) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      const cellLines = row.map((cell, cIdx) => {
        if (cIdx === 0) doc.setFont('helvetica', 'bold');
        else doc.setFont('helvetica', 'normal');
        return doc.splitTextToSize(sanitizePdfText(cell), colWidths[cIdx] - 4.4);
      });
      const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
      const rowH = maxLines * lineH + 4;

      if (this.y + rowH > BOTTOM_LIMIT) {
        this.addPage();
        drawHeaderRow();
      }

      // Row zebra background
      if (rIdx % 2 === 1) {
        doc.setFillColor(...COLORS.surface);
        doc.rect(MARGIN_X, this.y, CONTENT_W, rowH, 'F');
      } else {
        doc.setFillColor(...COLORS.white);
        doc.rect(MARGIN_X, this.y, CONTENT_W, rowH, 'F');
      }

      // Crisp cell borders
      doc.setDrawColor(...COLORS.borderSoft);
      doc.setLineWidth(0.2);
      doc.rect(MARGIN_X, this.y, CONTENT_W, rowH, 'S');

      let cx = MARGIN_X;
      cellLines.forEach((lines, cIdx) => {
        if (cIdx > 0) {
          doc.line(cx, this.y, cx, this.y + rowH);
        }
        if (cIdx === 0) {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(...COLORS.navy);
        } else {
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(...COLORS.ink);
        }
        doc.setFontSize(8);
        doc.text(lines, cx + 2.2, this.y + 4.4);
        cx += colWidths[cIdx];
      });

      this.y += rowH;
    });

    this.y += 5;
  }

  public renderCallout(callout: ManualCallout): void {
    const doc = this.doc;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    const bodyLines = doc.splitTextToSize(sanitizePdfText(callout.body), CONTENT_W - 10);
    const boxH = 8.5 + bodyLines.length * 4.2 + 3.5;

    this.ensureSpace(boxH + 4);

    const bg: readonly [number, number, number] =
      callout.tone === 'warning'
        ? COLORS.warnTint
        : callout.tone === 'success'
        ? COLORS.successTint
        : COLORS.accentTint;
    const titleColor: readonly [number, number, number] =
      callout.tone === 'warning'
        ? COLORS.warnInk
        : callout.tone === 'success'
        ? COLORS.successInk
        : COLORS.navy;

    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(MARGIN_X, this.y, CONTENT_W, boxH, 2, 2, 'FD');

    doc.setTextColor(titleColor[0], titleColor[1], titleColor[2]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.text(sanitizePdfText(callout.title), MARGIN_X + 5, this.y + 6);

    doc.setTextColor(...COLORS.ink);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(bodyLines, MARGIN_X + 5, this.y + 11.2);

    this.y += boxH + 5;
  }

  public renderGraphicFigure(
    graphic: RasterizedGraphic,
    label: string,
    title: string,
    caption: string,
    maxHeightMm = 104
  ): void {
    const doc = this.doc;
    const aspect = graphic.height / Math.max(1, graphic.width);
    let drawW = CONTENT_W;
    let drawH = drawW * aspect;
    if (drawH > maxHeightMm) {
      drawH = maxHeightMm;
      drawW = drawH / aspect;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const capLines = doc.splitTextToSize(sanitizePdfText(caption), CONTENT_W - 4);
    const captionBlockH = 5.5 + capLines.length * 3.8 + 4;
    const totalH = drawH + captionBlockH + 4;

    this.ensureSpace(totalH);

    const drawX = MARGIN_X + (CONTENT_W - drawW) / 2;

    // Subtle crisp frame around graphic
    doc.setFillColor(...COLORS.white);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.35);
    doc.rect(drawX - 0.6, this.y - 0.6, drawW + 1.2, drawH + 1.2, 'FD');

    doc.addImage(graphic.dataUrl, 'PNG', drawX, this.y, drawW, drawH, undefined, 'FAST');
    this.y += drawH + 4.8;

    // Caption header
    doc.setTextColor(...COLORS.navy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.text(sanitizePdfText(`${label} - ${title}`), MARGIN_X, this.y);
    this.y += 4;

    doc.setTextColor(...COLORS.muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.9);
    doc.text(capLines, MARGIN_X, this.y);
    this.y += capLines.length * 3.8 + 4.5;
  }

  public applyHeadersAndFooters(): void {
    const doc = this.doc;
    const totalPages = doc.getNumberOfPages();
    for (let page = 2; page <= totalPages; page++) {
      doc.setPage(page);

      // Running top header
      doc.setDrawColor(...COLORS.borderSoft);
      doc.setLineWidth(0.25);
      doc.line(MARGIN_X, 14, PAGE_W - MARGIN_X, 14);

      doc.setTextColor(...COLORS.navy);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.text(
        sanitizePdfText(`TÓTAL REPORT® · ${MANUAL_METADATA.documentTitle}`),
        MARGIN_X,
        11.2
      );
      doc.setTextColor(...COLORS.subtle);
      doc.setFont('helvetica', 'normal');
      doc.text(sanitizePdfText(MANUAL_METADATA.version), PAGE_W - MARGIN_X, 11.2, {
        align: 'right',
      });

      // Running bottom footer
      doc.setDrawColor(...COLORS.borderSoft);
      doc.line(MARGIN_X, PAGE_H - 13.5, PAGE_W - MARGIN_X, PAGE_H - 13.5);

      doc.setTextColor(...COLORS.subtle);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.text(
        sanitizePdfText(`Documento Corporativo · ${MANUAL_METADATA.editionDate}`),
        MARGIN_X,
        PAGE_H - 9
      );
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...COLORS.navy);
      doc.text(`Página ${page} de ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 9, {
        align: 'right',
      });
    }
  }

  public toBlob(): Blob {
    return this.doc.output('blob');
  }
}

export async function generateAndDownloadPdfManual(): Promise<string> {
  const filename = 'Manual_Funcional_Total_Report.pdf';
  const builder = new PdfManualBuilder();
  builder.renderCoverPage();

  // Preload all real screenshots concurrently so generation is snappy
  const figureSrcs = new Set<string>();
  for (const ch of MANUAL_CHAPTERS) {
    for (const sub of ch.subsections) {
      if (sub.figure?.src) figureSrcs.add(sub.figure.src);
    }
  }

  const imageMap = new Map<string, RasterizedGraphic | null>();
  await Promise.all(
    Array.from(figureSrcs).map(async (src) => {
      const loaded = await loadPublicImageAsGraphic(src);
      imageMap.set(src, loaded);
    })
  );

  let renderedPart2Divider = false;
  for (const chapter of MANUAL_CHAPTERS) {
    if (chapter.part === 'design-engineering' && !renderedPart2Divider) {
      builder.renderPartDividerPage(MANUAL_PARTS['design-engineering']);
      renderedPart2Divider = true;
    }
    builder.renderChapterHeader(chapter);

    for (const sub of chapter.subsections) {
      builder.renderSubsectionTitle(sub.title);

      if (sub.paragraphs) {
        for (const p of sub.paragraphs) {
          builder.renderParagraph(p);
        }
      }

      if (sub.bullets && sub.bullets.length > 0) {
        builder.renderBullets(sub.bullets);
      }

      if (sub.diagramId) {
        const meta = MANUAL_DIAGRAM_META[sub.diagramId];
        const diagramGraphic = renderExecutiveDiagramToPng(sub.diagramId);
        builder.renderGraphicFigure(
          diagramGraphic,
          meta.figureCode,
          meta.title,
          meta.caption,
          76
        );
      }

      if (sub.table) {
        builder.renderTable(sub.table);
      }

      if (sub.callout) {
        builder.renderCallout(sub.callout);
      }

      if (sub.figure) {
        const screenshot = imageMap.get(sub.figure.src);
        if (screenshot) {
          builder.renderGraphicFigure(
            screenshot,
            sub.figure.figureNumber,
            sub.figure.title,
            `${sub.figure.caption} (${sub.figure.moduleTag})`,
            106
          );
        }
      }
    }
  }

  builder.applyHeadersAndFooters();
  const blob = builder.toBlob();
  triggerBlobDownload(blob, filename);
  return filename;
}
