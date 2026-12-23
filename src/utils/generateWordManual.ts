/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import {
  MANUAL_CHAPTERS,
  MANUAL_DIAGRAM_META,
  MANUAL_METADATA,
  MANUAL_PARTS,
  getChaptersByPart,
  type ManualCallout,
  type ManualTable,
} from '../domain/functionalManualContent';
import {
  loadPublicImageAsGraphic,
  renderExecutiveDiagramToPng,
  type RasterizedGraphic,
} from './manualDiagramCanvas';

const HEX = {
  navy: '0F1F38',
  navyMid: '1E3A5F',
  accent: '1E4E8C',
  ink: '1E293B',
  muted: '475569',
  subtle: '64748B',
  border: 'CBD5E1',
  borderSoft: 'E2E8F0',
  surface: 'F8FAFC',
  accentTint: 'EFF6FF',
  successTint: 'F0FDFA',
  successInk: '0F766E',
  warnTint: 'FFFBEB',
  warnInk: '92400E',
  white: 'FFFFFF',
};

const FONT_FAMILY = 'Calibri';

function buildTableBlock(table: ManualTable): Array<Paragraph | Table> {
  const blocks: Array<Paragraph | Table> = [];
  if (table.title) {
    blocks.push(
      new Paragraph({
        spacing: { before: 140, after: 80 },
        children: [
          new TextRun({
            text: table.title,
            bold: true,
            size: 19,
            color: HEX.navy,
            font: FONT_FAMILY,
          }),
        ],
      })
    );
  }

  const colCount = table.headers.length;
  const colPcts =
    colCount === 3
      ? table.headers[0].length <= 8
        ? [10, 25, 65]
        : [26, 32, 42]
      : colCount === 4
      ? [16, 28, 28, 28]
      : Array.from({ length: colCount }, () => Math.floor(100 / colCount));

  const headerRow = new TableRow({
    tableHeader: true,
    children: table.headers.map(
      (header, idx) =>
        new TableCell({
          width: { size: colPcts[idx], type: WidthType.PERCENTAGE },
          shading: { fill: HEX.navyMid, type: ShadingType.CLEAR },
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 100, bottom: 100, left: 120, right: 120 },
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: header,
                  bold: true,
                  color: HEX.white,
                  size: 18,
                  font: FONT_FAMILY,
                }),
              ],
            }),
          ],
        })
    ),
  });

  const dataRows = table.rows.map(
    (row, rIdx) =>
      new TableRow({
        children: row.map(
          (cell, cIdx) =>
            new TableCell({
              width: { size: colPcts[cIdx], type: WidthType.PERCENTAGE },
              shading:
                rIdx % 2 === 1
                  ? { fill: HEX.surface, type: ShadingType.CLEAR }
                  : { fill: HEX.white, type: ShadingType.CLEAR },
              verticalAlign: VerticalAlign.TOP,
              margins: { top: 85, bottom: 85, left: 120, right: 120 },
              children: [
                new Paragraph({
                  spacing: { after: 0 },
                  children: [
                    new TextRun({
                      text: cell,
                      bold: cIdx === 0,
                      color: cIdx === 0 ? HEX.navy : HEX.ink,
                      size: 18,
                      font: FONT_FAMILY,
                    }),
                  ],
                }),
              ],
            })
        ),
      })
  );

  blocks.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: {
        top: { style: BorderStyle.SINGLE, size: 6, color: HEX.navyMid },
        bottom: { style: BorderStyle.SINGLE, size: 6, color: HEX.border },
        left: { style: BorderStyle.SINGLE, size: 4, color: HEX.borderSoft },
        right: { style: BorderStyle.SINGLE, size: 4, color: HEX.borderSoft },
        insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: HEX.borderSoft },
        insideVertical: { style: BorderStyle.SINGLE, size: 4, color: HEX.borderSoft },
      },
      rows: [headerRow, ...dataRows],
    })
  );

  blocks.push(new Paragraph({ spacing: { after: 120 }, text: '' }));
  return blocks;
}

