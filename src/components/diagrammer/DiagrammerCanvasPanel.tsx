import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  CheckCircle2,
  GripVertical,
  Lock,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { ConfiguredOutput, StructureField, TechnicalFamily } from '../../domain/types';
import type { NormalizedSectionGroup } from '../../domain/normativeNormalization';
import type {
  DiagrammerValidationIssue,
  PositionalSectionDiagnostics,
} from '../../domain/visualDiagrammerEngine';
import type { DragPayload } from './DiagrammerNavigatorPanel';

interface DiagrammerCanvasPanelProps {
  output: ConfiguredOutput;
  family: TechnicalFamily;
  isFixedWidth: boolean;
  sectionGroups: NormalizedSectionGroup[];
  allowedSections: StructureField['recordSection'][];
  activeSectionFilter: StructureField['recordSection'] | 'ALL';
  searchQuery: string;
  issueFilter: 'ALL' | 'BLOCKING' | 'WARNING' | 'PROTECTED' | 'PENDING';
  selectedFieldId: string | null;
  recentlyMovedFieldId: string | null;
  validationIssues: DiagrammerValidationIssue[];
  positionalDiagnostics: PositionalSectionDiagnostics[];
  activeDrag: DragPayload | null;
  readOnly: boolean;
  enforceNormativeProtection: boolean;
  onSelectField: (fieldId: string) => void;
  onStartDrag: (payload: DragPayload) => void;
  onEndDrag: () => void;
  onDropAtSlot: (
    payload: DragPayload,
    targetSection: StructureField['recordSection'],
    targetIndexInSection: number
  ) => void;
  onKeyboardMove: (
    fieldId: string,
    targetSection: StructureField['recordSection'],
    targetIndexInSection: number
  ) => void;
}

interface DropIndicator {
  section: StructureField['recordSection'];
  index: number;
}

