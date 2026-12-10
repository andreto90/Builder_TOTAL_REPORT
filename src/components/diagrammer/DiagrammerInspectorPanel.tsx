import React, { useState } from 'react';
import {
  CheckCircle2,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  ConfiguredOutput,
  OutputValidationRule,
  StructureField,
  TechnicalFamily,
} from '../../domain/types';
import { canEditFieldProperty } from '../../domain/normativeNormalization';
import { isRegulatoryConfiguredOutput } from '../../domain/engine';
import type { EditableFieldProperty } from '../../domain/visualDiagrammerEngine';

interface DiagrammerInspectorPanelProps {
  output: ConfiguredOutput;
  family: TechnicalFamily;
  isFixedWidth: boolean;
  selectedField: StructureField | null;
  readOnly: boolean;
  enforceNormativeProtection: boolean;
  onUpdateProperty: (
    fieldId: string,
    property: EditableFieldProperty,
    value: unknown
  ) => void;
  onConfirmField: (fieldId: string) => void;
  onRemoveField: (fieldId: string) => void;
  onToggleRule: (ruleId: string, enabled: boolean) => void;
  onAddRule: (params: {
    fieldTechnicalName: string;
    name: string;
    conditionExpression: string;
    severity: 'Bloqueante' | 'Advertencia';
    diagnosticMessage: string;
  }) => void;
}