function buildCalloutBlock(callout: ManualCallout): Array<Paragraph | Table> {
  const fill =
    callout.tone === 'warning'
      ? HEX.warnTint
      : callout.tone === 'success'
      ? HEX.successTint
      : HEX.accentTint;
  const titleColor =
    callout.tone === 'warning'
      ? HEX.warnInk
      : callout.tone === 'success'
      ? HEX.successInk
      : HEX.navy;

  const box = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
      left: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
      right: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { fill, type: ShadingType.CLEAR },
            margins: { top: 120, bottom: 120, left: 160, right: 160 },
            children: [
              new Paragraph({
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: callout.title,
                    bold: true,
                    color: titleColor,
                    size: 19,
                    font: FONT_FAMILY,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: callout.body,
                    color: HEX.ink,
                    size: 18,
                    font: FONT_FAMILY,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  return [box, new Paragraph({ spacing: { after: 120 }, text: '' })];
}

function buildGraphicBlock(
  graphic: RasterizedGraphic,
  code: string,
  title: string,
  caption: string,
  targetWidthPx = 600
): Array<Paragraph | Table> {
  const aspect = graphic.height / Math.max(1, graphic.width);
  const width = targetWidthPx;
  const height = Math.round(targetWidthPx * aspect);

  const imageFrame = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
      left: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
      right: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { fill: HEX.white, type: ShadingType.CLEAR },
            margins: { top: 80, bottom: 80, left: 80, right: 80 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 0 },
                children: [
                  new ImageRun({
                    type: 'png',
                    data: graphic.bytes,
                    transformation: { width, height },
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const captionParagraph = new Paragraph({
    spacing: { before: 90, after: 180 },
    children: [
      new TextRun({
        text: `${code} — ${title}. `,
        bold: true,
        color: HEX.navy,
        size: 17,
        font: FONT_FAMILY,
      }),
      new TextRun({
        text: caption,
        italics: true,
        color: HEX.muted,
        size: 17,
        font: FONT_FAMILY,
      }),
    ],
  });

  return [imageFrame, captionParagraph];
}

export async function generateAndDownloadWordManual(): Promise<void> {
  // Preload all referenced real application screenshots concurrently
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

  const children: Array<Paragraph | Table> = [];

  // ---------------------------------------------------------------------------
  // 1. COVER PAGE
  // ---------------------------------------------------------------------------
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: HEX.navy },
        bottom: { style: BorderStyle.SINGLE, size: 24, color: HEX.accent },
        left: { style: BorderStyle.NONE, size: 0, color: HEX.navy },
        right: { style: BorderStyle.NONE, size: 0, color: HEX.navy },
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { fill: HEX.navy, type: ShadingType.CLEAR },
              margins: { top: 360, bottom: 320, left: 280, right: 280 },
              children: [
                new Paragraph({
                  spacing: { after: 120 },
                  children: [
                    new TextRun({
                      text: MANUAL_METADATA.productName.toUpperCase(),
                      bold: true,
                      color: '93C5FD',
                      size: 20,
                      font: FONT_FAMILY,
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { after: 140 },
                  children: [
                    new TextRun({
                      text: MANUAL_METADATA.documentTitle,
                      bold: true,
                      color: HEX.white,
                      size: 44,
                      font: FONT_FAMILY,
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { after: 180 },
                  children: [
                    new TextRun({
                      text: MANUAL_METADATA.documentSubtitle,
                      color: 'E2E8F0',
                      size: 22,
                      font: FONT_FAMILY,
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { after: 0 },
                  children: [
                    new TextRun({
                      text: `${MANUAL_METADATA.version}  ·  ${MANUAL_METADATA.editionDate}  ·  Documentación Oficial Ilustrada`,
                      bold: true,
                      color: 'BFDBFE',
                      size: 18,
                      font: FONT_FAMILY,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ spacing: { after: 180 }, text: '' }));

  // 4-column executive summary KPI table
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: {
        top: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
        left: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
        right: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
        insideVertical: { style: BorderStyle.SINGLE, size: 4, color: HEX.border },
      },
      rows: [
        new TableRow({
          children: MANUAL_METADATA.stats.map(
            (st) =>
              new TableCell({
                width: { size: 25, type: WidthType.PERCENTAGE },
                shading: { fill: HEX.surface, type: ShadingType.CLEAR },
                margins: { top: 120, bottom: 120, left: 110, right: 110 },
                children: [
                  new Paragraph({
                    spacing: { after: 40 },
                    children: [
                      new TextRun({
                        text: st.value,
                        bold: true,
                        color: HEX.accent,
                        size: 28,
                        font: FONT_FAMILY,
                      }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { after: 40 },
                    children: [
                      new TextRun({
                        text: st.label,
                        bold: true,
                        color: HEX.navy,
                        size: 17,
                        font: FONT_FAMILY,
                      }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { after: 0 },
                    children: [
                      new TextRun({
                        text: st.detail,
                        color: HEX.muted,
                        size: 15,
                        font: FONT_FAMILY,
                      }),
                    ],
                  }),
                ],
              })
          ),
        }),
      ],
    })
  );

  children.push(new Paragraph({ spacing: { after: 140 }, text: '' }));

  // Scope summary panel
  children.push(
    ...buildCalloutBlock({
      tone: 'info',
      title: 'Alcance de esta documentación',
      body: MANUAL_METADATA.scopeSummary,
    })
  );

  // Table of Contents on cover page split into Parte I and Parte II
  children.push(
    new Paragraph({
      spacing: { before: 80, after: 80 },
      children: [
        new TextRun({
          text: 'Índice de Contenidos',
          bold: true,
          color: HEX.navy,
          size: 26,
          font: FONT_FAMILY,
        }),
      ],
    })
  );

  children.push(
    ...buildTableBlock({
      title: `${MANUAL_PARTS.functional.code} — ${MANUAL_PARTS.functional.label}`,
      headers: ['Cap.', 'Título del capítulo', 'Alcance operativo'],
      rows: getChaptersByPart('functional').map((ch) => [ch.number, ch.title, ch.summary]),
    })
  );

  children.push(
    ...buildTableBlock({
      title: `${MANUAL_PARTS['design-engineering'].code} — ${MANUAL_PARTS['design-engineering'].label}`,
      headers: ['Apdo.', 'Anexo independiente', 'Alcance metodológico y técnico'],
      rows: getChaptersByPart('design-engineering').map((ch) => [ch.number, ch.title, ch.summary]),
    })
  );

  // ---------------------------------------------------------------------------
  // 2. CHAPTERS 01 – 06 (PARTE I) AND STANDALONE APPENDIX 07 – 08 (PARTE II)
  // ---------------------------------------------------------------------------
  let insertedPart2Divider = false;
  for (const chapter of MANUAL_CHAPTERS) {
    if (chapter.part === 'design-engineering' && !insertedPart2Divider) {
      insertedPart2Divider = true;
      const part2 = MANUAL_PARTS['design-engineering'];
      children.push(
        new Paragraph({
          children: [new PageBreak()],
        })
      );
      children.push(new Paragraph({ spacing: { before: 700 }, text: '' }));
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.NONE, size: 0, color: HEX.navyMid },
            bottom: { style: BorderStyle.SINGLE, size: 24, color: HEX.accent },
            left: { style: BorderStyle.NONE, size: 0, color: HEX.navyMid },
            right: { style: BorderStyle.NONE, size: 0, color: HEX.navyMid },
          },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  shading: { fill: HEX.navyMid, type: ShadingType.CLEAR },
                  margins: { top: 320, bottom: 320, left: 260, right: 260 },
                  children: [
                    new Paragraph({
                      spacing: { after: 100 },
                      children: [
                        new TextRun({
                          text: `${part2.code}  ·  SECCIÓN INDEPENDIENTE DEL MANUAL FUNCIONAL`,
                          bold: true,
                          color: '93C5FD',
                          size: 19,
                          font: FONT_FAMILY,
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 140 },
                      children: [
                        new TextRun({
                          text: part2.title,
                          bold: true,
                          color: HEX.white,
                          size: 36,
                          font: FONT_FAMILY,
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 0 },
                      children: [
                        new TextRun({
                          text: part2.description,
                          color: 'E2E8F0',
                          size: 20,
                          font: FONT_FAMILY,
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
      children.push(new Paragraph({ spacing: { after: 220 }, text: '' }));
      children.push(
        ...buildCalloutBlock({
          tone: 'info',
          title: 'Contenido de este apartado independiente',
          body: 'Apartado 07 (Anexo A): Principios de Diseño Visual y Experiencia de Usuario (UI / UX). Apartado 08 (Anexo B): Buenas Prácticas de Desarrollo, Arquitectura e Ingeniería de Calidad.',
        })
      );
    }

    children.push(
      new Paragraph({
        children: [new PageBreak()],
      })
    );

    const partMeta = MANUAL_PARTS[chapter.part];
    const headerFill = chapter.part === 'design-engineering' ? HEX.navyMid : HEX.navy;
    const unitLabel = chapter.part === 'design-engineering' ? 'APARTADO' : 'CAPÍTULO';

    // Chapter header banner
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.NONE, size: 0, color: headerFill },
          bottom: { style: BorderStyle.SINGLE, size: 12, color: HEX.accent },
          left: { style: BorderStyle.NONE, size: 0, color: headerFill },
          right: { style: BorderStyle.NONE, size: 0, color: headerFill },
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                shading: { fill: headerFill, type: ShadingType.CLEAR },
                margins: { top: 140, bottom: 140, left: 180, right: 180 },
                children: [
                  new Paragraph({
                    spacing: { after: 50 },
                    children: [
                      new TextRun({
                        text: `${partMeta.code}  ·  ${unitLabel} ${chapter.number}  ·  ${chapter.audience.toUpperCase()}`,
                        bold: true,
                        color: '93C5FD',
                        size: 16,
                        font: FONT_FAMILY,
                      }),
                    ],
                  }),
                  new Paragraph({
                    heading: HeadingLevel.HEADING_1,
                    spacing: { after: 0 },
                    children: [
                      new TextRun({
                        text: chapter.title,
                        bold: true,
                        color: HEX.white,
                        size: 28,
                        font: FONT_FAMILY,
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );

    children.push(
      new Paragraph({
        spacing: { before: 120, after: 160 },
        children: [
          new TextRun({
            text: chapter.summary,
            italics: true,
            color: HEX.muted,
            size: 19,
            font: FONT_FAMILY,
          }),
        ],
      })
    );

    for (const sub of chapter.subsections) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 180, after: 90 },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 4, color: HEX.borderSoft },
          },
          children: [
            new TextRun({
              text: sub.title,
              bold: true,
              color: HEX.accent,
              size: 23,
              font: FONT_FAMILY,
            }),
          ],
        })
      );

      if (sub.paragraphs) {
        for (const p of sub.paragraphs) {
          children.push(
            new Paragraph({
              spacing: { after: 110, line: 276 },
              children: [
                new TextRun({
                  text: p,
                  color: HEX.ink,
                  size: 20,
                  font: FONT_FAMILY,
                }),
              ],
            })
          );
        }
      }

      if (sub.bullets && sub.bullets.length > 0) {
        for (const bullet of sub.bullets) {
          const runs: TextRun[] = [];
          if (bullet.lead) {
            runs.push(
              new TextRun({
                text: `${bullet.lead} `,
                bold: true,
                color: HEX.navy,
                size: 19,
                font: FONT_FAMILY,
              })
            );
          }
          runs.push(
            new TextRun({
              text: bullet.text,
              color: HEX.ink,
              size: 19,
              font: FONT_FAMILY,
            })
          );

          children.push(
            new Paragraph({
              bullet: { level: 0 },
              spacing: { after: 75, line: 265 },
              children: runs,
            })
          );
        }
      }

      if (sub.diagramId) {
        const meta = MANUAL_DIAGRAM_META[sub.diagramId];
        const diagramGraphic = renderExecutiveDiagramToPng(sub.diagramId);
        children.push(
          ...buildGraphicBlock(diagramGraphic, meta.figureCode, meta.title, meta.caption, 600)
        );
      }

      if (sub.table) {
        children.push(...buildTableBlock(sub.table));
      }

      if (sub.callout) {
        children.push(...buildCalloutBlock(sub.callout));
      }

      if (sub.figure) {
        const screenshot = imageMap.get(sub.figure.src);
        if (screenshot) {
          children.push(
            ...buildGraphicBlock(
              screenshot,
              sub.figure.figureNumber,
              sub.figure.title,
              `${sub.figure.caption} (${sub.figure.moduleTag})`,
              600
            )
          );
        }
      }
    }
  }

  const doc = new Document({
    creator: 'TÓTAL REPORT®',
    title: MANUAL_METADATA.documentTitle,
    description: MANUAL_METADATA.documentSubtitle,
    styles: {
      default: {
        document: {
          run: {
            font: FONT_FAMILY,
            size: 20,
            color: HEX.ink,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            margin: {
              top: 1080,
              right: 1080,
              bottom: 1080,
              left: 1080,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                border: {
                  bottom: { style: BorderStyle.SINGLE, size: 4, color: HEX.borderSoft },
                },
                spacing: { after: 80 },
                children: [
                  new TextRun({
                    text: `TÓTAL REPORT® · ${MANUAL_METADATA.documentTitle}`,
                    bold: true,
                    color: HEX.navy,
                    size: 15,
                    font: FONT_FAMILY,
                  }),
                  new TextRun({
                    text: `   |   ${MANUAL_METADATA.version}`,
                    color: HEX.subtle,
                    size: 16,
                    font: FONT_FAMILY,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                border: {
                  top: { style: BorderStyle.SINGLE, size: 4, color: HEX.borderSoft },
                },
                spacing: { before: 80 },
                children: [
                  new TextRun({
                    text: `Documento Corporativo · ${MANUAL_METADATA.editionDate}   ·   Página `,
                    color: HEX.subtle,
                    size: 16,
                    font: FONT_FAMILY,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    bold: true,
                    color: HEX.navy,
                    size: 16,
                    font: FONT_FAMILY,
                  }),
                  new TextRun({
                    text: ' de ',
                    color: HEX.subtle,
                    size: 16,
                    font: FONT_FAMILY,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    bold: true,
                    color: HEX.navy,
                    size: 16,
                    font: FONT_FAMILY,
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Manual_Funcional_Total_Report.docx';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
