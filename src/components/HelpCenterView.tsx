/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Images,
  Loader2,
  Maximize2,
  Search,
  X,
} from 'lucide-react';
import {
  MANUAL_CHAPTERS,
  MANUAL_DIAGRAM_META,
  MANUAL_METADATA,
  MANUAL_PARTS,
  collectManualFigures,
  filterManualChapters,
  getChaptersByPart,
  type ManualChapter,
  type ManualFigure,
} from '../domain/functionalManualContent';
import { ManualExecutiveDiagram } from './ManualExecutiveDiagrams';
import { generateAndDownloadPdfManual } from '../utils/generatePdfManual';
import { generateAndDownloadWordManual } from '../utils/generateWordManual';

type ExportState = 'idle' | 'generating' | 'done' | 'error';

export const HelpCenterView: React.FC = () => {
  const [selectedChapterId, setSelectedChapterId] = useState<string>(MANUAL_CHAPTERS[0].id);
  const [viewAllChapters, setViewAllChapters] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [pdfStatus, setPdfStatus] = useState<ExportState>('idle');
  const [wordStatus, setWordStatus] = useState<ExportState>('idle');
  const [exportError, setExportError] = useState<string | null>(null);

  const [lightboxFigure, setLightboxFigure] = useState<ManualFigure | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const allFigures = useMemo(() => collectManualFigures(), []);
  const functionalChapters = useMemo(() => getChaptersByPart('functional'), []);
  const designEngineeringChapters = useMemo(
    () => getChaptersByPart('design-engineering'),
    []
  );
  const filteredChapters = useMemo(() => filterManualChapters(searchQuery), [searchQuery]);

  const activeChapters: ManualChapter[] = useMemo(() => {
    if (searchQuery.trim() || viewAllChapters) {
      return filteredChapters;
    }
    const found = MANUAL_CHAPTERS.find((c) => c.id === selectedChapterId);
    return found ? [found] : [MANUAL_CHAPTERS[0]];
  }, [filteredChapters, searchQuery, selectedChapterId, viewAllChapters]);

  const currentChapterIndex = MANUAL_CHAPTERS.findIndex((c) => c.id === selectedChapterId);

  useEffect(() => {
    if (!lightboxFigure) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxFigure(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxFigure]);

  const handleDownloadPdf = async () => {
    if (pdfStatus === 'generating') return;
    setExportError(null);
    setPdfStatus('generating');
    try {
      await generateAndDownloadPdfManual();
      setPdfStatus('done');
      setTimeout(() => setPdfStatus('idle'), 3500);
    } catch {
      setPdfStatus('error');
      setExportError('No se pudo generar el manual en PDF. Intente nuevamente.');
    }
  };

  const handleDownloadWord = async () => {
    if (wordStatus === 'generating') return;
    setExportError(null);
    setWordStatus('generating');
    try {
      await generateAndDownloadWordManual();
      setWordStatus('done');
      setTimeout(() => setWordStatus('idle'), 3500);
    } catch {
      setWordStatus('error');
      setExportError('No se pudo generar el manual en Word (.docx). Intente nuevamente.');
    }
  };

  const selectChapter = (chapterId: string) => {
    setSelectedChapterId(chapterId);
    setViewAllChapters(false);
    setSearchQuery('');
  };

  return (
    <div className="space-y-6" data-testid="help-center-view">
      {/* Executive Header & Export Controls */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1E4E8C]">
              Centro de Ayuda y Documentación Oficial · {MANUAL_METADATA.version}
            </div>
            <h2 className="text-xl font-bold text-[#0F1F38] tracking-tight mt-0.5">
              {MANUAL_METADATA.documentTitle}
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-3xl leading-relaxed">
              {MANUAL_METADATA.documentSubtitle}
            </p>
            <div className="text-[11px] text-slate-500 mt-2 tabular-nums">
              {MANUAL_CHAPTERS.length} capítulos estructurados · 3 gráficos de arquitectura ·{' '}
              {allFigures.length} capturas reales de la plataforma · {MANUAL_METADATA.editionDate}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={pdfStatus === 'generating'}
              data-testid="help-download-pdf-btn"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F1F38] hover:bg-[#1E3A5F] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {pdfStatus === 'generating' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : pdfStatus === 'done' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {pdfStatus === 'generating'
                  ? 'Generando PDF...'
                  : pdfStatus === 'done'
                  ? 'PDF descargado'
                  : 'Descargar manual PDF (.pdf)'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadWord}
              disabled={wordStatus === 'generating'}
              data-testid="help-download-word-btn"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-60 text-[#0F1F38] border border-slate-300 text-xs font-semibold transition-colors cursor-pointer"
            >
              {wordStatus === 'generating' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#1E4E8C]" />
              ) : wordStatus === 'done' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              ) : (
                <FileText className="w-4 h-4 text-[#1E4E8C]" />
              )}
              <span>
                {wordStatus === 'generating'
                  ? 'Generando Word...'
                  : wordStatus === 'done'
                  ? 'Word descargado'
                  : 'Descargar manual Word (.docx)'}
              </span>
            </button>
          </div>
        </div>

        {exportError && (
          <div className="px-6 py-2.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-2 text-xs text-rose-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{exportError}</span>
            </div>
            <button
              type="button"
              onClick={() => setExportError(null)}
              className="p-0.5 rounded hover:bg-rose-100 cursor-pointer"
              aria-label="Cerrar mensaje de error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 4-column executive summary KPI strip (flat hairline divisions, zero nested cards) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-slate-50/70">
          {MANUAL_METADATA.stats.map((stat) => (
            <div key={stat.label} className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">{stat.label}</div>
              <div className="text-lg font-bold text-[#0F1F38] tabular-nums mt-0.5">
                {stat.value}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">{stat.detail}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Main Documentation Workspace: Sticky Chapter Index + Rich Reading Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-6 items-start">
        {/* Left Navigation & Search Rail */}
        <aside className="bg-white border border-slate-200 rounded-xl p-4 lg:sticky lg:top-16 space-y-4">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar tema, módulo o código..."
              aria-label="Buscar en el manual funcional"
              data-testid="help-search-input"
              className="w-full pl-8 pr-7 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#1E4E8C]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-1">
            <span>Contenido del documento</span>
            <button
              type="button"
              onClick={() => {
                setViewAllChapters((prev) => !prev);
                setSearchQuery('');
              }}
              className="normal-case font-medium text-[#1E4E8C] hover:underline cursor-pointer"
            >
              {viewAllChapters ? 'Ver por capítulo' : 'Ver todo'}
            </button>
          </div>

          <nav aria-label="Capítulos del manual" className="space-y-4">
            {/* PARTE I — Manual Funcional del Producto */}
            <div className="space-y-1">
              <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#1E4E8C]">
                {MANUAL_PARTS.functional.code} · {MANUAL_PARTS.functional.label}
              </div>
              {functionalChapters.map((ch) => {
                const isSelected = !viewAllChapters && !searchQuery && selectedChapterId === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => selectChapter(ch.id)}
                    data-testid={`help-chapter-nav-${ch.id}`}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors flex items-start gap-2.5 cursor-pointer ${
                      isSelected
                        ? 'bg-[#0F1F38] text-white font-semibold'
                        : 'text-slate-700 hover:bg-slate-100 font-medium'
                    }`}
                  >
                    <span
                      className={`font-mono text-[11px] tabular-nums shrink-0 mt-0.5 ${
                        isSelected ? 'text-blue-200' : 'text-slate-400'
                      }`}
                    >
                      {ch.number}
                    </span>
                    <span className="leading-snug">{ch.shortTitle}</span>
                  </button>
                );
              })}
            </div>

            {/* PARTE II — Apartado Independiente: Principios de Diseño UX y Buenas Prácticas */}
            <div className="space-y-1 pt-3 border-t border-slate-200">
              <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                {MANUAL_PARTS['design-engineering'].code} · Anexo Diseño UX y Desarrollo
              </div>
              {designEngineeringChapters.map((ch) => {
                const isSelected = !viewAllChapters && !searchQuery && selectedChapterId === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => selectChapter(ch.id)}
                    data-testid={`help-chapter-nav-${ch.id}`}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors flex items-start gap-2.5 cursor-pointer ${
                      isSelected
                        ? 'bg-[#1E3A5F] text-white font-semibold'
                        : 'text-slate-700 hover:bg-slate-100 font-medium'
                    }`}
                  >
                    <span
                      className={`font-mono text-[11px] tabular-nums shrink-0 mt-0.5 ${
                        isSelected ? 'text-blue-200' : 'text-slate-400'
                      }`}
                    >
                      {ch.number}
                    </span>
                    <span className="leading-snug">{ch.shortTitle}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Compact deliverable guarantee note */}
          <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-600 space-y-1.5">
            <div className="font-semibold text-[#0F1F38] flex items-center gap-1.5">
              <Images className="w-3.5 h-3.5 text-[#1E4E8C]" />
              <span>Descargas con estructura completa</span>
            </div>
            <p className="leading-relaxed text-slate-500">
              El PDF y el Word (.docx) mantienen la misma separación: Parte I con el Manual
              Funcional detallado (01–06) y Parte II con el Anexo independiente de Principios de
              Diseño UX y Buenas Prácticas de Desarrollo (07–08), incluyendo los 3 gráficos y las{' '}
              {allFigures.length} capturas reales.
            </p>
          </div>
        </aside>

        {/* Main Manual Reading Canvas */}
        <div className="space-y-6 min-w-0">
          {searchQuery.trim() && (
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 flex items-center justify-between text-xs text-slate-600">
              <span>
                Mostrando{' '}
                <strong className="text-[#0F1F38] tabular-nums">{activeChapters.length}</strong>{' '}
                {activeChapters.length === 1 ? 'capítulo coincidente' : 'capítulos coincidentes'}{' '}
                para «{searchQuery.trim()}»
              </span>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[#1E4E8C] font-medium hover:underline cursor-pointer"
              >
                Restablecer
              </button>
            </div>
          )}

          {activeChapters.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <BookOpen className="w-7 h-7 text-slate-400 mx-auto" />
              <div className="text-sm font-semibold text-[#0F1F38]">
                No se encontraron secciones para esa búsqueda
              </div>
              <p className="text-xs text-slate-500">
                Pruebe con términos como «TOTALiA», «Power Query», «Excel», «Fondo», «DAQUE» o
                «WCAG».
              </p>
            </div>
          ) : (
            activeChapters.map((chapter, idx) => {
              const isFirstPart2InList =
                chapter.part === 'design-engineering' &&
                (idx === 0 || activeChapters[idx - 1].part !== 'design-engineering');
              const partMeta = MANUAL_PARTS[chapter.part];
              return (
                <React.Fragment key={chapter.id}>
                  {isFirstPart2InList && (
                    <div
                      data-testid="help-part2-divider"
                      className="bg-[#EFF6FF] border border-blue-200/80 rounded-xl px-5 py-4"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#1E4E8C]">
                        {partMeta.code} · Apartado independiente del Manual Funcional
                      </div>
                      <div className="text-sm font-bold text-[#0F1F38] mt-0.5">
                        {partMeta.title}
                      </div>
                      <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                        {partMeta.description}
                      </p>
                    </div>
                  )}

                  <article
                    data-testid={`help-chapter-article-${chapter.id}`}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                  >
                    {/* Chapter Header */}
                    <header
                      className={`px-6 py-5 text-white ${
                        chapter.part === 'design-engineering' ? 'bg-[#1E3A5F]' : 'bg-[#0F1F38]'
                      }`}
                    >
                      <div className="text-[11px] font-mono uppercase tracking-wider text-blue-200">
                        {partMeta.code} ·{' '}
                        {chapter.part === 'design-engineering' ? 'Apartado' : 'Capítulo'}{' '}
                        {chapter.number} · {chapter.audience}
                      </div>
                      <h3 className="text-lg font-bold tracking-tight mt-1">{chapter.title}</h3>
                      <p className="text-xs text-slate-200 mt-1.5 leading-relaxed max-w-3xl">
                        {chapter.summary}
                      </p>
                    </header>

                {/* Subsections */}
                <div className="p-6 space-y-8">
                  {chapter.subsections.map((sub) => (
                    <section key={sub.title} className="space-y-4">
                      <h4 className="text-sm font-bold text-[#1E4E8C] pb-2 border-b border-slate-200">
                        {sub.title}
                      </h4>

                      {sub.paragraphs?.map((paragraph, pIdx) => (
                        <p
                          key={pIdx}
                          className="text-[13px] text-slate-700 leading-relaxed"
                        >
                          {paragraph}
                        </p>
                      ))}

                      {sub.bullets && sub.bullets.length > 0 && (
                        <ul className="space-y-2.5 pl-1">
                          {sub.bullets.map((item, bIdx) => (
                            <li
                              key={bIdx}
                              className="text-[13px] text-slate-700 leading-relaxed flex items-start gap-2.5"
                            >
                              <span
                                aria-hidden="true"
                                className="w-1.5 h-1.5 rounded-full bg-[#1E4E8C] shrink-0 mt-2"
                              />
                              <span>
                                {item.lead && (
                                  <strong className="font-semibold text-[#0F1F38]">
                                    {item.lead}{' '}
                                  </strong>
                                )}
                                {item.text}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {sub.diagramId && (
                        <figure className="space-y-2 pt-1">
                          <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                            <ManualExecutiveDiagram diagramId={sub.diagramId} />
                          </div>
                          <figcaption className="text-xs text-slate-600 leading-relaxed">
                            <strong className="text-[#0F1F38]">
                              {MANUAL_DIAGRAM_META[sub.diagramId].figureCode} —{' '}
                              {MANUAL_DIAGRAM_META[sub.diagramId].title}.
                            </strong>{' '}
                            {MANUAL_DIAGRAM_META[sub.diagramId].caption}
                          </figcaption>
                        </figure>
                      )}

                      {sub.table && (
                        <div className="space-y-2">
                          {sub.table.title && (
                            <div className="text-xs font-semibold text-[#0F1F38]">
                              {sub.table.title}
                            </div>
                          )}
                          <div className="border border-slate-200 rounded-lg overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100/90 border-b border-slate-200 text-[#0F1F38]">
                                  {sub.table.headers.map((header) => (
                                    <th
                                      key={header}
                                      className="px-3.5 py-2.5 font-semibold whitespace-nowrap"
                                    >
                                      {header}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {sub.table.rows.map((row, rIdx) => (
                                  <tr
                                    key={rIdx}
                                    className={rIdx % 2 === 1 ? 'bg-slate-50/60' : 'bg-white'}
                                  >
                                    {row.map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className={`px-3.5 py-2.5 align-top leading-relaxed ${
                                          cIdx === 0
                                            ? 'font-semibold text-[#0F1F38]'
                                            : 'text-slate-700'
                                        }`}
                                      >
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {sub.callout && (
                        <div
                          className={`rounded-lg border px-4 py-3.5 text-xs leading-relaxed ${
                            sub.callout.tone === 'warning'
                              ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                              : sub.callout.tone === 'success'
                              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                              : 'bg-[#EFF6FF] border-blue-200/80 text-slate-800'
                          }`}
                        >
                          <div className="font-semibold text-[#0F1F38] mb-1">
                            {sub.callout.title}
                          </div>
                          <div>{sub.callout.body}</div>
                        </div>
                      )}

                      {sub.figure && (
                        <figure className="space-y-2 pt-1">
                          <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                            <div className="px-3.5 py-2 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-[#0F1F38]">
                                {sub.figure.figureNumber} · {sub.figure.moduleTag}
                              </span>
                              <button
                                type="button"
                                onClick={() => setLightboxFigure(sub.figure!)}
                                className="inline-flex items-center gap-1 text-[#1E4E8C] hover:underline font-medium cursor-pointer"
                              >
                                <Maximize2 className="w-3 h-3" />
                                <span>Ampliar</span>
                              </button>
                            </div>
                            {brokenImages[sub.figure.id] ? (
                              <div className="p-8 text-center text-xs text-slate-500">
                                Captura no disponible en esta vista previa ({sub.figure.title}).
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setLightboxFigure(sub.figure!)}
                                className="block w-full text-left cursor-zoom-in focus:outline-none"
                                aria-label={`Ampliar ${sub.figure.title}`}
                              >
                                <img
                                  src={sub.figure.src}
                                  alt={sub.figure.title}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setBrokenImages((prev) => ({
                                      ...prev,
                                      [sub.figure!.id]: true,
                                    }))
                                  }
                                  className="w-full h-auto block"
                                />
                              </button>
                            )}
                          </div>
                          <figcaption className="text-xs text-slate-600 leading-relaxed">
                            <strong className="text-[#0F1F38]">
                              {sub.figure.figureNumber} — {sub.figure.title}.
                            </strong>{' '}
                            {sub.figure.caption}
                          </figcaption>
                        </figure>
                      )}
                    </section>
                  ))}
                </div>
              </article>
            </React.Fragment>
          );
        })
          )}

          {/* Previous / Next Chapter Pagination Bar */}
          {!viewAllChapters && !searchQuery.trim() && currentChapterIndex >= 0 && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={currentChapterIndex === 0}
                onClick={() => selectChapter(MANUAL_CHAPTERS[currentChapterIndex - 1].id)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-slate-700 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>
                  {currentChapterIndex > 0
                    ? `${MANUAL_CHAPTERS[currentChapterIndex - 1].number}. ${
                        MANUAL_CHAPTERS[currentChapterIndex - 1].shortTitle
                      }`
                    : 'Capítulo anterior'}
                </span>
              </button>

              <button
                type="button"
                disabled={currentChapterIndex === MANUAL_CHAPTERS.length - 1}
                onClick={() => selectChapter(MANUAL_CHAPTERS[currentChapterIndex + 1].id)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-[#0F1F38] cursor-pointer"
              >
                <span>
                  {currentChapterIndex < MANUAL_CHAPTERS.length - 1
                    ? `${MANUAL_CHAPTERS[currentChapterIndex + 1].number}. ${
                        MANUAL_CHAPTERS[currentChapterIndex + 1].shortTitle
                      }`
                    : 'Siguiente capítulo'}
                </span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Lightbox Modal for Real App Screenshots */}
      {lightboxFigure && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxFigure.title}
          onClick={() => setLightboxFigure(null)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[1px] flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-xl max-w-6xl w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#1E4E8C]">
                  {lightboxFigure.figureNumber} · {lightboxFigure.moduleTag}
                </div>
                <div className="text-sm font-bold text-[#0F1F38] truncate">
                  {lightboxFigure.title}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxFigure(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Cerrar vista ampliada"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-auto bg-slate-100 p-4">
              <img
                src={lightboxFigure.src}
                alt={lightboxFigure.title}
                referrerPolicy="no-referrer"
                className="w-full h-auto rounded border border-slate-200 bg-white"
              />
            </div>
            <div className="px-5 py-3 border-t border-slate-200 text-xs text-slate-600 bg-slate-50">
              {lightboxFigure.caption}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
