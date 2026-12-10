import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileDiff,
  GitCompare,
  Info,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import type {
  ConfiguredOutput,
  NormativeSourceDoc,
  StructureField,
  TechnicalFamily,
} from '../../domain/types';
import { generateDeterministicSampleRecords } from '../../domain/sampleRecordGenerator';
import type {
  DiagrammerIssueCategory,
  DiagrammerValidationIssue,
  FieldNormativeComparisonRow,
  FieldPendingChangeSummary,
  NormativeComparisonStatus,
  PositionalSectionDiagnostics,
} from '../../domain/visualDiagrammerEngine';

export type DockTabId = 'preview' | 'comparison' | 'validations' | 'diffs';

interface DiagrammerPreviewEvidenceDockProps {
  activeTab: DockTabId;
  onChangeTab: (tab: DockTabId) => void;
  workingDraft: ConfiguredOutput;
  family: TechnicalFamily;
  isFixedWidth: boolean;
  selectedField: StructureField | null;
  comparisonRows: FieldNormativeComparisonRow[];
  validationIssues: DiagrammerValidationIssue[];
  positionalDiagnostics: PositionalSectionDiagnostics[];
  pendingChanges: FieldPendingChangeSummary[];
  normativeSourceDocs: NormativeSourceDoc[];
  onSelectField: (fieldId: string) => void;
}

export const DiagrammerPreviewEvidenceDock: React.FC<
  DiagrammerPreviewEvidenceDockProps
