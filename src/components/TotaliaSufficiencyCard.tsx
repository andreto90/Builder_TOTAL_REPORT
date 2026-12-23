import React, { useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FilePlus2,
  FileSearch,
  Info,
  Sparkles,
} from 'lucide-react';
import type { NormativeAnnexInterpretation } from '../domain/annexInterpreterTypes';
import { evaluateAnnexSufficiency } from '../domain/annexSufficiency';

interface TotaliaSufficiencyCardProps {
  interpretation: NormativeAnnexInterpretation;
  onAddMoreInputs?: () => void;
}

export const TotaliaSufficiencyCard: React.FC<TotaliaSufficiencyCardProps> = ({
  interpretation,
  onAddMoreInputs,
}) => {
  const assessment = useMemo(
    () =>
      interpretation.sufficiencyAssessment ||
      evaluateAnnexSufficiency(interpretation),
    [interpretation]
  );

  const cfg = interpretation.suggestedOutputConfig;
  const delimLabel =
    cfg.delimiter === '\t'
      ? 'Tabulador'
      : cfg.delimiter && cfg.delimiter !== 'N/A'
      ? cfg.delimiter
      : '';

  const statusConfig = {
    Suficiente: {
      container: 'border-emerald-200 bg-white',
      headerBg: 'bg-emerald-50/70 border-b border-emerald-200',
      badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
      label: 'Información suficiente',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />,
    },
    Parcial: {
      container: 'border-amber-200 bg-white',
      headerBg: 'bg-amber-50/70 border-b border-amber-200',
      badge: 'bg-amber-100 text-amber-950 border-amber-300',
      label: 'Información parcial',
      icon: <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />,
    },
    Insuficiente: {
      container: 'border-rose-200 bg-white',
      headerBg: 'bg-rose-50/70 border-b border-rose-200',
      badge: 'bg-rose-100 text-rose-900 border-rose-300',
      label: 'Información insuficiente',
      icon: <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />,
    },
  }[assessment.status];

  const blockingMissingCount = assessment.missingRequirements.filter(
    (m) => m.impact === 'Bloqueante'
  ).length;

  return (
    <section
      aria-label="Diagnóstico de suficiencia y coherencia TOTALiA"
      className={`rounded-lg border overflow-hidden ${statusConfig.container}`}
    >
      {/* Top Status Header */}
      <div
        className={`px-4 py-3 flex flex-wrap items-center justify-between gap-2 ${statusConfig.headerBg}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {statusConfig.icon}
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#0F1F38] leading-snug">
              {assessment.summaryHeadline}
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5">
              Diagnóstico de suficiencia y coherencia multi-fuente · TOTALiA®
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="px-2 py-0.5 rounded border border-slate-200 bg-white text-slate-700 font-mono">
            Formato: {cfg.recommendedFamily}
            {delimLabel ? ` · ${delimLabel}` : ''} · {cfg.encoding}
          </span>
          <span
            className={`px-2 py-0.5 rounded border font-semibold ${statusConfig.badge}`}
          >
            {statusConfig.label}
          </span>
        </div>
      </div>

      {/* Format Rationale & Cross-Source Coherence */}
      <div className="px-4 py-3 bg-slate-50/60 border-b border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
        <div className="space-y-1">
          <div className="font-semibold text-slate-800 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#1E4E8C] shrink-0" />
            <span>Sustento del formato sugerido</span>
          </div>
          <p className="text-slate-600 leading-relaxed">
            {assessment.formatRationale}
          </p>
        </div>

        <div className="space-y-1">
          <div className="font-semibold text-slate-800 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-[#1E4E8C] shrink-0" />
            <span>Coherencia entre fuentes analizadas</span>
          </div>
          <p className="text-slate-600 leading-relaxed">
            {assessment.coherenceSummary}
          </p>
        </div>
      </div>

      {/* Coherence Warnings if any */}
      {assessment.coherenceIssues.length > 0 && (
        <div className="px-4 py-2.5 bg-amber-50/60 border-b border-amber-200 text-[11px] text-amber-950 space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>Observaciones de coherencia técnica a verificar</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-amber-900">
            {assessment.coherenceIssues.map((issue, idx) => (
              <li key={idx}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Side-by-side: Qué encontró vs Qué falta */}
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {/* Left: Qué encontró TOTALiA */}
        <div className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
              <FileSearch className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Qué encontró TOTALiA® ({assessment.foundItems.length})</span>
            </h4>
          </div>

          {assessment.foundItems.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              No se identificaron elementos técnicos estructurados en los insumos recibidos.
            </p>
          ) : (
            <ul className="space-y-2">
              {assessment.foundItems.map((item, idx) => (
                <li
                  key={`${item.area}-${idx}`}
                  className="text-[11px] p-2.5 rounded border border-slate-200 bg-slate-50/50 space-y-0.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-slate-900">{item.area}</span>
                    {item.sourceRef && (
                      <span className="font-mono text-[10px] text-slate-500">
                        {item.sourceRef}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600 leading-relaxed">{item.detail}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Right: Qué falta */}
        <div className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
              <AlertTriangle
                className={`w-3.5 h-3.5 shrink-0 ${
                  blockingMissingCount > 0 ? 'text-rose-700' : 'text-amber-700'
                }`}
              />
              <span>
                Qué falta para completar ({assessment.missingRequirements.length})
              </span>
            </h4>
            {blockingMissingCount > 0 && (
              <span className="text-[10px] font-semibold text-rose-800">
                {blockingMissingCount} bloqueante(s)
              </span>
            )}
          </div>

          {assessment.missingRequirements.length === 0 ? (
            <div className="p-3 rounded border border-emerald-200 bg-emerald-50/60 text-[11px] text-emerald-900">
              No se detectaron vacíos críticos. Revise los campos propuestos y confirme el borrador para continuar en el editor de estructura.
            </div>
          ) : (
            <ul className="space-y-2">
              {assessment.missingRequirements.map((req, idx) => (
                <li
                  key={`${req.area}-${idx}`}
                  className={`text-[11px] p-2.5 rounded border space-y-1 ${
                    req.impact === 'Bloqueante'
                      ? 'border-rose-200 bg-rose-50/40'
                      : 'border-amber-200 bg-amber-50/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-slate-900">{req.area}</span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                        req.impact === 'Bloqueante'
                          ? 'bg-rose-100 text-rose-900 border-rose-200'
                          : 'bg-amber-100 text-amber-900 border-amber-200'
                      }`}
                    >
                      {req.impact}
                    </span>
                  </div>
                  <p className="text-slate-700 leading-relaxed">{req.detail}</p>
                  <p className="text-[10px] text-slate-600">
                    <strong className="text-slate-800">Qué aportar:</strong>{' '}
                    {req.suggestedInput}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Action Footer when information is Partial or Insufficient */}
      {assessment.status !== 'Suficiente' && onAddMoreInputs && (
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-600">
            Puede adjuntar documentos adicionales (diccionario técnico, análisis regulatorio o ejemplo) o completar los datos escritos sin perder lo ya cargado.
          </span>
          <button
            type="button"
            onClick={onAddMoreInputs}
            className="px-3 py-1.5 rounded-md border border-[#1E4E8C] bg-white hover:bg-blue-50 text-[#1E4E8C] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Agregar documentos o aclarar por escrito</span>
          </button>
        </div>
      )}
    </section>
  );
};
