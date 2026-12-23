import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  HelpCircle,
  Info,
  Lightbulb,
} from 'lucide-react';
import type {
  WizardGuidanceActionKey,
  WizardGuidanceItem,
  WizardReadinessCheck,
} from '../domain/wizardGuidance';

interface WizardHelpTooltipProps {
  label: string;
  title?: string;
  content: string;
  align?: 'left' | 'center' | 'right';
  side?: 'top' | 'bottom';
  className?: string;
}

/**
 * Sober, keyboard-accessible contextual tooltip button for the output configuration wizard.
 * Opens on hover, focus, or click without cluttering the interface.
 */
export const WizardHelpTooltip: React.FC<WizardHelpTooltipProps> = ({
  label,
  title,
  content,
  align = 'center',
  side = 'bottom',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const containerRef = useRef<HTMLSpanElement>(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!pinned) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPinned(false);
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinned(false);
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [pinned]);

  const positionAlignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
      ? 'right-0'
      : 'left-1/2 -translate-x-1/2';

  const positionSideClass = side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2';

  return (
    <span
      ref={containerRef}
      className={`relative inline-flex items-center align-middle ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => {
        if (!pinned) setOpen(false);
      }}
    >
      <button
        type="button"
        aria-label={`Ayuda: ${label}`}
        aria-describedby={open ? tooltipId : undefined}
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          if (!pinned) setOpen(false);
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setPinned((prev) => {
            const next = !prev;
            setOpen(next);
            return next;
          });
        }}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full text-slate-400 hover:text-[#1E4E8C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E4E8C] transition-colors cursor-pointer"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`absolute z-50 ${positionSideClass} ${positionAlignClass} w-64 sm:w-72 rounded-md bg-[#0F1F38] text-slate-100 border border-slate-700 shadow-lg px-3 py-2.5 text-left font-normal normal-case tracking-normal leading-relaxed pointer-events-auto`}
        >
          {title && (
            <span className="block text-[11px] font-semibold text-white mb-0.5">
              {title}
            </span>
          )}
          <span className="block text-[11px] text-slate-200">{content}</span>
        </span>
      )}
    </span>
  );
};

interface WizardGuidanceStripProps {
  items: WizardGuidanceItem[];
  onAction: (actionKey: WizardGuidanceActionKey, targetFieldId?: string) => void;
}

/**
 * Compact, sober contextual suggestion strip reminding the user about pending
 * or recommended configuration choices for the active step.
 */
export const WizardGuidanceStrip: React.FC<WizardGuidanceStripProps> = ({
  items,
  onAction,
}) => {
  const [expandedAll, setExpandedAll] = useState(false);

  if (items.length === 0) return null;

  const warnings = items.filter((i) => i.severity === 'warning');
  const ordered = [...warnings, ...items.filter((i) => i.severity !== 'warning')];
  const visible = expandedAll ? ordered : ordered.slice(0, warnings.length > 0 ? Math.max(1, warnings.length) : 1);
  const hiddenCount = ordered.length - visible.length;

  return (
    <div
      data-testid="wizard-contextual-guidance"
      className={`rounded-md border px-3.5 py-2.5 space-y-2 ${
        warnings.length > 0
          ? 'border-amber-300 bg-amber-50/60'
          : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
          {warnings.length > 0 ? (
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          ) : (
            <Lightbulb className="w-3.5 h-3.5 text-[#1E4E8C] shrink-0" />
          )}
          <span>
            {warnings.length > 0
              ? 'Verificaciones recomendadas antes de continuar'
              : 'Sugerencia contextual de configuración'}
          </span>
        </div>
        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setExpandedAll((prev) => !prev)}
            className="text-[11px] font-medium text-[#1E4E8C] hover:underline whitespace-nowrap cursor-pointer"
          >
            Ver {hiddenCount} sugerencia(s) más
          </button>
        )}
        {expandedAll && ordered.length > 1 && (
          <button
            type="button"
            onClick={() => setExpandedAll(false)}
            className="text-[11px] font-medium text-slate-500 hover:text-slate-800 hover:underline whitespace-nowrap cursor-pointer"
          >
            Mostrar menos
          </button>
        )}
      </div>

      <ul className="space-y-1.5">
        {visible.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 text-[11px] leading-snug"
          >
            <div className="min-w-0 flex-1 text-slate-700">
              <span
                className={`font-semibold ${
                  item.severity === 'warning' ? 'text-amber-950' : 'text-slate-900'
                }`}
              >
                {item.title}:
              </span>{' '}
              <span>{item.detail}</span>
            </div>
            {item.actionLabel && item.actionKey && (
              <button
                type="button"
                onClick={() => onAction(item.actionKey!, item.targetFieldId)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-[#1E4E8C] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{item.actionLabel}</span>
                <ChevronRight className="w-3 h-3" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

interface WizardReadinessSummaryProps {
  checks: WizardReadinessCheck[];
  onGoToStep: (step: 1 | 2 | 3) => void;
}

/**
 * Step 4 pre-creation readiness overview with 1-click navigation back to any incomplete step.
 */
export const WizardReadinessSummary: React.FC<WizardReadinessSummaryProps> = ({
  checks,
  onGoToStep,
}) => {
  return (
    <div
      data-testid="wizard-readiness-checklist"
      className="rounded-md border border-slate-200 bg-white px-4 py-3"
    >
      <div className="text-[11px] font-semibold text-slate-800 mb-2">
        Lista de verificación previa a la creación
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {checks.map((chk) => (
          <div
            key={chk.id}
            className="flex items-start justify-between gap-2.5 p-2.5 rounded border border-slate-200/80 bg-slate-50/50"
          >
            <div className="flex items-start gap-2 min-w-0">
              {chk.status === 'complete' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : chk.status === 'pending' ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-900">
                  {chk.label}
                </div>
                <div className="text-[11px] text-slate-600 truncate" title={chk.detail}>
                  {chk.detail}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onGoToStep(chk.targetStep)}
              className="text-[11px] font-semibold text-[#1E4E8C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Paso {chk.targetStep}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
