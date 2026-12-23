import React from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import type { TotaliaAnalysisPhase } from '../domain/totaliaProgress';

interface TotaliaUploadProgressBarProps {
  overallPercent: number;
  uploadingCount: number;
  readyCount: number;
  totalCount: number;
  activeFileName?: string;
}

export const TotaliaUploadProgressBar: React.FC<TotaliaUploadProgressBarProps> = ({
  overallPercent,
  uploadingCount,
  readyCount,
  totalCount,
  activeFileName,
}) => {
  const safePercent = Math.max(0, Math.min(100, Math.round(overallPercent)));
  const isComplete = uploadingCount === 0 && readyCount === totalCount && totalCount > 0;

  return (
    <div
      data-testid="totalia-upload-progress"
      className={`rounded-xl border px-3.5 py-2.5 transition-colors ${
        isComplete
          ? 'border-emerald-200 bg-emerald-50/50'
          : 'border-blue-200 bg-blue-50/50'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          {isComplete ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          ) : (
            <Upload className="w-3.5 h-3.5 text-[#1E4E8C] shrink-0 animate-pulse" />
          )}
          <span className="font-semibold text-slate-900 truncate">
            {isComplete
              ? `Documentos cargados y verificados (${readyCount}/${totalCount})`
              : `Subiendo documentos al servidor (${readyCount}/${totalCount} listos)...`}
          </span>
        </div>
        <span className="font-mono font-bold text-[#1E4E8C] tabular-nums shrink-0">
          {safePercent}%
        </span>
      </div>

      <div
        role="progressbar"
        aria-label="Progreso de carga de documentos"
        aria-valuenow={safePercent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="w-full h-2 rounded-full bg-slate-200/90 overflow-hidden"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ease-out ${
            isComplete ? 'bg-emerald-600' : 'bg-[#1E4E8C]'
          }`}
          style={{ width: `${Math.max(isComplete ? 100 : 4, safePercent)}%` }}
        />
      </div>

      {!isComplete && activeFileName && (
        <p className="text-[10px] text-slate-600 mt-1 truncate">
          Transfiriendo: <span className="font-medium text-slate-800">{activeFileName}</span>
        </p>
      )}
    </div>
  );
};

interface TotaliaAnalysisProgressBarProps {
  percent: number;
  phase: TotaliaAnalysisPhase;
  label: string;
  detail?: string;
  elapsedSeconds: number;
  attempt?: number;
  maxAttempts?: number;
  modelLabel?: string;
  onCancel?: () => void;
}

const ANALYSIS_STEPS: Array<{
  id: string;
  label: string;
  minPhaseIndex: number;
}> = [
  { id: 'upload', label: '1. Recepción', minPhaseIndex: 0 },
  { id: 'extract', label: '2. Extracción', minPhaseIndex: 1 },
  { id: 'analyze', label: '3. Análisis TOTALiA®', minPhaseIndex: 2 },
  { id: 'validate', label: '4. Validación y suficiencia', minPhaseIndex: 3 },
];

function getPhaseIndex(phase: TotaliaAnalysisPhase): number {
  switch (phase) {
    case 'uploading':
      return 0;
    case 'extracting':
    case 'preparing':
      return 1;
    case 'analyzing':
    case 'retrying':
      return 2;
    case 'validating':
      return 3;
    case 'completed':
      return 4;
    default:
      return 0;
  }
}

function formatElapsed(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const TotaliaAnalysisProgressBar: React.FC<TotaliaAnalysisProgressBarProps> = ({
  percent,
  phase,
  label,
  detail,
  elapsedSeconds,
  attempt,
  maxAttempts,
  modelLabel,
  onCancel,
}) => {
  const safePercent = Math.max(4, Math.min(100, Math.round(percent)));
  const currentStepIndex = getPhaseIndex(phase);
  const isRetrying = phase === 'retrying';

  return (
    <div
      data-testid="totalia-analysis-progress"
      role="status"
      aria-live="polite"
      className="rounded-xl border border-blue-200 bg-gradient-to-b from-white to-slate-50/90 p-4 shadow-xs space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
              isRetrying
                ? 'bg-amber-50 border-amber-200 text-amber-700'
                : 'bg-blue-50 border-blue-200 text-[#1E4E8C]'
            }`}
          >
            {isRetrying ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Loader2 className="w-4 h-4 animate-spin" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-900 text-xs">
                {label || 'Analizando insumos con TOTALiA®...'}
              </span>
              {modelLabel && isRetrying && (
                <span className="px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 text-[10px] font-semibold">
                  {modelLabel}
                </span>
              )}
              {attempt && maxAttempts && attempt > 1 && (
                <span className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-slate-600 text-[10px] font-mono tabular-nums">
                  Intento {attempt}/{maxAttempts}
                </span>
              )}
            </div>
            {detail && (
              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                {detail}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1 text-[11px] font-mono text-slate-500 tabular-nums">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>{formatElapsed(elapsedSeconds)}</span>
          </div>
          <span className="text-sm font-bold font-mono text-[#1E4E8C] tabular-nums min-w-[3ch] text-right">
            {safePercent}%
          </span>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cancelar análisis en curso"
              className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Cancelar</span>
            </button>
          )}
        </div>
      </div>

      {/* Determinate advancing status bar */}
      <div
        role="progressbar"
        aria-label="Avance del análisis de TOTALiA"
        aria-valuenow={safePercent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden"
      >
        <div
          className={`h-full rounded-full transition-all duration-500 ease-out relative overflow-hidden ${
            isRetrying ? 'bg-amber-600' : 'bg-[#1E4E8C]'
          }`}
          style={{ width: `${safePercent}%` }}
        >
          {safePercent < 100 && (
            <div className="absolute inset-0 tr-shimmer-bar opacity-45" aria-hidden="true" />
          )}
        </div>
      </div>

      {/* 4-Stage Milestone Indicators */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
        {ANALYSIS_STEPS.map((step) => {
          const isDone = currentStepIndex > step.minPhaseIndex;
          const isCurrent = currentStepIndex === step.minPhaseIndex;
          return (
            <div
              key={step.id}
              className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-semibold flex items-center gap-1.5 transition-colors ${
                isDone
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                  : isCurrent
                  ? 'border-blue-300 bg-blue-50 text-[#1E4E8C]'
                  : 'border-slate-200 bg-white text-slate-400'
              }`}
            >
              {isDone ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
              ) : isCurrent ? (
                <Loader2 className="w-3 h-3 text-[#1E4E8C] animate-spin shrink-0" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-slate-300 shrink-0" />
              )}
              <span className="truncate">{step.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
