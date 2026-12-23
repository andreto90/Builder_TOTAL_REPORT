import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  FileCode2,
  FileSpreadsheet,
  Table2,
} from 'lucide-react';
import {
  ProcessedStructureExportFormat,
  ProcessedStructureExportInput,
  triggerProcessedStructureDownload,
} from '../domain/structureExport';
import { loadPersistedPreviewSurfaceThemeId } from '../domain/previewSurfaceThemes';

interface ProcessedStructureExportMenuProps {
  exportInput: ProcessedStructureExportInput;
  label?: string;
  align?: 'left' | 'right';
  size?: 'sm' | 'xs';
  disabled?: boolean;
}

export const ProcessedStructureExportMenu: React.FC<
  ProcessedStructureExportMenuProps
> = ({
  exportInput,
  label = 'Exportar estructura',
  align = 'right',
  size = 'xs',
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [downloadedLabel, setDownloadedLabel] = useState<string>('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleDownload = (format: ProcessedStructureExportFormat) => {
    triggerProcessedStructureDownload(
      {
        ...exportInput,
        previewThemeId:
          exportInput.previewThemeId || loadPersistedPreviewSurfaceThemeId(),
      },
      format
    );
    setOpen(false);
    setDownloadedLabel(format.toUpperCase());
    window.setTimeout(() => setDownloadedLabel(''), 2200);
  };

  const isDisabled = disabled || exportInput.fields.length === 0;

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        disabled={isDisabled}
        aria-expanded={open}
        aria-label={label}
        data-testid="export-processed-structure-btn"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold transition-colors disabled:opacity-45 whitespace-nowrap cursor-pointer ${
          size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-2.5 py-1 text-[11px]'
        }`}
      >
        {downloadedLabel ? (
          <>
            <Check className="w-3.5 h-3.5 text-emerald-700" />
            <span className="text-emerald-800">Exportado ({downloadedLabel})</span>
          </>
        ) : (
          <>
            <Download className="w-3.5 h-3.5 text-[#1E4E8C]" />
            <span>{label}</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute mt-1 w-64 rounded-md border border-slate-200 bg-white shadow-lg z-50 py-1 text-left ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handleDownload('xlsx')}
            className="w-full px-3 py-2 hover:bg-slate-50 flex items-start gap-2 text-left cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <div className="text-[11px] font-semibold text-slate-900">
                Libro Excel de estructura (.xlsx)
              </div>
              <div className="text-[10px] text-slate-500">
                Vista previa con datos de prueba, resumen, diccionario, validaciones y pendientes.
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleDownload('csv')}
            className="w-full px-3 py-2 hover:bg-slate-50 flex items-start gap-2 text-left border-t border-slate-100 cursor-pointer"
          >
            <Table2 className="w-3.5 h-3.5 text-[#1E4E8C] shrink-0 mt-0.5" />
            <div>
              <div className="text-[11px] font-semibold text-slate-900">
                Diccionario de campos (.csv)
              </div>
              <div className="text-[10px] text-slate-500">
                Tabla UTF-8 lista para Excel con posiciones, tipos y evidencia.
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleDownload('json')}
            className="w-full px-3 py-2 hover:bg-slate-50 flex items-start gap-2 text-left border-t border-slate-100 cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5 text-slate-700 shrink-0 mt-0.5" />
            <div>
              <div className="text-[11px] font-semibold text-slate-900">
                Especificación técnica (.json)
              </div>
              <div className="text-[10px] text-slate-500">
                Esquema estructurado completo con parámetros y trazabilidad.
              </div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
};
