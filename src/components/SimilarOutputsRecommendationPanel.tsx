import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  GitBranch,
  History,
  Link2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  ConfiguredOutput,
  ReuseOperationKind,
  StructuralSimilarityCandidate,
  StructuralSimilarityReport,
} from '../domain/types';

interface SimilarOutputsRecommendationPanelProps {
  title?: string;
  subtitle?: string;
  report: StructuralSimilarityReport;
  maxVisible?: number;
  compact?: boolean;
  onUseExisting?: (output: ConfiguredOutput) => void;
  onAssociateByReference?: (output: ConfiguredOutput) => void;
  onDeriveVariant?: (output: ConfiguredOutput) => void;
  onCreateRevision?: (output: ConfiguredOutput) => void;
  onDuplicateIndependent?: (output: ConfiguredOutput) => void;
}

export const SimilarOutputsRecommendationPanel: React.FC<
  SimilarOutputsRecommendationPanelProps
> = ({
  title = 'Salidas similares potencialmente reutilizables',
  subtitle,
  report,
  maxVisible = 4,
  compact = false,
  onUseExisting,
  onAssociateByReference,
  onDeriveVariant,
  onCreateRevision,
  onDuplicateIndependent,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(
    report.candidates[0]?.output.id || null
  );

  const visibleCandidates = report.candidates.slice(0, maxVisible);

  const getCompatBadgeClass = (
    compat: StructuralSimilarityCandidate['technicalCompatibility']
  ) => {
    if (compat === 'Compatible')
      return 'bg-emerald-50 text-emerald-900 border-emerald-300';
    if (compat === 'Compatible con ajustes')
      return 'bg-amber-50 text-amber-900 border-amber-300';
    return 'bg-rose-50 text-rose-900 border-rose-300';
  };

  const getNormBadgeClass = (
    norm: StructuralSimilarityCandidate['normativeEquivalence']
  ) => {
    if (norm.startsWith('Equivalente'))
      return 'bg-blue-50 text-blue-900 border-blue-300';
    if (norm.startsWith('Parcial'))
      return 'bg-indigo-50 text-indigo-900 border-indigo-300';
    if (norm.startsWith('No aplica'))
      return 'bg-slate-100 text-slate-700 border-slate-300';
    return 'bg-amber-50 text-amber-900 border-amber-300';
  };

  const triggerOperation = (
    op: ReuseOperationKind,
    output: ConfiguredOutput
  ) => {
    if (op === 'use_existing' && onUseExisting) onUseExisting(output);
    else if (op === 'associate_by_reference' && onAssociateByReference)
      onAssociateByReference(output);
    else if (op === 'derive_variant' && onDeriveVariant) onDeriveVariant(output);
    else if (op === 'create_revision' && onCreateRevision)
      onCreateRevision(output);
    else if (op === 'duplicate_independent' && onDuplicateIndependent)
      onDuplicateIndependent(output);
  };

  const isOperationWired = (op: ReuseOperationKind): boolean => {
    if (op === 'use_existing') return Boolean(onUseExisting);
    if (op === 'associate_by_reference') return Boolean(onAssociateByReference);
    if (op === 'derive_variant') return Boolean(onDeriveVariant);
    if (op === 'create_revision') return Boolean(onCreateRevision);
    if (op === 'duplicate_independent') return Boolean(onDuplicateIndependent);
    return false;
  };

  const renderOpIcon = (op: ReuseOperationKind) => {
    if (op === 'use_existing') return <Eye className="w-3.5 h-3.5" />;
    if (op === 'associate_by_reference') return <Link2 className="w-3.5 h-3.5" />;
    if (op === 'derive_variant') return <GitBranch className="w-3.5 h-3.5" />;
    if (op === 'create_revision') return <History className="w-3.5 h-3.5" />;
    return <Copy className="w-3.5 h-3.5" />;
  };

  if (visibleCandidates.length === 0) {
    return (
      <div className="p-3 rounded border border-slate-200 bg-slate-50 text-xs text-slate-600">
        <div className="font-semibold text-slate-800 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#1E4E8C]" />
          {title}
        </div>
        <p className="mt-1">{report.summary}</p>
      </div>
    );
  }

  return (
    <div
      className={`rounded-md border border-indigo-200 bg-indigo-50/40 ${
        compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-700" />
            <span>
              {title} ({report.candidates.length})
            </span>
          </div>
          <p className="text-[11px] text-slate-700 mt-0.5">
            {subtitle || report.summary}
          </p>
        </div>
        <span className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-indigo-200 text-[10px] font-semibold text-indigo-900 shrink-0">
          {report.semanticAnalysisMode}
        </span>
      </div>

      <div className="space-y-2">
        {visibleCandidates.map((cand) => {
          const isOpen = expandedId === cand.output.id;
          return (
            <div
              key={cand.output.id}
              className="rounded border border-slate-200 bg-white overflow-hidden"
            >
              <div className="p-2.5 flex flex-col md:flex-row md:items-center md:justify-between gap-2 bg-slate-50/70">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-mono font-bold text-[#1E4E8C]">
                      {cand.output.code}
                    </span>
                    <span className="font-mono text-[11px] text-slate-600">
                      v{cand.output.version}
                    </span>
                    <span className="font-semibold text-slate-900 truncate">
                      — {cand.output.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-300">
                      {cand.outputTypeFamily} · {cand.output.status}
                    </span>
                  </div>

                  {/* Clear 3-axis separation: Similitud vs Compatibilidad técnica vs Equivalencia normativa */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px]">
                    <span className="px-2 py-0.5 rounded font-bold bg-indigo-100 text-indigo-950 border border-indigo-300">
                      Similitud estructural: {cand.similarityScore}% ({cand.similarityLevel})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold border ${getCompatBadgeClass(
                        cand.technicalCompatibility
                      )}`}
                    >
                      Compatibilidad técnica: {cand.technicalCompatibility}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold border ${getNormBadgeClass(
                        cand.normativeEquivalence
                      )}`}
                    >
                      Normativa: {cand.normativeEquivalence}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExpandedId(isOpen ? null : cand.output.id)
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 shrink-0 cursor-pointer"
                >
                  {isOpen ? (
                    <>
                      Ocultar detalle <ChevronUp className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      Comparar y decidir <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>

              {isOpen && (
                <div className="p-3 border-t border-slate-200 space-y-2.5 text-[11px]">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="p-2 rounded bg-emerald-50/60 border border-emerald-200">
                      <div className="font-bold text-emerald-950 flex items-center gap-1 mb-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        Coincidencias ({cand.matches.length})
                      </div>
                      {cand.matches.length === 0 ? (
                        <div className="text-slate-600">Sin coincidencias destacadas.</div>
                      ) : (
                        <ul className="list-disc list-inside space-y-0.5 text-emerald-950">
                          {cand.matches.map((m, idx) => (
                            <li key={idx}>{m}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="p-2 rounded bg-amber-50/60 border border-amber-200">
                      <div className="font-bold text-amber-950 flex items-center gap-1 mb-1">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                        Diferencias ({cand.differences.length})
                      </div>
                      {cand.differences.length === 0 ? (
                        <div className="text-slate-600">Sin diferencias estructurales relevantes.</div>
                      ) : (
                        <ul className="list-disc list-inside space-y-0.5 text-amber-950">
                          {cand.differences.slice(0, 5).map((d, idx) => (
                            <li key={idx}>{d}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="p-2 rounded bg-slate-50 border border-slate-200">
                      <div className="font-bold text-slate-900 flex items-center gap-1 mb-1">
                        <ShieldAlert className="w-3.5 h-3.5 text-[#1E4E8C]" />
                        Restricciones e impacto ({cand.restrictions.length})
                      </div>
                      {cand.restrictions.length === 0 ? (
                        <div className="text-slate-600">Sin restricciones adicionales.</div>
                      ) : (
                        <ul className="list-disc list-inside space-y-0.5 text-slate-700">
                          {cand.restrictions.map((r, idx) => (
                            <li key={idx}>{r}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  {cand.matchedFields.length > 0 && (
                    <div className="p-2 rounded bg-slate-50 border border-slate-200">
                      <div className="font-semibold text-slate-800 mb-1">
                        Equivalencia de campos evaluada ({cand.matchedFields.length}):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {cand.matchedFields.map((mf, i) => (
                          <span
                            key={i}
                            className={`px-1.5 py-0.5 rounded border font-mono text-[10px] ${
                              mf.typeCompatible
                                ? 'bg-white border-slate-300 text-slate-800'
                                : 'bg-rose-50 border-rose-300 text-rose-900'
                            }`}
                            title={mf.detail}
                          >
                            {mf.queryFieldName === mf.candidateFieldName
                              ? mf.queryFieldName
                              : `${mf.queryFieldName} ↔ ${mf.candidateFieldName}`}{' '}
                            <span className="font-sans text-slate-500">({mf.matchType})</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="p-2 rounded bg-blue-50/60 border border-blue-200 text-blue-950">
                    <strong>Gobierno de reutilización:</strong> {cand.authorizationNotice}
                  </div>

                  {/* Decision alternatives with explicit consequences */}
                  <div className="space-y-1.5">
                    <div className="font-bold text-slate-800">
                      Alternativas disponibles (la decisión corresponde al usuario autorizado):
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                      {cand.operationAlternatives
                        .filter((alt) => isOperationWired(alt.operation))
                        .map((alt) => {
                          const isDisabled = Boolean(alt.disabledReason);
                          return (
                            <div
                              key={alt.operation}
                              className={`p-2 rounded border flex flex-col justify-between gap-1.5 ${
                                alt.recommended
                                  ? 'border-[#1E4E8C] bg-blue-50/40'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <div>
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-bold text-slate-900 flex items-center gap-1">
                                    {renderOpIcon(alt.operation)}
                                    {alt.label}
                                  </span>
                                  {alt.recommended && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#1E4E8C] text-white">
                                      Sugerida
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-600 mt-1">
                                  {alt.disabledReason || alt.consequence}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={isDisabled}
                                onClick={() => triggerOperation(alt.operation, cand.output)}
                                className={`w-full px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                                  isDisabled
                                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                    : alt.recommended
                                      ? 'bg-[#1E4E8C] text-white hover:bg-[#163A69] cursor-pointer'
                                      : 'bg-slate-100 text-slate-800 hover:bg-slate-200 cursor-pointer'
                                }`}
                              >
                                {alt.label}
                              </button>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
