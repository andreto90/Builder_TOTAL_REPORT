import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { StructureField } from '../domain/types';
import {
  evaluateColumnPreviewQuality,
  getColumnTypeBadgeMeta,
} from '../domain/wizardStructurePreview';
import type { WizardFieldUpdatePatch } from './WizardGraphicalStructureEditor';

const DATE_MASK_PRESETS = ['YYYY-MM-DD', 'YYYYMMDD', 'DD/MM/YYYY', 'DD-MM-YYYY'];
const BOOL_MASK_PRESETS = ['S/N', '1/0', 'true/false'];

interface WizardColumnInspectorBarProps {
  field: StructureField;
  fieldIndex: number;
  totalFields: number;
  isFixedWidth: boolean;
  structureOrigin: 'annex' | 'template' | 'empty';
  onUpdateField: (fieldId: string, patch: WizardFieldUpdatePatch) => void;
  onReorderFields: (fromIndex: number, toIndex: number) => void;
  onDeleteField: (fieldId: string) => void;
  onClose: () => void;
}

export const WizardColumnInspectorBar: React.FC<WizardColumnInspectorBarProps> = ({
  field,
  fieldIndex,
  totalFields,
  isFixedWidth,
  structureOrigin,
  onUpdateField,
  onReorderFields,
  onDeleteField,
  onClose,
}) => {
  const typeMeta = getColumnTypeBadgeMeta(field.dataType);
  const quality = evaluateColumnPreviewQuality(field, { isFixedWidth });
  const canDelete = structureOrigin === 'empty' || totalFields > 1;

  return (
    <section
      data-testid="wizard-column-inspector"
      aria-label={`Propiedades de la columna ${field.label}`}
      className="rounded-md border border-[#1E4E8C]/35 bg-white shadow-xs overflow-hidden"
    >
      {/* Inspector Header */}
      <div className="px-3.5 py-2 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#1E4E8C] shrink-0" />
          <span className="text-[11px] font-bold text-[#0F1F38] truncate">
            Columna {String(fieldIndex + 1).padStart(2, '0')}: {field.label}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-[#0F1F38] font-mono text-[10px] font-semibold">
            {typeMeta.code}
          </span>
          <span className="text-[10px] font-mono text-slate-500">
            {field.recordSection}
            {field.recordTypeCode ? ` · Tipo ${field.recordTypeCode}` : ''}
            {isFixedWidth && field.startPosition && field.endPosition
              ? ` · Pos ${field.startPosition}–${field.endPosition}`
              : ''}
          </span>
          <span
            title={quality.reason}
            className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
              quality.status === 'complete'
                ? 'text-emerald-700'
                : quality.status === 'warning'
                ? 'text-rose-700'
                : 'text-amber-700'
            }`}
          >
            {quality.status === 'complete' ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <AlertTriangle className="w-3 h-3" />
            )}
            <span>{quality.label}</span>
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={fieldIndex <= 0}
            onClick={() => onReorderFields(fieldIndex, fieldIndex - 1)}
            aria-label={`Mover columna ${field.label} a la izquierda`}
            title="Mover columna una posición a la izquierda"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[10px] font-medium text-slate-700 disabled:opacity-35 cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
            <span className="hidden sm:inline">Izquierda</span>
          </button>
          <button
            type="button"
            disabled={fieldIndex >= totalFields - 1}
            onClick={() => onReorderFields(fieldIndex, fieldIndex + 1)}
            aria-label={`Mover columna ${field.label} a la derecha`}
            title="Mover columna una posición a la derecha"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[10px] font-medium text-slate-700 disabled:opacity-35 cursor-pointer"
          >
            <span className="hidden sm:inline">Derecha</span>
            <ArrowRight className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={!canDelete}
            onClick={() => onDeleteField(field.id)}
            aria-label={`Eliminar columna ${field.label} desde inspector`}
            title="Eliminar columna"
            className="p-1 rounded border border-slate-200 text-slate-500 hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar inspector de columna"
            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inspector Editable Form Grid */}
      <div className="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-[11px] bg-white">
        <div className="col-span-2 sm:col-span-1 lg:col-span-2">
          <label
            htmlFor="inspector-col-label"
            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
          >
            Etiqueta funcional
          </label>
          <input
            id="inspector-col-label"
            type="text"
            aria-label={`Nombre columna ${fieldIndex + 1}`}
            value={field.label}
            onChange={(e) => onUpdateField(field.id, { label: e.target.value })}
            className="w-full border border-slate-300 rounded px-2 py-1 bg-white text-[11px] font-medium text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
          />
        </div>

        <div>
          <label
            htmlFor="inspector-col-tech"
            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
          >
            Nombre técnico (encabezado)
          </label>
          <input
            id="inspector-col-tech"
            type="text"
            aria-label={`Nombre técnico columna ${fieldIndex + 1}`}
            value={field.technicalName}
            onChange={(e) => onUpdateField(field.id, { technicalName: e.target.value })}
            className="w-full border border-slate-300 rounded px-2 py-1 bg-white font-mono text-[11px] text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
          />
        </div>

        <div>
          <label
            htmlFor="inspector-col-type"
            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
          >
            Tipo de dato
          </label>
          <select
            id="inspector-col-type"
            aria-label={`Tipo columna ${fieldIndex + 1}`}
            value={field.dataType}
            onChange={(e) =>
              onUpdateField(field.id, {
                dataType: e.target.value as StructureField['dataType'],
              })
            }
            className="w-full border border-slate-300 rounded px-2 py-1 bg-white text-[11px] text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
          >
            <option value="Texto">ABC · Texto</option>
            <option value="Entero">123 · Entero</option>
            <option value="Decimal">1.2 · Decimal</option>
            <option value="Fecha">FEC · Fecha</option>
            <option value="Booleano">S/N · Booleano</option>
            <option value="Catálogo">CAT · Catálogo</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="inspector-col-length"
            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
          >
            Longitud (car.)
          </label>
          <input
            id="inspector-col-length"
            type="number"
            min={1}
            max={999}
            aria-label={`Longitud columna ${fieldIndex + 1}`}
            value={field.length}
            onChange={(e) =>
              onUpdateField(field.id, {
                length: Math.max(1, Number(e.target.value) || 1),
              })
            }
            className="w-full border border-slate-300 rounded px-2 py-1 bg-white text-right font-mono tabular-nums text-[11px] text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
          />
        </div>

        <div className="flex flex-col justify-between">
          <span className="block text-[10px] font-semibold text-slate-600 mb-0.5">
            Regla de presencia
          </span>
          <label className="inline-flex items-center gap-1.5 h-[26px] px-2 rounded border border-slate-200 bg-slate-50 text-[11px] text-slate-800 cursor-pointer select-none">
            <input
              type="checkbox"
              aria-label={`Obligatorio columna ${fieldIndex + 1}`}
              checked={field.required}
              onChange={(e) => onUpdateField(field.id, { required: e.target.checked })}
              className="rounded border-slate-300 text-[#1E4E8C]"
            />
            <span>Obligatorio</span>
          </label>
        </div>

        {/* Second row: Mask, Scale / Sample, Alignment, Padding */}
        <div className="col-span-2">
          <label
            htmlFor="inspector-col-mask"
            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
          >
            Máscara / formato de salida
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              id="inspector-col-mask"
              type="text"
              aria-label={`Máscara formato columna ${fieldIndex + 1}`}
              value={field.formatMask || ''}
              onChange={(e) => onUpdateField(field.id, { formatMask: e.target.value })}
              placeholder={
                field.dataType === 'Fecha'
                  ? 'Ej. YYYY-MM-DD'
                  : field.dataType === 'Booleano'
                  ? 'Ej. S/N o 1/0'
                  : 'Opcional'
              }
              className="flex-1 min-w-[120px] border border-slate-300 rounded px-2 py-1 bg-white font-mono text-[11px] text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
            />
            {(field.dataType === 'Fecha' || field.dataType === 'Booleano') && (
              <div className="flex flex-wrap gap-1">
                {(field.dataType === 'Fecha' ? DATE_MASK_PRESETS : BOOL_MASK_PRESETS).map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onUpdateField(field.id, { formatMask: preset })}
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-mono cursor-pointer ${
                        field.formatMask === preset
                          ? 'border-[#0F1F38] bg-[#0F1F38] text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        </div>

        {field.dataType === 'Decimal' && (
          <div>
            <label
              htmlFor="inspector-col-scale"
              className="block text-[10px] font-semibold text-slate-600 mb-0.5"
            >
              Decimales (escala)
            </label>
            <input
              id="inspector-col-scale"
              type="number"
              min={0}
              max={4}
              aria-label={`Decimales columna ${fieldIndex + 1}`}
              value={typeof field.scale === 'number' ? field.scale : 2}
              onChange={(e) =>
                onUpdateField(field.id, {
                  scale: Math.max(0, Math.min(4, Number(e.target.value) || 0)),
                })
              }
              className="w-full border border-slate-300 rounded px-2 py-1 bg-white font-mono tabular-nums text-[11px] text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="inspector-col-align"
            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
          >
            Alineación posicional
          </label>
          <select
            id="inspector-col-align"
            aria-label={`Alineación columna ${fieldIndex + 1}`}
            value={field.alignment || 'Izquierda'}
            onChange={(e) =>
              onUpdateField(field.id, {
                alignment: e.target.value as StructureField['alignment'],
              })
            }
            className="w-full border border-slate-300 rounded px-2 py-1 bg-white text-[11px] text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
          >
            <option value="Izquierda">Izquierda</option>
            <option value="Derecha">Derecha</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="inspector-col-pad"
            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
          >
            Carácter de relleno
          </label>
          <select
            id="inspector-col-pad"
            aria-label={`Relleno columna ${fieldIndex + 1}`}
            value={field.paddingChar || ' '}
            onChange={(e) =>
              onUpdateField(field.id, {
                paddingChar: e.target.value as StructureField['paddingChar'],
              })
            }
            className="w-full border border-slate-300 rounded px-2 py-1 bg-white text-[11px] text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
          >
            <option value=" ">Espacio (&apos; &apos;)</option>
            <option value="0">Cero (0)</option>
            <option value="Ninguno">Sin relleno</option>
          </select>
        </div>

        <div className={field.dataType === 'Decimal' ? 'col-span-1' : 'col-span-2'}>
          <label
            htmlFor="inspector-col-default"
            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
          >
            Valor fijo / muestra
          </label>
          <input
            id="inspector-col-default"
            type="text"
            aria-label={`Valor fijo columna ${fieldIndex + 1}`}
            value={field.defaultValue || ''}
            onChange={(e) => onUpdateField(field.id, { defaultValue: e.target.value })}
            placeholder="Vacío = serie sintética automática"
            className="w-full border border-slate-300 rounded px-2 py-1 bg-white font-mono text-[11px] text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
          />
        </div>
      </div>

      {/* Normative Evidence Footer when present */}
      {(field.evidenceSourceRef || field.documentLocation || quality.status !== 'complete') && (
        <div className="px-3.5 py-1.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600">
          <div className="flex items-center gap-1.5 min-w-0">
            <ShieldCheck className="w-3 h-3 text-[#1E4E8C] shrink-0" />
            <span className="truncate">
              {field.evidenceSourceRef ||
                field.documentLocation ||
                quality.reason}
            </span>
          </div>
          {Array.isArray(field.allowedValues) && field.allowedValues.length > 0 && (
            <span className="font-mono text-slate-700 shrink-0">
              Valores permitidos: {field.allowedValues.slice(0, 5).join(', ')}
              {field.allowedValues.length > 5 ? '…' : ''}
            </span>
          )}
        </div>
      )}
    </section>
  );
};
