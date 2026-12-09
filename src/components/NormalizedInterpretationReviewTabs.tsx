import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileDiff,
  Layers,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import type { ConfiguredOutput, TechnicalFamily } from '../domain/types';
import {
  groupFieldsBySection,
  inspectNormalizedOutputAudit,
} from '../domain/normativeNormalization';
import { generateDeterministicSampleRecords } from '../domain/sampleRecordGenerator';
import type { DocumentInterpretationComparisonReport } from '../domain/documentComparison';

interface NormalizedStructureTabViewProps {
  draft: ConfiguredOutput;
  family: TechnicalFamily;
}

export const NormalizedStructureTabView: React.FC<NormalizedStructureTabViewProps> = ({
  draft,
  family,
}) => {
  const audit = useMemo(() => inspectNormalizedOutputAudit(draft), [draft]);
  const sectionGroups = useMemo(() => groupFieldsBySection(draft), [draft]);

  return (
    <div className="bg-white p-3.5 space-y-3.5 text-[11px]">
      {/* Summary metrics strip (tabular numerals, flat hairline borders) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
          <div className="text-[10px] font-semibold text-slate-500">Secciones / Campos</div>
          <div className="text-sm font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            {audit.totalSections} / {audit.totalFields}
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            Familia {family} · IDs estables {audit.stableIdsVerified ? 'verificados' : 'revisar'}
          </div>
        </div>

        <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
          <div className="text-[10px] font-semibold text-slate-500">Evidencia documental</div>
          <div className="text-sm font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            {audit.evidenceCounts.Explícito} expl. · {audit.evidenceCounts.Inferido} inf.
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            {audit.evidenceCounts.Pendiente} pend. · {audit.evidenceCounts.Contradictorio} contr.
          </div>
        </div>

        <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
          <div className="text-[10px] font-semibold text-slate-500">Protección normativa</div>
          <div className="text-sm font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            {audit.protectedFieldsCount} campos · {audit.protectedValidationsCount} reglas
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            Atributos protegidos preservados
          </div>
        </div>

        <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
          <div className="text-[10px] font-semibold text-slate-500">Contrato diagramador</div>
          <div className="text-sm font-bold mt-0.5 flex items-center gap-1">
            {audit.readyForDiagrammer ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="text-emerald-800">Listo</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span className="text-amber-800">Con pendientes</span>
              </>
            )}
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            {audit.fieldsWithPendingAttributes.length} campo(s) con propiedades pendientes
          </div>
        </div>
      </div>

      {/* Pending attributes & confirmation blockers */}
      {audit.blockingReasonsForConfirmation.length > 0 && (
        <div className="p-2.5 rounded-lg border border-amber-300 bg-amber-50/60 text-amber-950 space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>Propiedades pendientes sin invención normativa (requieren confirmación antes de consolidar)</span>
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-[10px]">
            {audit.blockingReasonsForConfirmation.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Sections & normalized fields table */}
      <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
        {sectionGroups.map((group) => (
          <div
            key={group.section.id}
            className="border border-slate-200 rounded-lg overflow-hidden"
          >
            <div className="px-3 py-1.5 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <Layers className="w-3.5 h-3.5 text-[#1E4E8C] shrink-0" />
                <span>{group.section.name}</span>
                <span className="font-mono text-[10px] text-slate-500">
                  {group.section.id}
                  {group.section.recordTypeCode ? ` · Tipo ${group.section.recordTypeCode}` : ''}
                </span>
              </div>
              <div className="text-[10px] text-slate-600 tabular-nums">
                {group.fields.length} campo(s) · {group.protectedCount} protegido(s) ·{' '}
                {group.pendingCount} pendiente(s)
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-1.5 px-2 font-semibold">Ord.</th>
                    <th className="py-1.5 px-2 font-semibold">ID estable / Técnico</th>
                    <th className="py-1.5 px-2 font-semibold">Tipo / Long. / Pos.</th>
                    <th className="py-1.5 px-2 font-semibold">Dominio / Máscara</th>
                    <th className="py-1.5 px-2 font-semibold">Evidencia / Estado</th>
                    <th className="py-1.5 px-2 font-semibold">Protección / Pendientes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {group.fields.map((field) => {
                    const hasPending = Boolean(
                      field.pendingAttributes && field.pendingAttributes.length > 0
                    );
                    const posText =
                      field.startPosition && field.endPosition
                        ? `Pos ${field.startPosition}..${field.endPosition}`
                        : 'Pos N/A';
                    return (
                      <tr key={field.id} className="hover:bg-slate-50/70">
                        <td className="py-1.5 px-2 font-mono tabular-nums text-slate-700">
                          #{field.normativeOrder ?? field.order}
                        </td>
                        <td className="py-1.5 px-2">
                          <div className="font-semibold text-slate-900">{field.label}</div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {field.technicalName} · {field.id}
                          </div>
                        </td>
                        <td className="py-1.5 px-2 font-mono tabular-nums text-slate-800">
                          <div>
                            {field.dataType} ·{' '}
                            {field.length > 0 ? `L=${field.length}` : 'L=Pendiente'}
                            {field.dataType === 'Decimal' &&
                              ` (${field.precision ?? '?'},${field.scale ?? '?'})`}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {posText} · {field.required ? 'Obligatorio' : 'Opcional'}
                          </div>
                        </td>
                        <td className="py-1.5 px-2 text-[10px] text-slate-700 max-w-[180px]">
                          {field.formatMask && (
                            <div className="font-mono truncate">Másc.: {field.formatMask}</div>
                          )}
                          {field.allowedValues && field.allowedValues.length > 0 ? (
                            <div className="truncate text-[#1E4E8C] font-medium">
                              Dom.: {field.allowedValues.slice(0, 4).join(', ')}
                              {field.allowedValues.length > 4
                                ? ` (+${field.allowedValues.length - 4})`
                                : ''}
                            </div>
                          ) : (
                            <span className="text-slate-400">Sin dominio enumerado</span>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-[10px]">
                          <div className="font-semibold text-slate-800">
                            {field.evidenceLevel || field.evidenceState}
                          </div>
                          <div className="text-slate-500">
                            {field.confirmationState || 'Pendiente de confirmación'}
                          </div>
                          <div className="font-mono text-slate-500 truncate max-w-[160px]">
                            {field.sourceDocId || 'Sin doc'} · {field.sourceRole || 'Oficial'}
                          </div>
                        </td>
                        <td className="py-1.5 px-2 text-[10px]">
                          <div className="flex items-center gap-1 font-semibold text-slate-800">
                            {field.protectionClass === 'Normativa protegida' && (
                              <Lock className="w-3 h-3 text-[#1E4E8C] shrink-0" />
                            )}
                            <span>{field.protectionClass}</span>
                          </div>
                          {hasPending ? (
                            <div className="text-amber-800 font-medium mt-0.5">
                              Pendiente: {field.pendingAttributes!.join(', ')}
                            </div>
                          ) : (
                            <div className="text-emerald-700 mt-0.5">Atributos completos</div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface DeterministicSampleRecordsTabViewProps {
  draft: ConfiguredOutput;
  family: TechnicalFamily;
}

export const DeterministicSampleRecordsTabView: React.FC<
  DeterministicSampleRecordsTabViewProps
> = ({ draft, family }) => {
  const [seedInput, setSeedInput] = useState<string>('20260501');
  const [rowCount, setRowCount] = useState<number>(3);

  const sampleBatch = useMemo(
    () =>
      generateDeterministicSampleRecords({
        output: draft,
        family,
        seed: seedInput,
        detailRowCount: rowCount,
      }),
    [draft, family, seedInput, rowCount]
  );

  const detailFields = useMemo(
    () =>
      [...draft.fields]
        .filter((f) => f.recordSection === 'Detalle' || f.recordSection === 'Nodo raíz / Hecho')
        .sort((a, b) => a.order - b.order),
    [draft.fields]
  );
  const previewColumns = detailFields.length > 0 ? detailFields : draft.fields;

  return (
    <div className="bg-white p-3.5 space-y-3 text-[11px]">
      {/* Strict separation disclaimer */}
      <div className="p-2.5 rounded-lg border border-blue-200 bg-blue-50/60 text-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="font-bold text-[#0F1F38] flex items-center gap-1.5">
            <Table2 className="w-3.5 h-3.5 text-[#1E4E8C] shrink-0" />
            <span>Registro demostrativo sintético · No corresponde a un archivo regulatorio oficial</span>
          </div>
          <p className="text-[10px] text-slate-600">{sampleBatch.disclaimer}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-700">
            <span>Semilla:</span>
            <input
              type="text"
              aria-label="Semilla determinista de muestra"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              className="w-24 border border-slate-300 rounded px-1.5 py-1 font-mono bg-white text-slate-900 tabular-nums"
            />
          </label>
          <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-700">
            <span>Filas:</span>
            <select
              aria-label="Cantidad de registros de muestra"
              value={rowCount}
              onChange={(e) => setRowCount(Number(e.target.value))}
              className="border border-slate-300 rounded px-1.5 py-1 bg-white text-slate-900 tabular-nums"
            >
              <option value={1}>1</option>
              <option value={2}>2</option>
              <option value={3}>3</option>
              <option value={5}>5</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => setSeedInput(String(Number(seedInput || 20260501) + 1))}
            className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Variar semilla</span>
          </button>
        </div>
      </div>

      {/* Validation status of sample records */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-slate-200 bg-slate-50 text-[10px]">
        <div className="flex items-center gap-2">
          {sampleBatch.validationSummary.allValid ? (
            <span className="font-semibold text-emerald-800 inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              Validación de longitud, obligatoriedad y dominios: Conforme
            </span>
          ) : (
            <span className="font-semibold text-rose-800 inline-flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-700" />
              {sampleBatch.validationSummary.blockingCount} bloqueo(s) en muestra
            </span>
          )}
          <span className="text-slate-400">·</span>
          <span className="text-slate-600 tabular-nums">
            Semilla efectiva: <strong className="font-mono">{sampleBatch.seed}</strong> · Delimitador:{' '}
            <strong className="font-mono">{sampleBatch.delimiter}</strong> · Decimal:{' '}
            <strong className="font-mono">{sampleBatch.decimalSeparator}</strong>
          </span>
        </div>
        <span className="text-slate-600 tabular-nums">
          {sampleBatch.assumptions.length} supuesto(s) demostrativo(s)
        </span>
      </div>

      {/* Tabular preview */}
      <div className="border border-slate-200 rounded-lg overflow-auto max-h-52">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
            <tr>
              <th className="py-1.5 px-2 font-semibold">#</th>
              <th className="py-1.5 px-2 font-semibold">Sección</th>
              {previewColumns.slice(0, 8).map((col) => (
                <th key={col.id} className="py-1.5 px-2 font-semibold font-mono whitespace-nowrap">
                  {col.technicalName}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {sampleBatch.records.map((rec) => (
              <tr key={rec.recordIndex} className="hover:bg-slate-50/70">
                <td className="py-1.5 px-2 font-mono tabular-nums text-slate-500">
                  {rec.recordIndex}
                </td>
                <td className="py-1.5 px-2 text-slate-700 whitespace-nowrap">{rec.section}</td>
                {previewColumns.slice(0, 8).map((col) => (
                  <td
                    key={col.id}
                    className="py-1.5 px-2 font-mono tabular-nums text-slate-900 whitespace-nowrap"
                  >
                    {rec.values[col.technicalName] !== undefined
                      ? rec.values[col.technicalName] || '∅'
                      : '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Serialized physical line preview */}
      <div className="space-y-1">
        <div className="text-[10px] font-semibold text-slate-600">
          Representación serializada de muestra ({family} · vista demostrativa)
        </div>
        <pre className="p-2.5 rounded-lg border border-slate-200 bg-slate-950 text-slate-100 font-mono text-[10px] overflow-x-auto leading-relaxed tabular-nums">
          {sampleBatch.serializedPreviewText || '(Sin registros generados)'}
        </pre>
      </div>

      {/* Explicit assumptions */}
      {sampleBatch.assumptions.length > 0 && (
        <div className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/50 space-y-1">
          <div className="font-semibold text-amber-950 text-[10px]">
            Supuestos demostrativos aplicados por propiedades pendientes en el anexo
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-[10px] text-amber-900">
            {sampleBatch.assumptions.map((a, idx) => (
              <li key={`${a.fieldTechnicalName}-${a.attribute}-${idx}`}>
                <strong className="font-mono">{a.fieldTechnicalName}</strong> ({a.attribute}):{' '}
                {a.assumptionApplied}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

interface ScenarioABDocumentComparisonTabViewProps {
  comparison: DocumentInterpretationComparisonReport | null;
  hasComplementaryFileSelected: boolean;
  acceptedProposalIds: string[];
  onToggleProposal: (proposalId: string) => void;
  onApplyAcceptedProposals: () => void;
}

export const ScenarioABDocumentComparisonTabView: React.FC<
  ScenarioABDocumentComparisonTabViewProps
> = ({
  comparison,
  hasComplementaryFileSelected,
  acceptedProposalIds,
  onToggleProposal,
  onApplyAcceptedProposals,
}) => {
  if (!comparison) {
    return (
      <div className="bg-white p-4 space-y-2.5 text-[11px]">
        <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/80 space-y-1.5">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <FileDiff className="w-4 h-4 text-[#1E4E8C] shrink-0" />
            <span>Comparación Escenario A (Anexo oficial) vs. Escenario B (Anexo + Análisis interno)</span>
          </div>
          <p className="text-slate-700 leading-relaxed">
            {hasComplementaryFileSelected
              ? 'Ya adjuntó un documento de análisis regulatorio interno complementario. Ejecute "Interpretar y comparar Escenario A vs. B" para generar el contraste estructurado y detectar contradicciones documentales.'
              : 'La capacidad de comparación entre el anexo normativo oficial (Escenario A) y el análisis regulatorio interno complementario (Escenario B, por ejemplo el documento compartido por Mary) está habilitada, pero la prueba efectiva de Escenario B se encuentra pendiente hasta cargar el documento interno en el bloque superior.'}
          </p>
          <p className="text-[10px] text-slate-500">
            Regla de gobierno: el análisis interno es exclusivamente complementario, conserva evidencia independiente y nunca reemplaza ni fusiona cambios sobre el anexo oficial sin aceptación explícita.
          </p>
        </div>
      </div>
    );
  }

  const c = comparison.summaryCounts;

  return (
    <div className="bg-white p-3.5 space-y-3.5 text-[11px]">
      {/* Independent Provenance Bar */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10px]">
        <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
          <div className="font-bold text-[#0F1F38]">
            Escenario A · Fuente primaria ({comparison.officialSourceDoc.sourceRole})
          </div>
          <div className="text-slate-700 truncate mt-0.5">{comparison.scenarioAFileName}</div>
          <div className="font-mono text-slate-500 truncate mt-0.5">
            {comparison.officialSourceDoc.id} · {comparison.officialSourceDoc.sha256.slice(0, 28)}…
          </div>
        </div>
        <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
          <div className="font-bold text-[#1E4E8C]">
            Escenario B · Complemento ({comparison.complementarySourceDoc?.sourceRole || 'Análisis regulatorio interno'})
          </div>
          <div className="text-slate-700 truncate mt-0.5">{comparison.complementaryFileName}</div>
          <div className="font-mono text-slate-500 truncate mt-0.5">
            {comparison.complementarySourceDoc?.id || 'DOC-INT'} ·{' '}
            {(comparison.complementarySourceDoc?.sha256 || '').slice(0, 28)}…
          </div>
        </div>
      </div>

      {/* Metrics summary */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
        <div className="p-2 rounded border border-slate-200 bg-white">
          <div className="text-[10px] text-slate-500">En ambos</div>
          <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
            {c.fieldsInBoth}
          </div>
        </div>
        <div className="p-2 rounded border border-slate-200 bg-white">
          <div className="text-[10px] text-slate-500">Solo A / Solo B</div>
          <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
            {c.fieldsOnlyInOfficial} / {c.fieldsOnlyInComplemented}
          </div>
        </div>
        <div className="p-2 rounded border border-slate-200 bg-white">
          <div className="text-[10px] text-slate-500">Orden / Tipo / Long.</div>
          <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
            {c.orderChanges} / {c.typeDifferences} / {c.lengthDifferences}
          </div>
        </div>
        <div className="p-2 rounded border border-slate-200 bg-white">
          <div className="text-[10px] text-slate-500">Oblig. / Reglas / Inf.</div>
          <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
            {c.requirednessDifferences} / {c.ruleDifferences} / {c.additionalInterpretations}
          </div>
        </div>
        <div
          className={`p-2 rounded border ${
            c.contradictions > 0
              ? 'border-rose-300 bg-rose-50/70'
              : 'border-emerald-200 bg-emerald-50/60'
          }`}
        >
          <div className="text-[10px] text-slate-600">Contradicciones</div>
          <div
            className={`text-sm font-bold font-mono tabular-nums ${
              c.contradictions > 0 ? 'text-rose-800' : 'text-emerald-800'
            }`}
          >
            {c.contradictions}
          </div>
        </div>
      </div>

      {/* Contradictions section */}
      {comparison.contradictions.length > 0 && (
        <div className="p-3 rounded-lg border border-rose-300 bg-rose-50/60 space-y-2">
          <div className="font-bold text-rose-900 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0" />
            <span>
              Contradicciones documentales detectadas ({comparison.contradictions.length}) — Prevalece el anexo oficial salvo resolución humana
            </span>
          </div>
          <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
            {comparison.contradictions.map((item, idx) => (
              <div
                key={`${item.elementKey}-${item.attribute}-${idx}`}
                className="p-2 rounded border border-rose-200 bg-white text-[10px] space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-900">
                  <span>
                    [{item.elementType}] <span className="font-mono">{item.elementKey}</span> ·{' '}
                    {item.attribute}
                  </span>
                  <span className="text-rose-800">Severidad: {item.severity}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <div className="p-1.5 rounded bg-slate-50 border border-slate-200">
                    <strong>Anexo oficial:</strong> {item.officialAnnexValue}
                  </div>
                  <div className="p-1.5 rounded bg-rose-50/60 border border-rose-200">
                    <strong>Análisis interno:</strong> {item.internalAnalysisValue}
                  </div>
                </div>
                <div className="text-slate-600">
                  <strong>Guía:</strong> {item.resolutionGuidance}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Selectable proposals (explicit human acceptance required) */}
      <div className="border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-slate-900">
            Propuestas complementarias seleccionables ({acceptedProposalIds.length}/
            {comparison.selectableProposals.length} aceptadas)
          </div>
          {comparison.selectableProposals.length > 0 && (
            <button
              type="button"
              disabled={acceptedProposalIds.length === 0}
              onClick={onApplyAcceptedProposals}
              className="px-3 py-1 rounded bg-[#1E4E8C] hover:bg-[#163A69] disabled:bg-slate-300 text-white font-semibold cursor-pointer whitespace-nowrap"
            >
              Aplicar propuestas aceptadas al borrador
            </button>
          )}
        </div>

        {comparison.selectableProposals.length === 0 ? (
          <div className="p-3 text-slate-600 text-[11px]">
            No hay propuestas adicionales por fusionar entre el anexo oficial y el análisis interno complementario.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 max-h-56 overflow-y-auto">
            {comparison.selectableProposals.map((prop) => {
              const checked = acceptedProposalIds.includes(prop.id);
              return (
                <label
                  key={prop.id}
                  className={`flex items-start gap-2.5 p-2.5 cursor-pointer transition-colors ${
                    checked ? 'bg-blue-50/40' : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleProposal(prop.id)}
                    className="mt-0.5 cursor-pointer"
                  />
                  <div className="flex-1 min-w-0 space-y-0.5 text-[10px]">
                    <div className="font-semibold text-slate-900">
                      {prop.title}{' '}
                      <span className="font-normal text-slate-500">
                        · {prop.sourceOrigin} · {prop.evidenceLevel}
                      </span>
                    </div>
                    <div className="text-slate-600">
                      Oficial (A): <span className="font-mono">{prop.officialValue}</span> → Propuesta (B):{' '}
                      <span className="font-mono text-[#1E4E8C]">{prop.proposedValue}</span>
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </div>

      <p className="text-[10px] text-slate-500">{comparison.governanceNotice}</p>
    </div>
  );
};