> = ({
  activeTab,
  onChangeTab,
  workingDraft,
  family,
  isFixedWidth,
  selectedField,
  comparisonRows,
  validationIssues,
  positionalDiagnostics,
  pendingChanges,
  onSelectField,
}) => {
  const [sampleSeed, setSampleSeed] = useState<number>(20260501);
  const [comparisonFilter, setComparisonFilter] = useState<
    NormativeComparisonStatus | 'ALL'
  >('ALL');
  const [onlySelectedInComparison, setOnlySelectedInComparison] = useState<boolean>(false);
  const [issueSeverityFilter, setIssueSeverityFilter] = useState<
    'ALL' | 'Bloqueante' | 'Advertencia'
  >('ALL');
  const [issueCategoryFilter, setIssueCategoryFilter] = useState<
    DiagrammerIssueCategory | 'ALL'
  >('ALL');

  const sampleBatch = useMemo(
    () =>
      generateDeterministicSampleRecords({
        output: workingDraft,
        family,
        seed: sampleSeed,
        detailRowCount: 3,
      }),
    [workingDraft, family, sampleSeed]
  );

  const blockingCount = useMemo(
    () => validationIssues.filter((i) => i.severity === 'Bloqueante').length,
    [validationIssues]
  );
  const warningCount = useMemo(
    () => validationIssues.filter((i) => i.severity === 'Advertencia').length,
    [validationIssues]
  );

  const filteredComparisonRows = useMemo(() => {
    return comparisonRows.filter((row) => {
      if (onlySelectedInComparison && selectedField && row.fieldId !== selectedField.id) {
        return false;
      }
      if (comparisonFilter !== 'ALL' && row.matchStatus !== comparisonFilter) {
        return false;
      }
      return true;
    });
  }, [comparisonRows, comparisonFilter, onlySelectedInComparison, selectedField]);

  const filteredIssues = useMemo(() => {
    return validationIssues.filter((issue) => {
      if (issueSeverityFilter !== 'ALL' && issue.severity !== issueSeverityFilter) {
        return false;
      }
      if (issueCategoryFilter !== 'ALL' && issue.category !== issueCategoryFilter) {
        return false;
      }
      return true;
    });
  }, [validationIssues, issueSeverityFilter, issueCategoryFilter]);

  const detailSampleRecord = sampleBatch.records.find(
    (r) => r.section === 'Detalle' || r.section === 'Nodo raíz / Hecho'
  );
  const maxPosLength = useMemo(() => {
    if (!isFixedWidth) return 0;
    return positionalDiagnostics.reduce(
      (max, d) => Math.max(max, d.totalRecordLength),
      0
    );
  }, [isFixedWidth, positionalDiagnostics]);

  const rulerTens = useMemo(() => {
    if (maxPosLength <= 0) return '';
    const blocks = Math.ceil(maxPosLength / 10);
    return Array.from({ length: blocks }, (_, idx) => {
      const label = String((idx + 1) * 10);
      return label.padStart(10, ' ');
    }).join('');
  }, [maxPosLength]);

  const rulerUnits = useMemo(() => {
    if (maxPosLength <= 0) return '';
    const blocks = Math.ceil(maxPosLength / 10);
    return Array.from({ length: blocks }, () => '1234567890')
      .join('')
      .slice(0, maxPosLength);
  }, [maxPosLength]);

  return (
    <section
      aria-label="Vista previa, comparación normativa y evidencia"
      data-testid="diagrammer-preview-dock"
      className="flex flex-col h-full bg-white border-t border-slate-200 min-h-0 overflow-hidden"
    >
      {/* Dock Tab Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 border-b border-slate-200 bg-slate-50/80 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'preview'}
            data-testid="dock-tab-preview"
            onClick={() => onChangeTab('preview')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-[11px] font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'preview'
                ? 'border-[#1E4E8C] text-[#1E4E8C] bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Registro de ejemplo</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'comparison'}
            data-testid="dock-tab-comparison"
            onClick={() => onChangeTab('comparison')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-[11px] font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'comparison'
                ? 'border-[#1E4E8C] text-[#1E4E8C] bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Comparación normativa ({comparisonRows.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'validations'}
            data-testid="dock-tab-validations"
            onClick={() => onChangeTab('validations')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-[11px] font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'validations'
                ? 'border-[#1E4E8C] text-[#1E4E8C] bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Validaciones</span>
            <span className="font-mono text-[10px] tabular-nums">
              ({blockingCount} err · {warningCount} adv)
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'diffs'}
            data-testid="dock-tab-diffs"
            onClick={() => onChangeTab('diffs')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-[11px] font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'diffs'
                ? 'border-[#1E4E8C] text-[#1E4E8C] bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileDiff className="w-3.5 h-3.5" />
            <span>Cambios pendientes ({pendingChanges.length})</span>
          </button>
        </div>

        {/* Right contextual summary */}
        <div className="hidden md:flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
          <span>Familia: {family}</span>
          <span>·</span>
          <span>
            Delimitador: <strong className="text-slate-700">{sampleBatch.delimiter}</strong>
          </span>
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {/* TAB 1: REGISTRO DE EJEMPLO */}
        {activeTab === 'preview' && (
          <div className="space-y-3" data-testid="dock-panel-preview">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1">
                <Info className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                <span>
                  <strong>Registro demostrativo sintético</strong> (no es archivo regulatorio
                  oficial). Refleja en vivo orden, longitudes, tipos y obligatoriedad.
                </span>
              </div>

              <div className="flex items-center gap-2 text-[11px]">
                <label htmlFor="sample-seed-select" className="text-slate-600 font-medium">
                  Semilla determinista:
                </label>
                <select
                  id="sample-seed-select"
                  value={sampleSeed}
                  onChange={(e) => setSampleSeed(Number(e.target.value))}
                  className="border border-slate-300 rounded px-2 py-1 font-mono text-[11px] bg-white text-slate-800"
                >
                  <option value={20260501}>20260501 (Muestra A)</option>
                  <option value={20260502}>20260502 (Muestra B)</option>
                  <option value={20260503}>20260503 (Muestra C)</option>
                </select>
              </div>
            </div>

            {/* Serialized Preview Code Block */}
            <div className="rounded border border-slate-800 bg-slate-950 overflow-x-auto">
              {isFixedWidth && maxPosLength > 0 && (
                <div className="px-3 pt-2 pb-1 border-b border-slate-800 font-mono text-[10px] leading-tight text-sky-300 whitespace-pre select-none">
                  <div>{rulerTens}</div>
                  <div className="text-amber-300">{rulerUnits}</div>
                </div>
              )}
              <pre
                data-testid="sample-preview-serialized"
                className="p-3 font-mono text-xs text-slate-100 leading-relaxed whitespace-pre"
              >
                {sampleBatch.serializedPreviewText ||
                  '(Agregue al menos un campo para generar el registro de ejemplo)'}
              </pre>
            </div>

            {/* Compact Field-by-Field Value Breakdown for first detail row */}
            {detailSampleRecord && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Desglose del registro de ejemplo #1 ({detailSampleRecord.section})
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-1.5 px-2.5 font-semibold">Orden</th>
                        <th className="py-1.5 px-2.5 font-semibold">Campo</th>
                        <th className="py-1.5 px-2.5 font-semibold">Tipo / Lon</th>
                        {isFixedWidth && (
                          <th className="py-1.5 px-2.5 font-semibold">Posición</th>
                        )}
                        <th className="py-1.5 px-2.5 font-semibold">Valor formateado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {workingDraft.fields
                        .filter((f) => f.recordSection === detailSampleRecord.section)
                        .sort((a, b) => a.order - b.order)
                        .map((f) => {
                          const formatted =
                            detailSampleRecord.formattedValues[f.technicalName] ?? '';
                          return (
                            <tr
                              key={f.id}
                              onClick={() => onSelectField(f.id)}
                              className={`cursor-pointer hover:bg-blue-50/40 ${
                                selectedField?.id === f.id ? 'bg-blue-50/60' : ''
                              }`}
                            >
                              <td className="py-1 px-2.5 font-mono tabular-nums text-slate-500">
                                #{f.order}
                              </td>
                              <td className="py-1 px-2.5 font-mono font-semibold text-[#0F1F38]">
                                {f.technicalName}
                              </td>
                              <td className="py-1 px-2.5 text-slate-600 tabular-nums">
                                {f.dataType} · {f.length}
                              </td>
                              {isFixedWidth && (
                                <td className="py-1 px-2.5 font-mono tabular-nums text-[#1E4E8C]">
                                  [{f.startPosition ?? 1}..
                                  {f.endPosition ??
                                    (f.startPosition ?? 1) + Math.max(1, f.length) - 1}
                                  ]
                                </td>
                              )}
                              <td className="py-1 px-2.5 font-mono text-slate-900 whitespace-pre">
                                &ldquo;{formatted}&rdquo;
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {sampleBatch.assumptions.length > 0 && (
              <div className="p-2.5 rounded border border-slate-200 bg-slate-50 text-[11px] text-slate-700 space-y-1">
                <div className="font-bold text-slate-800">
                  Supuestos demostrativos aplicados (sin inventar atributos normativos):
                </div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {sampleBatch.assumptions.map((a, idx) => (
                    <li key={`${a.fieldTechnicalName}-${a.attribute}-${idx}`}>
                      <span className="font-mono font-semibold">{a.fieldTechnicalName}</span>{' '}
                      ({a.attribute}): {a.assumptionApplied}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: COMPARACIÓN NORMATIVA */}
        {activeTab === 'comparison' && (
          <div className="space-y-3" data-testid="dock-panel-comparison">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {(
                  [
                    'ALL',
                    'Coincide',
                    'Ajustado por usuario',
                    'Requiere revisión',
                    'Nuevo en sesión',
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setComparisonFilter(st)}
                    className={`px-2 py-1 rounded border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      comparisonFilter === st
                        ? 'bg-[#0F1F38] text-white border-[#0F1F38]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {st === 'ALL' ? 'Todos' : st}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlySelectedInComparison}
                  onChange={(e) => setOnlySelectedInComparison(e.target.checked)}
                  className="rounded border-slate-300 text-[#1E4E8C]"
                />
                <span>Solo campo seleccionado</span>
              </label>
            </div>

            {filteredComparisonRows.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No hay campos que coincidan con el filtro de comparación seleccionado.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredComparisonRows.map((row) => {
                  const changedDiffs = row.attributeDiffs.filter((d) => d.changed);
                  const statusColor =
                    row.matchStatus === 'Coincide'
                      ? 'text-emerald-700'
                      : row.matchStatus === 'Ajustado por usuario'
                      ? 'text-[#1E4E8C]'
                      : row.matchStatus === 'Requiere revisión'
                      ? 'text-amber-700'
                      : 'text-slate-700';

                  return (
                    <div
                      key={row.fieldId}
                      data-testid={`comparison-row-${row.technicalName}`}
                      onClick={() => onSelectField(row.fieldId)}
                      className={`rounded border p-3 cursor-pointer transition-colors ${
                        selectedField?.id === row.fieldId
                          ? 'border-[#1E4E8C] bg-blue-50/20'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <GitCompare className="w-3.5 h-3.5 text-[#1E4E8C]" />
                          <span className="font-mono text-xs font-bold text-[#0F1F38]">
                            {row.technicalName}
                          </span>
                          <span className={`text-[11px] font-bold ${statusColor}`}>
                            · {row.matchStatus}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          Confirmación:{' '}
                          <strong className="text-slate-700">
                            {row.proposedConfig.confirmationState}
                          </strong>
                        </span>
                      </div>

                      {/* Side-by-Side: Anexo normativo vs Configuración propuesta */}
                      <div className="mt-2.5 grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                        {/* Left: Anexo normativo */}
                        <div className="p-2.5 rounded bg-slate-50 border border-slate-200 space-y-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Anexo normativo (evidencia base)
                          </div>
                          {!row.normativeAnnex.presentInBaseline ? (
                            <p className="text-slate-500 italic">
                              Campo incorporado manualmente en esta sesión; no registra
                              definición previa en el anexo normativo.
                            </p>
                          ) : (
                            <>
                              <div className="text-slate-800">
                                <span className="text-slate-500">Descripción:</span>{' '}
                                {row.normativeAnnex.description ?? (
                                  <em className="text-slate-400">No declarada en anexo</em>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-slate-700 tabular-nums">
                                <span>
                                  Tipo:{' '}
                                  <strong>
                                    {row.normativeAnnex.dataType ?? 'No declarado'}
                                  </strong>
                                </span>
                                <span>
                                  Lon:{' '}
                                  <strong className="font-mono">
                                    {row.normativeAnnex.length ?? 'No declarada'}
                                  </strong>
                                </span>
                                <span>
                                  Oblig.:{' '}
                                  <strong>
                                    {row.normativeAnnex.required === null
                                      ? 'No declarada'
                                      : row.normativeAnnex.required
                                      ? 'Sí'
                                      : 'No'}
                                  </strong>
                                </span>
                                {row.normativeAnnex.positionRange && (
                                  <span className="font-mono">
                                    Pos: {row.normativeAnnex.positionRange}
                                  </span>
                                )}
                              </div>
                              <div className="text-slate-600">
                                <span className="text-slate-500">Evidencia:</span>{' '}
                                {row.normativeAnnex.evidenceSourceRef ||
                                  'Sin referencia documental explícita'}
                                {row.normativeAnnex.documentTitle && (
                                  <> · {row.normativeAnnex.documentTitle}</>
                                )}
                                {row.normativeAnnex.documentLocation && (
                                  <> ({row.normativeAnnex.documentLocation})</>
                                )}
                              </div>
                              {row.normativeAnnex.applicableRules.length > 0 && (
                                <div className="text-slate-600">
                                  <span className="text-slate-500">Reglas:</span>{' '}
                                  {row.normativeAnnex.applicableRules.join(' | ')}
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        {/* Right: Configuración propuesta */}
                        <div className="p-2.5 rounded bg-white border border-slate-200 space-y-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#1E4E8C]">
                            Configuración propuesta (copia de trabajo)
                          </div>
                          <div className="text-slate-800">
                            <span className="text-slate-500">Descripción:</span>{' '}
                            {row.proposedConfig.description || '—'}
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-slate-700 tabular-nums">
                            <span>
                              Tipo: <strong>{row.proposedConfig.dataType}</strong>
                            </span>
                            <span>
                              Lon:{' '}
                              <strong className="font-mono">
                                {row.proposedConfig.length}
                              </strong>
                            </span>
                            <span>
                              Oblig.:{' '}
                              <strong>{row.proposedConfig.required ? 'Sí' : 'No'}</strong>
                            </span>
                            {row.proposedConfig.positionRange && (
                              <span className="font-mono text-[#1E4E8C]">
                                Pos: {row.proposedConfig.positionRange}
                              </span>
                            )}
                          </div>
                          {row.proposedConfig.formatMask && (
                            <div className="text-slate-600">
                              <span className="text-slate-500">Máscara:</span>{' '}
                              <span className="font-mono">
                                {row.proposedConfig.formatMask}
                              </span>
                            </div>
                          )}

                          {changedDiffs.length > 0 && (
                            <div className="mt-1.5 pt-1.5 border-t border-slate-100 space-y-0.5">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-[#1E4E8C]">
                                Diferencias detectadas ({changedDiffs.length})
                              </div>
                              {changedDiffs.map((d) => (
                                <div
                                  key={d.attribute}
                                  className="text-[11px] text-slate-700"
                                >
                                  <span className="font-semibold">{d.label}:</span>{' '}
                                  <span className="line-through text-slate-400">
                                    {d.baselineValue}
                                  </span>{' '}
                                  &rarr;{' '}
                                  <strong className="text-[#1E4E8C]">
                                    {d.proposedValue}
                                  </strong>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: VALIDACIONES DETECTADAS */}
        {activeTab === 'validations' && (
          <div className="space-y-3" data-testid="dock-panel-validations">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 text-[11px]">
              <div className="flex items-center gap-3 tabular-nums">
                <span className="font-semibold text-rose-700">
                  {blockingCount} bloqueante(s)
                </span>
                <span className="text-slate-300">·</span>
                <span className="font-semibold text-amber-700">
                  {warningCount} advertencia(s)
                </span>
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Filtrar por severidad"
                  value={issueSeverityFilter}
                  onChange={(e) =>
                    setIssueSeverityFilter(
                      e.target.value as 'ALL' | 'Bloqueante' | 'Advertencia'
                    )
                  }
                  className="border border-slate-200 rounded px-2 py-1 bg-white text-slate-700"
                >
                  <option value="ALL">Todas las severidades</option>
                  <option value="Bloqueante">Solo bloqueantes</option>
                  <option value="Advertencia">Solo advertencias</option>
                </select>

                <select
                  aria-label="Filtrar por categoría de incidencia"
                  value={issueCategoryFilter}
                  onChange={(e) =>
                    setIssueCategoryFilter(
                      e.target.value as DiagrammerIssueCategory | 'ALL'
                    )
                  }
                  className="border border-slate-200 rounded px-2 py-1 bg-white text-slate-700"
                >
                  <option value="ALL">Todas las categorías</option>
                  <option value="Estructura">Estructura</option>
                  <option value="Posicional">Posicional</option>
                  <option value="Evidencia">Evidencia</option>
                  <option value="Protección">Protección</option>
                  <option value="Validación">Validación</option>
                </select>
              </div>
            </div>

            {filteredIssues.length === 0 ? (
              <div className="py-6 flex flex-col items-center justify-center text-center gap-1.5 text-emerald-700">
                <CheckCircle2 className="w-5 h-5" />
                <p className="text-xs font-semibold">
                  No se detectan incidencias para el filtro seleccionado.
                </p>
              </div>
            ) : (
              <ul className="space-y-1.5">
                {filteredIssues.map((issue) => (
                  <li
                    key={issue.id}
                    onClick={() => issue.fieldId && onSelectField(issue.fieldId)}
                    className={`p-2.5 rounded border text-xs flex items-start justify-between gap-3 ${
                      issue.severity === 'Bloqueante'
                        ? 'border-rose-200 bg-rose-50/40'
                        : 'border-amber-200 bg-amber-50/40'
                    } ${issue.fieldId ? 'cursor-pointer hover:brightness-98' : ''}`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {issue.severity === 'Bloqueante' ? (
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{issue.message}</div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          {issue.suggestion}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
                      {issue.category}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* TAB 4: DIFERENCIAS PENDIENTES DE CONFIRMACIÓN */}
        {activeTab === 'diffs' && (
          <div className="space-y-2.5" data-testid="dock-panel-diffs">
            {pendingChanges.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No existen cambios pendientes respecto a la versión base de la sesión.
              </div>
            ) : (
              <>
                <div className="text-[11px] text-slate-600 pb-1.5 border-b border-slate-100">
                  Cambios acumulados en la <strong>copia de trabajo temporal</strong> (no
                  guardados automáticamente; listos para el contrato de confirmación del
                  Incremento 5.3).
                </div>
                <ul className="space-y-1.5">
                  {pendingChanges.map((ch) => (
                    <li
                      key={`${ch.fieldId}-${ch.changeKind}`}
                      onClick={() => onSelectField(ch.fieldId)}
                      className="p-2.5 rounded border border-slate-200 bg-slate-50/60 hover:border-[#1E4E8C] cursor-pointer text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#0F1F38]">
                          {ch.technicalName}
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#1E4E8C]">
                          {ch.changeKind}
                        </span>
                      </div>
                      <ul className="text-[11px] text-slate-600 space-y-0.5">
                        {ch.details.map((d, idx) => (
                          <li key={idx}>· {d}</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
