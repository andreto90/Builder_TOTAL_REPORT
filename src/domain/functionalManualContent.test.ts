import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MANUAL_CHAPTERS,
  MANUAL_DIAGRAM_META,
  MANUAL_METADATA,
  MANUAL_PARTS,
  collectManualFigures,
  filterManualChapters,
  getChaptersByPart,
} from './functionalManualContent.ts';

test('functionalManualContent uses exact requested title/subtitle and separates Parte I (Functional) from Parte II (Design & Development)', () => {
  assert.equal(
    MANUAL_METADATA.documentTitle,
    'Manual Funcional, Principio de Diseño y Buenas Prácticas de Desarrollo'
  );
  assert.equal(
    MANUAL_METADATA.documentSubtitle,
    'Configurador de Salidas y Entregas Regulatorias — Guía integral del Asistente para Construcción de Tipos de Salidas'
  );
  assert.equal(MANUAL_CHAPTERS.length, 8);
  assert.ok(MANUAL_PARTS.functional.code === 'PARTE I');
  assert.ok(MANUAL_PARTS['design-engineering'].code === 'PARTE II');

  const part1 = getChaptersByPart('functional');
  const part2 = getChaptersByPart('design-engineering');
  assert.equal(part1.length, 6);
  assert.equal(part2.length, 2);

  // Confirm Part I stays purely functional (01-06) and Part II isolates Design UX + Engineering Best Practices (07-08)
  assert.deepEqual(
    part1.map((c) => c.number),
    ['01', '02', '03', '04', '05', '06']
  );
  assert.deepEqual(
    part2.map((c) => c.number),
    ['07', '08']
  );
  assert.deepEqual(
    part2.map((c) => c.id),
    ['diseno-ux', 'buenas-practicas']
  );
});

test('all referenced manual screenshot figures exist under public/manual', () => {
  const figures = collectManualFigures();
  assert.ok(figures.length >= 7);
  for (const fig of figures) {
    assert.ok(fig.src.startsWith('/manual/'));
    const diskPath = path.join(process.cwd(), 'public', fig.src);
    assert.ok(fs.existsSync(diskPath), `Missing screenshot asset on disk: ${diskPath}`);
    const stat = fs.statSync(diskPath);
    assert.ok(stat.size > 10_000, `Screenshot asset looks empty: ${diskPath}`);
  }
});

test('all three executive diagrams are registered and referenced in chapters', () => {
  const referenced = new Set<string>();
  for (const ch of MANUAL_CHAPTERS) {
    for (const sub of ch.subsections) {
      if (sub.diagramId) referenced.add(sub.diagramId);
    }
  }
  for (const key of Object.keys(MANUAL_DIAGRAM_META)) {
    assert.ok(referenced.has(key), `Diagram ${key} is not placed in any chapter`);
  }
});

test('filterManualChapters finds relevant chapters for functional, UX, and technical queries', () => {
  assert.equal(filterManualChapters('').length, MANUAL_CHAPTERS.length);
  const bgResults = filterManualChapters('Oscuro técnico');
  assert.ok(bgResults.some((c) => c.id === 'editor-power-query'));

  const excelResults = filterManualChapters('Vista_Previa_Estructura');
  assert.ok(excelResults.some((c) => c.id === 'exportacion-excel'));

  const uxResults = filterManualChapters('WCAG AA');
  assert.ok(uxResults.some((c) => c.id === 'diseno-ux'));

  const archResults = filterManualChapters('NDJSON');
  assert.ok(archResults.some((c) => c.id === 'buenas-practicas'));
});