export const DiagrammerCanvasPanel: React.FC<DiagrammerCanvasPanelProps> = ({
  family,
  isFixedWidth,
  sectionGroups,
  allowedSections,
  activeSectionFilter,
  searchQuery,
  issueFilter,
  selectedFieldId,
  recentlyMovedFieldId,
  validationIssues,
  positionalDiagnostics,
  activeDrag,
  readOnly,
  enforceNormativeProtection,
  onSelectField,
  onStartDrag,
  onEndDrag,
  onDropAtSlot,
  onKeyboardMove,
}) => {
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null);
  const [moveMenuFieldId, setMoveMenuFieldId] = useState<string | null>(null);

  const issuesByFieldId = useMemo(() => {
    const map = new Map<string, DiagrammerValidationIssue[]>();
    for (const issue of validationIssues) {
      if (issue.fieldId) {
        const list = map.get(issue.fieldId) || [];
        list.push(issue);
        map.set(issue.fieldId, list);
      }
    }
    return map;
  }, [validationIssues]);

  const issuesByFieldName = useMemo(() => {
    const map = new Map<string, DiagrammerValidationIssue[]>();
    for (const issue of validationIssues) {
      if (issue.fieldTechnicalName) {
        const key = issue.fieldTechnicalName.toLowerCase();
        const list = map.get(key) || [];
        list.push(issue);
        map.set(key, list);
      }
    }
    return map;
  }, [validationIssues]);

  const posDiagBySection = useMemo(() => {
    const map = new Map<StructureField['recordSection'], PositionalSectionDiagnostics>();
    for (const diag of positionalDiagnostics) {
      map.set(diag.section, diag);
    }
    return map;
  }, [positionalDiagnostics]);

  const getFieldIssues = (field: StructureField): DiagrammerValidationIssue[] => {
    const byId = issuesByFieldId.get(field.id) || [];
    const byName = issuesByFieldName.get(field.technicalName.toLowerCase()) || [];
    const merged = new Map<string, DiagrammerValidationIssue>();
    for (const i of [...byId, ...byName]) merged.set(i.id, i);
    return Array.from(merged.values());
  };

  const visibleSections = useMemo(() => {
    const baseSections =
      activeSectionFilter === 'ALL' ? allowedSections : [activeSectionFilter];
    // Also include any section present in sectionGroups even if unusual, so nothing is hidden
    const extraSections = sectionGroups
      .map((g) => g.section.recordSection)
      .filter((sec) => Boolean(sec) && !baseSections.includes(sec) && activeSectionFilter === 'ALL');
    return [...baseSections, ...extraSections].filter(Boolean);
  }, [allowedSections, activeSectionFilter, sectionGroups]);

  const matchesFilters = (field: StructureField): boolean => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const hit =
        field.technicalName.toLowerCase().includes(q) ||
        field.label.toLowerCase().includes(q) ||
        field.description.toLowerCase().includes(q) ||
        field.dataType.toLowerCase().includes(q);
      if (!hit) return false;
    }

    if (issueFilter === 'ALL') return true;
    const fIssues = getFieldIssues(field);
    if (issueFilter === 'BLOCKING') {
      return fIssues.some((i) => i.severity === 'Bloqueante');
    }
    if (issueFilter === 'WARNING') {
      return fIssues.some((i) => i.severity === 'Advertencia');
    }
    if (issueFilter === 'PROTECTED') {
      return field.protectionClass === 'Normativa protegida';
    }
    if (issueFilter === 'PENDING') {
      return (
        (field.pendingAttributes && field.pendingAttributes.length > 0) ||
        field.confirmationState !== 'Confirmado'
      );
    }
    return true;
  };

  const parseDropPayload = (e: React.DragEvent): DragPayload | null => {
    if (activeDrag) return activeDrag;
    try {
      const raw = e.dataTransfer.getData('application/x-totalreport-diagrammer');
      if (raw) return JSON.parse(raw) as DragPayload;
    } catch {
      // Fallback ignored
    }
    return null;
  };

  const handleDragOverSlot = (
    e: React.DragEvent,
    section: StructureField['recordSection'],
    index: number
  ) => {
    if (readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = activeDrag?.kind === 'library' ? 'copy' : 'move';
    if (!dropIndicator || dropIndicator.section !== section || dropIndicator.index !== index) {
      setDropIndicator({ section, index });
    }
  };

  const handleDropOnSlot = (
    e: React.DragEvent,
    section: StructureField['recordSection'],
    index: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDropIndicator(null);
    if (readOnly) return;
    const payload = parseDropPayload(e);
    if (!payload) return;
    onDropAtSlot(payload, section, index);
  };

  const handleBlockKeyDown = (
    e: React.KeyboardEvent,
    field: StructureField,
    sectionFields: StructureField[],
    idxInSection: number
  ) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectField(field.id);
      return;
    }
    if (readOnly) return;
    if (e.altKey && e.key === 'ArrowUp' && idxInSection > 0) {
      e.preventDefault();
      onKeyboardMove(field.id, field.recordSection, idxInSection - 1);
    } else if (
      e.altKey &&
      e.key === 'ArrowDown' &&
      idxInSection < sectionFields.length - 1
    ) {
      e.preventDefault();
      onKeyboardMove(field.id, field.recordSection, idxInSection + 1);
    }
  };

  return (
    <section
      aria-label="Lienzo visual de estructura"
      data-testid="diagrammer-canvas"
      className="flex-1 flex flex-col h-full min-w-0 bg-slate-50/70 overflow-y-auto"
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDropIndicator(null);
      }}
    >
      {/* Active Drag Preview Banner */}
      {activeDrag && (
        <div
          role="status"
          className="sticky top-0 z-20 px-4 py-2 bg-[#0F1F38] text-white text-xs flex items-center justify-between gap-3 border-b border-slate-700"
        >
          <span className="flex items-center gap-2 truncate">
            <GripVertical className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span className="font-semibold">
              {activeDrag.kind === 'library' ? 'Insertando desde biblioteca:' : 'Moviendo campo:'}
            </span>
            <span className="font-mono text-sky-200 truncate">{activeDrag.label}</span>
          </span>
          <span className="text-[11px] text-slate-300 shrink-0">
            Suelte sobre la línea azul de destino en una sección compatible
          </span>
        </div>
      )}

      <div className="p-4 space-y-5">
        {visibleSections.map((sectionName) => {
          const group = sectionGroups.find((g) => g.section.recordSection === sectionName);
          const allSectionFields = group?.fields || [];
          const visibleFields = allSectionFields.filter(matchesFilters);
          const posDiag = posDiagBySection.get(sectionName);
          const isSectionAllowed = allowedSections.includes(sectionName);

          return (
            <div
              key={sectionName}
              data-testid={`canvas-section-${sectionName}`}
              onDragOver={(e) =>
                handleDragOverSlot(e, sectionName, allSectionFields.length)
              }
              onDrop={(e) => handleDropOnSlot(e, sectionName, allSectionFields.length)}
              className={`bg-white border rounded-md transition-colors ${
                dropIndicator?.section === sectionName
                  ? 'border-[#1E4E8C] ring-1 ring-[#1E4E8C]/30'
                  : 'border-slate-200'
              }`}
            >
              {/* Section Header */}
              <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
                <div className="flex items-center gap-2 min-w-0">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0F1F38] truncate">
                    {group?.section.name || sectionName}
                  </h4>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {allSectionFields.length}{' '}
                    {allSectionFields.length === 1 ? 'campo' : 'campos'}
                  </span>
                  {!isSectionAllowed && (
                    <span className="text-[11px] font-semibold text-amber-700">
                      · Sección no estándar para {family}
                    </span>
                  )}
                </div>

                {isFixedWidth && posDiag && (
                  <div className="flex items-center gap-3 text-[11px] tabular-nums">
                    <span className="text-slate-600">
                      Ancho total:{' '}
                      <strong className="font-mono text-[#0F1F38]">
                        {posDiag.totalRecordLength}
                      </strong>{' '}
                      car.
                    </span>
                    {posDiag.overlaps.length > 0 && (
                      <span className="font-semibold text-rose-700 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {posDiag.overlaps.length} solapamiento(s)
                      </span>
                    )}
                    {posDiag.gaps.length > 0 && (
                      <span className="font-semibold text-amber-700 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {posDiag.gaps.length} hueco(s)
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Positional Ruler Strip for Fixed-Width TXT Sections */}
              {isFixedWidth && posDiag && posDiag.slots.length > 0 && (
                <div
                  data-testid={`positional-ruler-${sectionName}`}
                  className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/40 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <span>Regla posicional de caracteres</span>
                    <span className="font-mono tabular-nums">
                      1 .. {posDiag.totalRecordLength}
                    </span>
                  </div>
                  <div className="flex items-stretch gap-1 overflow-x-auto pb-1">
                    {posDiag.slots.map((slot) => {
                      const isSel = slot.fieldId === selectedFieldId;
                      return (
                        <button
                          key={slot.fieldId}
                          type="button"
                          onClick={() => onSelectField(slot.fieldId)}
                          style={{
                            minWidth: `${Math.max(76, Math.min(180, slot.length * 9))}px`,
                          }}
                          className={`px-2 py-1 rounded border text-left transition-colors cursor-pointer shrink-0 ${
                            slot.hasOverlap
                              ? 'bg-rose-50 border-rose-400 text-rose-900'
                              : isSel
                              ? 'bg-blue-50 border-[#1E4E8C] text-[#0F1F38]'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <div className="font-mono text-[10px] font-bold tabular-nums text-[#1E4E8C]">
                            [{slot.startPosition}..{slot.endPosition}]
                          </div>
                          <div className="font-mono text-[10px] truncate">
                            {slot.technicalName}
                          </div>
                        </button>
                      );
                    })}
                    {posDiag.gaps.map((gap) => (
                      <div
                        key={`gap-${gap.startPosition}-${gap.endPosition}`}
                        className="px-2 py-1 rounded border border-dashed border-amber-400 bg-amber-50/70 text-amber-900 shrink-0"
                      >
                        <div className="font-mono text-[10px] font-bold tabular-nums">
                          Hueco [{gap.startPosition}..{gap.endPosition}]
                        </div>
                        <div className="text-[10px]">{gap.length} car. libres</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Interactive Draggable Field Blocks */}
              <div className={allSectionFields.length === 0 ? 'p-2' : 'p-3 space-y-1.5'}>
                {allSectionFields.length === 0 ? (
                  <div
                    data-testid={`empty-dropzone-${sectionName}`}
                    onDragOver={(e) => handleDragOverSlot(e, sectionName, 0)}
                    onDrop={(e) => handleDropOnSlot(e, sectionName, 0)}
                    className={`rounded border border-dashed transition-all flex items-center justify-between gap-2 px-3 ${
                      dropIndicator?.section === sectionName && dropIndicator?.index === 0
                        ? 'py-4 border-[#1E4E8C] bg-blue-50/70 text-[#1E4E8C]'
                        : activeDrag
                        ? 'py-3.5 border-[#1E4E8C]/60 bg-blue-50/30 text-[#0F1F38]'
                        : 'py-2 border-slate-200 bg-slate-50/40 text-slate-500'
                    }`}
                  >
                    <span className="text-[11px] font-medium">
                      {readOnly
                        ? `Sin campos configurados en ${sectionName}.`
                        : activeDrag
                        ? `Soltar aquí para ubicar el campo en "${sectionName}"`
                        : `Sin campos en ${sectionName} · Arrastre un campo existente o desde la biblioteca para ubicarlo aquí.`}
                    </span>
                  </div>
                ) : visibleFields.length === 0 ? (
                  <div className="py-5 px-4 text-center text-xs text-slate-500">
                    Ningún campo de esta sección coincide con el filtro o búsqueda actual.
                  </div>
                ) : (
                  visibleFields.map((field) => {
                    const actualIdx = allSectionFields.findIndex((f) => f.id === field.id);
                    const isSelected = field.id === selectedFieldId;
                    const isRecentlyMoved = field.id === recentlyMovedFieldId;
                    const fieldIssues = getFieldIssues(field);
                    const hasBlocking = fieldIssues.some((i) => i.severity === 'Bloqueante');
                    const hasWarning =
                      !hasBlocking && fieldIssues.some((i) => i.severity === 'Advertencia');
                    const isProtected = field.protectionClass === 'Normativa protegida';
                    const isDropBefore =
                      dropIndicator?.section === sectionName &&
                      dropIndicator?.index === actualIdx;
                    const isDraggingThis =
                      activeDrag?.kind === 'field' && activeDrag.fieldId === field.id;

                    return (
                      <React.Fragment key={field.id}>
                        {/* Drop target indicator line BEFORE block */}
                        <div
                          onDragOver={(e) => handleDragOverSlot(e, sectionName, actualIdx)}
                          onDrop={(e) => handleDropOnSlot(e, sectionName, actualIdx)}
                          className={`transition-all ${
                            isDropBefore
                              ? 'h-3 flex items-center'
                              : activeDrag
                              ? 'h-1.5 flex items-center'
                              : 'h-0.5'
                          }`}
                        >
                          {isDropBefore && (
                            <div className="w-full h-0.5 bg-[#1E4E8C] relative">
                              <span className="w-2 h-2 rounded-full bg-[#1E4E8C] absolute -left-0.5 -top-[3px]" />
                              <span className="w-2 h-2 rounded-full bg-[#1E4E8C] absolute -right-0.5 -top-[3px]" />
                            </div>
                          )}
                        </div>

                        {/* Interactive Field Block */}
                        <div
                          role="button"
                          tabIndex={0}
                          draggable={!readOnly}
                          data-testid={`field-block-${field.technicalName}`}
                          data-field-id={field.id}
                          data-field-order={field.order}
                          data-field-section={field.recordSection}
                          aria-selected={isSelected}
                          onClick={() => onSelectField(field.id)}
                          onKeyDown={(e) =>
                            handleBlockKeyDown(e, field, allSectionFields, actualIdx)
                          }
                          onDragStart={(e) => {
                            if (readOnly) {
                              e.preventDefault();
                              return;
                            }
                            const payload: DragPayload = {
                              kind: 'field',
                              fieldId: field.id,
                              sourceSection: field.recordSection,
                              label: `#${field.order} ${field.technicalName} (${field.recordSection})`,
                            };
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData(
                              'application/x-totalreport-diagrammer',
                              JSON.stringify(payload)
                            );
                            e.dataTransfer.setData('text/plain', field.technicalName);
                            onStartDrag(payload);
                          }}
                          onDragOver={(e) => {
                            if (readOnly) return;
                            const rect = e.currentTarget.getBoundingClientRect();
                            const midY = rect.top + rect.height / 2;
                            const targetIdx = e.clientY < midY ? actualIdx : actualIdx + 1;
                            handleDragOverSlot(e, sectionName, targetIdx);
                          }}
                          onDrop={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const midY = rect.top + rect.height / 2;
                            const targetIdx = e.clientY < midY ? actualIdx : actualIdx + 1;
                            handleDropOnSlot(e, sectionName, targetIdx);
                          }}
                          onDragEnd={() => {
                            setDropIndicator(null);
                            onEndDrag();
                          }}
                          className={`group relative rounded border px-3 py-2.5 transition-all select-none focus:outline-none focus:ring-2 focus:ring-[#1E4E8C] ${
                            isDraggingThis
                              ? 'opacity-45 border-dashed border-[#1E4E8C] bg-blue-50/40'
                              : isSelected
                              ? 'border-[#1E4E8C] bg-blue-50/50 ring-1 ring-[#1E4E8C]/30'
                              : isRecentlyMoved
                              ? 'border-emerald-500 bg-emerald-50/40'
                              : hasBlocking
                              ? 'border-rose-300 bg-rose-50/30 hover:border-rose-400'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                          } ${readOnly ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            {/* Left: Drag handle + Order + Core Identity */}
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 pt-0.5 shrink-0">
                                <GripVertical
                                  className={`w-4 h-4 ${
                                    readOnly
                                      ? 'text-slate-300'
                                      : 'text-slate-400 group-hover:text-[#1E4E8C]'
                                  }`}
                                />
                                <span className="font-mono text-xs font-bold tabular-nums text-[#0F1F38] w-6 text-right">
                                  #{field.order}
                                </span>
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span className="font-mono text-xs font-bold text-[#0F1F38]">
                                    {field.technicalName}
                                  </span>
                                  {field.required ? (
                                    <span className="text-[10px] font-bold uppercase tracking-wide text-rose-700">
                                      Obligatorio
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-medium text-slate-500">
                                      Opcional
                                    </span>
                                  )}
                                  {isProtected && (
                                    <span
                                      title={
                                        field.normativeProtectionReason ||
                                        'Campo con protección normativa'
                                      }
                                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#1E4E8C]"
                                    >
                                      <Lock className="w-3 h-3" />
                                      <span>
                                        {enforceNormativeProtection
                                          ? 'Protegido por norma'
                                          : 'Normativo'}
                                      </span>
                                    </span>
                                  )}
                                  {isRecentlyMoved && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700">
                                      <Sparkles className="w-3 h-3" />
                                      <span>Actualizado</span>
                                    </span>
                                  )}
                                </div>

                                <p className="mt-0.5 text-[11px] text-slate-600 line-clamp-1">
                                  {field.description || field.label}
                                </p>

                                {/* Technical inline metadata (zero static pills) */}
                                <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-600 tabular-nums">
                                  <span>
                                    Tipo:{' '}
                                    <strong className="font-semibold text-slate-800">
                                      {field.dataType}
                                    </strong>
                                  </span>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span>
                                    Lon:{' '}
                                    <strong className="font-mono font-semibold text-slate-800">
                                      {field.length}
                                      {field.dataType === 'Decimal' &&
                                      field.precision !== undefined
                                        ? ` (${field.precision},${field.scale ?? 0})`
                                        : ''}
                                    </strong>
                                  </span>
                                  {typeof field.startPosition === 'number' && (
                                    <>
                                      <span aria-hidden="true" className="text-slate-300">
                                        ·
                                      </span>
                                      <span className="font-mono font-semibold text-[#1E4E8C]">
                                        Pos [{field.startPosition}..
                                        {field.endPosition ??
                                          field.startPosition + Math.max(1, field.length) - 1}
                                        ]
                                      </span>
                                    </>
                                  )}
                                  {field.formatMask && (
                                    <>
                                      <span aria-hidden="true" className="text-slate-300">
                                        ·
                                      </span>
                                      <span className="font-mono text-slate-700">
                                        {field.formatMask}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Right: Validation status + Accessible Keyboard Controls */}
                            <div className="flex flex-col items-end gap-1.5 shrink-0">
                              <div className="flex items-center gap-1.5 text-[11px]">
                                {hasBlocking ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                                    <AlertCircle className="w-3.5 h-3.5" />
                                    <span>Error</span>
                                  </span>
                                ) : hasWarning ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    <span>Revisar</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Válido</span>
                                  </span>
                                )}
                              </div>

                              {/* Accessible keyboard / quick section move controls (visible on hover/focus/selection) */}
                              {!readOnly && (
                                <div
                                  className={`flex items-center gap-1 transition-opacity ${
                                    isSelected || moveMenuFieldId === field.id
                                      ? 'opacity-100'
                                      : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                                  }`}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    disabled={actualIdx === 0}
                                    title="Subir posición (Alt + ↑)"
                                    aria-label={`Subir ${field.technicalName}`}
                                    onClick={() =>
                                      onKeyboardMove(
                                        field.id,
                                        field.recordSection,
                                        actualIdx - 1
                                      )
                                    }
                                    className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:text-[#1E4E8C] hover:border-[#1E4E8C] disabled:opacity-35 cursor-pointer"
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={actualIdx >= allSectionFields.length - 1}
                                    title="Bajar posición (Alt + ↓)"
                                    aria-label={`Bajar ${field.technicalName}`}
                                    onClick={() =>
                                      onKeyboardMove(
                                        field.id,
                                        field.recordSection,
                                        actualIdx + 1
                                      )
                                    }
                                    className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:text-[#1E4E8C] hover:border-[#1E4E8C] disabled:opacity-35 cursor-pointer"
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                  {allowedSections.length > 1 && (
                                    <div className="relative">
                                      <button
                                        type="button"
                                        title="Mover a otra sección compatible"
                                        aria-label={`Cambiar sección de ${field.technicalName}`}
                                        onClick={() =>
                                          setMoveMenuFieldId(
                                            moveMenuFieldId === field.id ? null : field.id
                                          )
                                        }
                                        className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:text-[#1E4E8C] hover:border-[#1E4E8C] cursor-pointer"
                                      >
                                        <ArrowRightLeft className="w-3 h-3" />
                                      </button>
                                      {moveMenuFieldId === field.id && (
                                        <div className="absolute right-0 mt-1 w-44 rounded border border-slate-200 bg-white shadow-md z-30 py-1">
                                          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                            Mover a sección
                                          </div>
                                          {allowedSections
                                            .filter((sec) => sec !== field.recordSection)
                                            .map((targetSec) => (
                                              <button
                                                key={targetSec}
                                                type="button"
                                                onClick={() => {
                                                  setMoveMenuFieldId(null);
                                                  const targetCount =
                                                    sectionGroups.find(
                                                      (g) => g.section.recordSection === targetSec
                                                    )?.fields.length || 0;
                                                  onKeyboardMove(
                                                    field.id,
                                                    targetSec,
                                                    targetCount
                                                  );
                                                }}
                                                className="w-full text-left px-2.5 py-1.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-[#1E4E8C] cursor-pointer"
                                              >
                                                {targetSec}
                                              </button>
                                            ))}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Inline first blocking issue notice */}
                          {hasBlocking && fieldIssues[0] && (
                            <div className="mt-2 pt-1.5 border-t border-rose-200 flex items-center gap-1.5 text-[11px] text-rose-800">
                              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{fieldIssues[0].message}</span>
                            </div>
                          )}
                        </div>
                      </React.Fragment>
                    );
                  })
                )}

                {/* End-of-section Drop Slot */}
                {allSectionFields.length > 0 && !readOnly && (
                  <div
                    data-testid={`section-end-dropzone-${sectionName}`}
                    onDragOver={(e) =>
                      handleDragOverSlot(e, sectionName, allSectionFields.length)
                    }
                    onDrop={(e) =>
                      handleDropOnSlot(e, sectionName, allSectionFields.length)
                    }
                    className={`rounded transition-all flex items-center justify-center ${
                      dropIndicator?.section === sectionName &&
                      dropIndicator?.index === allSectionFields.length
                        ? 'h-8 border-2 border-dashed border-[#1E4E8C] bg-blue-50/70 text-[11px] font-semibold text-[#1E4E8C]'
                        : activeDrag
                        ? 'h-6 border border-dashed border-slate-300 bg-slate-50/50 text-[10px] text-slate-500'
                        : 'h-1'
                    }`}
                  >
                    {activeDrag &&
                      (dropIndicator?.section === sectionName &&
                      dropIndicator?.index === allSectionFields.length
                        ? `Soltar al final de ${sectionName}`
                        : `Zona de inserción al final de ${sectionName}`)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