export const DiagrammerInspectorPanel: React.FC<DiagrammerInspectorPanelProps> = ({
  output,
  family,
  isFixedWidth,
  selectedField,
  readOnly,
  enforceNormativeProtection,
  onUpdateProperty,
  onConfirmField,
  onRemoveField,
  onToggleRule,
  onAddRule,
}) => {
  const [showAddRuleForm, setShowAddRuleForm] = useState(false);
  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleExpr, setNewRuleExpr] = useState('');
  const [newRuleSeverity, setNewRuleSeverity] = useState<'Bloqueante' | 'Advertencia'>(
    'Bloqueante'
  );
  const [newRuleMsg, setNewRuleMsg] = useState('');

  if (!selectedField) {
    return (
      <aside
        aria-label="Inspector de propiedades"
        data-testid="diagrammer-inspector"
        className="flex flex-col h-full bg-white border-l border-slate-200 p-6 items-center justify-center text-center"
      >
        <p className="text-xs font-semibold text-slate-700">Ningún campo seleccionado</p>
        <p className="mt-1 text-[11px] text-slate-500 max-w-[220px]">
          Seleccione un bloque en el lienzo visual o en el navegador estructural para editar sus
          propiedades y validaciones.
        </p>
      </aside>
    );
  }

  const isRegulatory = isRegulatoryConfiguredOutput(output);

  const getPerm = (prop: EditableFieldProperty) => {
    if (readOnly) {
      return {
        editable: false,
        isNormativeProtected: false,
        reason: 'Salida publicada o aprobada: solo consulta. Cree una nueva revisión para editar.',
      };
    }
    if (!enforceNormativeProtection) {
      return {
        editable: true,
        isNormativeProtected: false,
        reason: 'Propiedad editable en copia de trabajo.',
      };
    }
    return canEditFieldProperty(selectedField, prop, isRegulatory);
  };

  const applicableRules: OutputValidationRule[] = output.validationRules.filter(
    (r) =>
      r.targetFieldOrRole.toLowerCase() === selectedField.technicalName.toLowerCase() ||
      r.targetFieldOrRole === '*'
  );

  const isFieldProtected = selectedField.protectionClass === 'Normativa protegida';
  const canDeleteField =
    !readOnly &&
    output.fields.length > 1 &&
    !(enforceNormativeProtection && isRegulatory && isFieldProtected);

  const renderLockHint = (prop: EditableFieldProperty) => {
    const perm = getPerm(prop);
    if (perm.editable || !perm.isNormativeProtected) return null;
    return (
      <span
        title={perm.reason}
        className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#1E4E8C]"
      >
        <Lock className="w-2.5 h-2.5" />
        Protegido
      </span>
    );
  };

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleName.trim() || !newRuleExpr.trim()) return;
    onAddRule({
      fieldTechnicalName: selectedField.technicalName,
      name: newRuleName,
      conditionExpression: newRuleExpr,
      severity: newRuleSeverity,
      diagnosticMessage: newRuleMsg,
    });
    setNewRuleName('');
    setNewRuleExpr('');
    setNewRuleMsg('');
    setShowAddRuleForm(false);
  };

  return (
    <aside
      aria-label="Inspector de propiedades"
      data-testid="diagrammer-inspector"
      className="flex flex-col h-full bg-white border-l border-slate-200 min-w-0 overflow-hidden"
    >
      {/* Inspector Header */}
      <div className="px-3.5 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap">
            Inspector
          </span>
          <span className="font-mono text-[11px] font-bold text-[#1E4E8C] tabular-nums whitespace-nowrap shrink-0">
            #{selectedField.order} · {selectedField.recordSection}
          </span>
        </div>
        <div className="mt-1 font-mono text-xs font-bold text-[#0F1F38] truncate">
          {selectedField.technicalName}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
          <span>{selectedField.protectionClass}</span>
          <span aria-hidden="true">·</span>
          <span
            className={
              selectedField.confirmationState === 'Confirmado'
                ? 'font-semibold text-emerald-700'
                : 'font-semibold text-amber-700'
            }
          >
            {selectedField.confirmationState || 'Pendiente de confirmación'}
          </span>
        </div>
      </div>

      {/* Normative Protection Rationale Callout */}
      {isFieldProtected && enforceNormativeProtection && isRegulatory && (
        <div
          data-testid="inspector-protection-banner"
          className="mx-3.5 mt-3 p-2.5 rounded border border-blue-200 bg-blue-50/60 text-[11px] text-[#0F1F38] space-y-1"
        >
          <div className="flex items-center gap-1.5 font-bold text-[#1E4E8C]">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Protección normativa activa</span>
          </div>
          <p className="text-slate-700 leading-snug">
            {selectedField.normativeProtectionReason ||
              'Los atributos normativos protegidos (tipo, longitud, orden, posición, obligatoriedad) están bloqueados para resguardar el contrato regulatorio. Puede editar descripción, etiqueta o valor predeterminado si están autorizados.'}
          </p>
        </div>
      )}

      {/* Scrollable Properties Form */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3.5 text-xs">
        {/* Technical Name */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="insp-technicalName"
              className="text-[11px] font-semibold text-slate-700"
            >
              Nombre técnico
            </label>
            {renderLockHint('technicalName')}
          </div>
          <input
            id="insp-technicalName"
            data-testid="inspector-input-technicalName"
            type="text"
            value={selectedField.technicalName}
            disabled={!getPerm('technicalName').editable}
            onChange={(e) =>
              onUpdateProperty(selectedField.id, 'technicalName', e.target.value)
            }
            className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-xs text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C]"
          />
        </div>

        {/* Label */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="insp-label" className="text-[11px] font-semibold text-slate-700">
              Etiqueta visible
            </label>
            {renderLockHint('label')}
          </div>
          <input
            id="insp-label"
            data-testid="inspector-input-label"
            type="text"
            value={selectedField.label}
            disabled={!getPerm('label').editable}
            onChange={(e) => onUpdateProperty(selectedField.id, 'label', e.target.value)}
            className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C]"
          />
        </div>

        {/* Description */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="insp-description"
              className="text-[11px] font-semibold text-slate-700"
            >
              Descripción funcional
            </label>
            {renderLockHint('description')}
          </div>
          <textarea
            id="insp-description"
            data-testid="inspector-input-description"
            rows={2}
            value={selectedField.description}
            disabled={!getPerm('description').editable}
            onChange={(e) =>
              onUpdateProperty(selectedField.id, 'description', e.target.value)
            }
            className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C] resize-y"
          />
        </div>

        {/* DataType & Length */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <label
                htmlFor="insp-dataType"
                className="text-[11px] font-semibold text-slate-700"
              >
                Tipo de dato
              </label>
              {renderLockHint('dataType')}
            </div>
            <select
              id="insp-dataType"
              data-testid="inspector-select-dataType"
              value={selectedField.dataType}
              disabled={!getPerm('dataType').editable}
              onChange={(e) =>
                onUpdateProperty(selectedField.id, 'dataType', e.target.value)
              }
              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C]"
            >
              <option value="Texto">Texto</option>
              <option value="Entero">Entero</option>
              <option value="Decimal">Decimal</option>
              <option value="Fecha">Fecha</option>
              <option value="Booleano">Booleano</option>
              <option value="Catálogo">Catálogo</option>
              <option value="Registro / Grupo">Registro / Grupo</option>
            </select>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <label
                htmlFor="insp-length"
                className="text-[11px] font-semibold text-slate-700"
              >
                Longitud
              </label>
              {renderLockHint('length')}
            </div>
            <input
              id="insp-length"
              data-testid="inspector-input-length"
              type="number"
              min={0}
              value={selectedField.length}
              disabled={!getPerm('length').editable}
              onChange={(e) =>
                onUpdateProperty(selectedField.id, 'length', Number(e.target.value))
              }
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-xs tabular-nums text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C]"
            />
          </div>
        </div>

        {/* Decimal Precision & Scale */}
        {selectedField.dataType === 'Decimal' && (
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <label
                  htmlFor="insp-precision"
                  className="text-[11px] font-semibold text-slate-700"
                >
                  Precisión
                </label>
                {renderLockHint('precision')}
              </div>
              <input
                id="insp-precision"
                data-testid="inspector-input-precision"
                type="number"
                min={1}
                value={selectedField.precision ?? ''}
                disabled={!getPerm('precision').editable}
                onChange={(e) =>
                  onUpdateProperty(selectedField.id, 'precision', e.target.value)
                }
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-xs tabular-nums text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C]"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <label
                  htmlFor="insp-scale"
                  className="text-[11px] font-semibold text-slate-700"
                >
                  Escala decimal
                </label>
                {renderLockHint('scale')}
              </div>
              <input
                id="insp-scale"
                data-testid="inspector-input-scale"
                type="number"
                min={0}
                value={selectedField.scale ?? ''}
                disabled={!getPerm('scale').editable}
                onChange={(e) =>
                  onUpdateProperty(selectedField.id, 'scale', e.target.value)
                }
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-xs tabular-nums text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C]"
              />
            </div>
          </div>
        )}

        {/* Fixed-width positional controls */}
        {isFixedWidth && (
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <label
                  htmlFor="insp-startPos"
                  className="text-[11px] font-semibold text-slate-700"
                >
                  Posición inicial
                </label>
                {renderLockHint('startPosition')}
              </div>
              <input
                id="insp-startPos"
                data-testid="inspector-input-startPosition"
                type="number"
                min={1}
                value={selectedField.startPosition ?? 1}
                disabled={!getPerm('startPosition').editable}
                onChange={(e) =>
                  onUpdateProperty(selectedField.id, 'startPosition', Number(e.target.value))
                }
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-xs tabular-nums text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C]"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <label
                  htmlFor="insp-endPos"
                  className="text-[11px] font-semibold text-slate-700"
                >
                  Posición final
                </label>
                {renderLockHint('endPosition')}
              </div>
              <input
                id="insp-endPos"
                data-testid="inspector-input-endPosition"
                type="number"
                min={selectedField.startPosition ?? 1}
                value={
                  selectedField.endPosition ??
                  (selectedField.startPosition ?? 1) + Math.max(1, selectedField.length) - 1
                }
                disabled={!getPerm('endPosition').editable}
                onChange={(e) =>
                  onUpdateProperty(selectedField.id, 'endPosition', Number(e.target.value))
                }
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-xs tabular-nums text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C]"
              />
            </div>
          </div>
        )}

        {/* Requiredness Checkbox */}
        <div className="flex items-center justify-between gap-2 py-1 border-y border-slate-100">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              data-testid="inspector-checkbox-required"
              checked={selectedField.required}
              disabled={!getPerm('required').editable}
              onChange={(e) =>
                onUpdateProperty(selectedField.id, 'required', e.target.checked)
              }
              className="rounded border-slate-300 text-[#1E4E8C] focus:ring-[#1E4E8C]"
            />
            <span>Campo obligatorio</span>
          </label>
          {renderLockHint('required')}
        </div>

        {/* Format Mask & Default Value */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <label
                htmlFor="insp-mask"
                className="text-[11px] font-semibold text-slate-700"
              >
                Máscara / Formato
              </label>
              {renderLockHint('formatMask')}
            </div>
            <input
              id="insp-mask"
              data-testid="inspector-input-formatMask"
              type="text"
              placeholder="Ej. YYYY-MM-DD"
              value={selectedField.formatMask}
              disabled={!getPerm('formatMask').editable}
              onChange={(e) =>
                onUpdateProperty(selectedField.id, 'formatMask', e.target.value)
              }
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-xs text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C]"
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor="insp-defaultValue"
              className="text-[11px] font-semibold text-slate-700 block"
            >
              Valor predeterminado
            </label>
            <input
              id="insp-defaultValue"
              data-testid="inspector-input-defaultValue"
              type="text"
              placeholder="Opcional"
              value={selectedField.defaultValue}
              disabled={!getPerm('defaultValue').editable}
              onChange={(e) =>
                onUpdateProperty(selectedField.id, 'defaultValue', e.target.value)
              }
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-xs text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C]"
            />
          </div>
        </div>

        {/* Allowed Values */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="insp-allowedValues"
              className="text-[11px] font-semibold text-slate-700"
            >
              Valores permitidos (separados por coma)
            </label>
            {renderLockHint('allowedValues')}
          </div>
          <input
            id="insp-allowedValues"
            data-testid="inspector-input-allowedValues"
            type="text"
            placeholder="Ej. COP, USD, EUR"
            value={(selectedField.allowedValues || []).join(', ')}
            disabled={!getPerm('allowedValues').editable}
            onChange={(e) =>
              onUpdateProperty(selectedField.id, 'allowedValues', e.target.value)
            }
            className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-xs text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#1E4E8C]"
          />
        </div>

        {/* XML Node Kind if XML */}
        {family === 'XML' && (
          <div className="space-y-1">
            <label
              htmlFor="insp-xmlNodeKind"
              className="text-[11px] font-semibold text-slate-700 block"
            >
              Tipo de nodo XML
            </label>
            <select
              id="insp-xmlNodeKind"
              value={selectedField.xmlNodeKind || 'Elemento'}
              disabled={!getPerm('xmlNodeKind').editable}
              onChange={(e) =>
                onUpdateProperty(selectedField.id, 'xmlNodeKind', e.target.value)
              }
              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs text-slate-900 bg-white disabled:bg-slate-100 focus:outline-none focus:border-[#1E4E8C]"
            >
              <option value="Elemento">Elemento (&lt;{selectedField.technicalName}&gt;)</option>
              <option value="Atributo">Atributo (@{selectedField.technicalName})</option>
            </select>
          </div>
        )}

        {/* Applicable Validation Rules */}
        <div className="pt-2 border-t border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Validaciones aplicables ({applicableRules.length})
            </span>
            {!readOnly && (
              <button
                type="button"
                onClick={() => setShowAddRuleForm((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E4E8C] hover:underline cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Agregar regla
              </button>
            )}
          </div>

          {showAddRuleForm && !readOnly && (
            <form
              onSubmit={handleCreateRule}
              className="p-2.5 rounded border border-slate-200 bg-slate-50 space-y-2"
            >
              <input
                type="text"
                placeholder="Nombre de la regla"
                value={newRuleName}
                onChange={(e) => setNewRuleName(e.target.value)}
                required
                className="w-full px-2 py-1 rounded border border-slate-300 bg-white text-xs"
              />
              <input
                type="text"
                placeholder="Condición (ej. VALOR > 0 o IN(COP,USD))"
                value={newRuleExpr}
                onChange={(e) => setNewRuleExpr(e.target.value)}
                required
                className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono text-xs"
              />
              <div className="flex items-center gap-2">
                <select
                  value={newRuleSeverity}
                  onChange={(e) =>
                    setNewRuleSeverity(e.target.value as 'Bloqueante' | 'Advertencia')
                  }
                  className="px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                >
                  <option value="Bloqueante">Bloqueante</option>
                  <option value="Advertencia">Advertencia</option>
                </select>
                <input
                  type="text"
                  placeholder="Mensaje diagnóstico"
                  value={newRuleMsg}
                  onChange={(e) => setNewRuleMsg(e.target.value)}
                  className="flex-1 px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                />
              </div>
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAddRuleForm(false)}
                  className="px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded bg-[#1E4E8C] text-white text-[11px] font-semibold cursor-pointer"
                >
                  Añadir
                </button>
              </div>
            </form>
          )}

          {applicableRules.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              Sin reglas específicas asociadas a este campo.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {applicableRules.map((rule) => {
                const locked =
                  readOnly || (enforceNormativeProtection && rule.isNormativeProtected);
                return (
                  <li
                    key={rule.id}
                    className="p-2 rounded border border-slate-200 bg-slate-50/50 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-[#0F1F38] truncate">
                          {rule.code} · {rule.name}
                        </div>
                        <div className="font-mono text-[10px] text-slate-600 break-all">
                          {rule.conditionExpression}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        aria-label={`Activar regla ${rule.code}`}
                        checked={rule.enabled}
                        disabled={locked && rule.enabled}
                        onChange={(e) => onToggleRule(rule.id, e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-[#1E4E8C]"
                      />
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-slate-500">
                      <span
                        className={
                          rule.severity === 'Bloqueante'
                            ? 'font-semibold text-rose-700'
                            : 'font-semibold text-amber-700'
                        }
                      >
                        {rule.severity}
                      </span>
                      {rule.isNormativeProtected && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5 text-[#1E4E8C] font-semibold">
                            <Lock className="w-2.5 h-2.5" />
                            Normativa protegida
                          </span>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Footer Contextual Actions */}
      {!readOnly && (
        <div className="px-3.5 py-2.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="inspector-confirm-field"
            disabled={selectedField.confirmationState === 'Confirmado'}
            onClick={() => onConfirmField(selectedField.id)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#1E4E8C] text-white text-[11px] font-semibold hover:bg-[#163D6E] disabled:bg-emerald-700/80 disabled:cursor-default cursor-pointer whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              {selectedField.confirmationState === 'Confirmado'
                ? 'Campo confirmado'
                : 'Confirmar campo'}
            </span>
          </button>

          <button
            type="button"
            data-testid="inspector-remove-field"
            disabled={!canDeleteField}
            title={
              canDeleteField
                ? 'Retirar campo de la copia de trabajo'
                : 'No puede eliminarse por protección normativa o por ser el último campo'
            }
            onClick={() => onRemoveField(selectedField.id)}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded border border-slate-300 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Retirar</span>
          </button>
        </div>
      )}
    </aside>
  );
};
