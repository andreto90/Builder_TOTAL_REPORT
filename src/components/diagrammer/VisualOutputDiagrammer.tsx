import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  GitBranch,
  Lock,
  Redo2,
  RotateCcw,
  Search,
  ShieldAlert,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  ConfiguredOutput,
  DataContract,
  NormativeSourceDoc,
  StructureField,
  TechnicalFamily,
} from '../../domain/types';
import { groupFieldsBySection } from '../../domain/normativeNormalization';
import {
  addContextualValidationRule,
  buildDiagrammerSessionOutput,
  buildFieldNormativeComparison,
  buildLibraryFieldsFromContract,
  commitDiagrammerAction,
  confirmFieldInDiagrammer,
  createDiagrammerHistory,
  type DiagrammerHistoryState,
  type DiagrammerLibraryField,
  type EditableFieldProperty,
  getAllowedSectionsForFamily,
  insertFieldFromLibrary,
  isFixedWidthStructure,
  moveFieldByDragDrop,
  recalculatePositionalLayoutForDraft,
  redoDiagrammerHistory,
  removeFieldFromDiagrammer,
  resetDiagrammerToBaseline,
  toggleFieldValidationRule,
  undoDiagrammerHistory,
  updateFieldPropertyContextual,
  type VisualDiagrammerSessionOutput,
} from '../../domain/visualDiagrammerEngine';
import {
  computeDiagrammerSyncSignature,
  evaluateStructureForConfirmation,
  type DiagrammerConfirmResult,
  type StructureConfirmationAudit,
} from '../../domain/diagrammerIntegration';
import {
  DiagrammerNavigatorPanel,
  type DragPayload,
} from './DiagrammerNavigatorPanel';
import { DiagrammerCanvasPanel } from './DiagrammerCanvasPanel';
import { DiagrammerInspectorPanel } from './DiagrammerInspectorPanel';
import {
  DiagrammerPreviewEvidenceDock,
  type DockTabId,
} from './DiagrammerPreviewEvidenceDock';

export interface VisualOutputDiagrammerProps {
  sourceOutput: ConfiguredOutput;
  family: TechnicalFamily;
  normativeSourceDocs: NormativeSourceDoc[];
  activeContract?: DataContract;
  baseOutput?: ConfiguredOutput;
  readOnlyPublished: boolean;
  enforceNormativeProtection: boolean;
  initialSelectedFieldId?: string;
  onApplyToBuilderDraft: (
    sessionOutput: VisualDiagrammerSessionOutput,
    audit: StructureConfirmationAudit
  ) => DiagrammerConfirmResult;
  onUnconfirmedStateChange?: (hasUnconfirmed: boolean, pendingCount: number) => void;
  onRequestNewRevision?: () => void;
}

export const VisualOutputDiagrammer: React.FC<VisualOutputDiagrammerProps> = ({
  sourceOutput,
  family,
  normativeSourceDocs,
  activeContract,
  baseOutput,
  readOnlyPublished,
  enforceNormativeProtection,
  initialSelectedFieldId,
  onApplyToBuilderDraft,
  onUnconfirmedStateChange,
  onRequestNewRevision,
}) => {
  const [history, setHistory] = useState<DiagrammerHistoryState>(() =>
    createDiagrammerHistory(sourceOutput)
  );
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(
    initialSelectedFieldId || sourceOutput.fields[0]?.id || null
  );
  const [activeSectionFilter, setActiveSectionFilter] = useState<
    StructureField['recordSection'] | 'ALL'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [issueFilter, setIssueFilter] = useState<
    'ALL' | 'BLOCKING' | 'WARNING' | 'PROTECTED' | 'PENDING'
  >('ALL');
  const [activeDockTab, setActiveDockTab] = useState<DockTabId>('preview');
  const [activeDrag, setActiveDrag] = useState<DragPayload | null>(null);
  const [recentlyMovedFieldId, setRecentlyMovedFieldId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'info' | 'success' | 'blocked';
    message: string;
  } | null>(null);
  const [showConfirmDialog, setShowConfirmDialog] = useState<boolean>(false);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);

  // Resizable panel dimensions (px)
  const [navWidth, setNavWidth] = useState<number>(252);
  const [inspectorWidth, setInspectorWidth] = useState<number>(308);
  const [dockHeight, setDockHeight] = useState<number>(270);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Complete deterministic sync signature covering structure, metadata, mappings, validations & sections
  // so edits made in Classic Tabular Editor, Step 3, Step 4, or TOTALiA® annex import sync immediately.
  const sourceSyncSig = useMemo(
    () => computeDiagrammerSyncSignature(sourceOutput),
    [sourceOutput]
  );
  const prevSyncSigRef = useRef<string>(sourceSyncSig);
  const lastSelfAppliedSigRef = useRef<string | null>(null);

  useEffect(() => {
    if (prevSyncSigRef.current !== sourceSyncSig) {
      const prevIdentity = prevSyncSigRef.current.split('::').slice(0, 3).join('::');
      const nextIdentity = `${sourceOutput.id}::${sourceOutput.version}::${sourceOutput.status}`;
      prevSyncSigRef.current = sourceSyncSig;

      // Ignore echo right after this diagrammer itself confirmed and persisted its working copy
      if (
        prevIdentity === nextIdentity &&
        lastSelfAppliedSigRef.current === sourceSyncSig
      ) {
        lastSelfAppliedSigRef.current = null;
        return;
      }
      lastSelfAppliedSigRef.current = null;
      setHistory(createDiagrammerHistory(sourceOutput));
      setSelectedFieldId((prevId) =>
        prevId && sourceOutput.fields.some((f) => f.id === prevId)
          ? prevId
          : sourceOutput.fields[0]?.id || null
      );
      setPersistenceError(null);
      setShowConfirmDialog(false);
      if (prevIdentity !== nextIdentity) {
        setActiveSectionFilter('ALL');
        setSearchQuery('');
        setIssueFilter('ALL');
        setFeedback(null);
      } else {
        setFeedback({
          kind: 'success',
          message:
            sourceOutput.sourceDocIds && sourceOutput.sourceDocIds.length > 0
              ? `Estructura sincronizada con el borrador actual (${sourceOutput.fields.length} campo(s)).`
              : `Cambios del editor sincronizados en el diagramador visual (${sourceOutput.fields.length} campo(s)).`,
        });
      }
    }
  }, [sourceSyncSig, sourceOutput]);

  const workingDraft = history.present;
  const fixedWidth = useMemo(
    () => isFixedWidthStructure(workingDraft, family),
    [workingDraft, family]
  );
  const allowedSections = useMemo(() => getAllowedSectionsForFamily(family), [family]);
  const sectionGroups = useMemo(() => groupFieldsBySection(workingDraft), [workingDraft]);
  const libraryFields = useMemo(
    () => buildLibraryFieldsFromContract(activeContract, family),
    [activeContract, family]
  );

  const sessionOutput = useMemo(
    () =>
      buildDiagrammerSessionOutput({
        baseline: history.baseline,
        workingDraft,
        family,
        readOnlyPublished,
      }),
    [history.baseline, workingDraft, family, readOnlyPublished]
  );

  const confirmationAudit = useMemo(
    () =>
      evaluateStructureForConfirmation({
        sessionOutput,
        family,
        baseOutput,
        enforceNormativeProtection,
      }),
    [sessionOutput, family, baseOutput, enforceNormativeProtection]
  );

  useEffect(() => {
    onUnconfirmedStateChange?.(
      sessionOutput.hasUnconfirmedChanges,
      sessionOutput.pendingChanges.length
    );
  }, [
    sessionOutput.hasUnconfirmedChanges,
    sessionOutput.pendingChanges.length,
    onUnconfirmedStateChange,
  ]);

  const comparisonRows = useMemo(
    () =>
      buildFieldNormativeComparison(
        history.baseline,
        workingDraft,
        normativeSourceDocs
      ),
    [history.baseline, workingDraft, normativeSourceDocs]
  );

  const selectedField = useMemo(
    () =>
      workingDraft.fields.find((f) => f.id === selectedFieldId) ||
      workingDraft.fields[0] ||
      null,
    [workingDraft.fields, selectedFieldId]
  );

  const flashMovedField = useCallback((fieldId?: string) => {
    if (!fieldId) return;
    setRecentlyMovedFieldId(fieldId);
    window.setTimeout(() => {
      setRecentlyMovedFieldId((curr) => (curr === fieldId ? null : curr));
    }, 1800);
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      setFeedback({ kind: 'info', message: 'Último cambio deshecho en la copia de trabajo.' });
      return undoDiagrammerHistory(prev);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      setFeedback({ kind: 'info', message: 'Cambio rehecho en la copia de trabajo.' });
      return redoDiagrammerHistory(prev);
    });
  }, []);

  // Keyboard shortcuts for Undo / Redo inside the diagrammer
  const handleContainerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (readOnlyPublished) return;
    const isMod = e.metaKey || e.ctrlKey;
    if (!isMod) return;
    const targetTag = (e.target as HTMLElement)?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') {
      return;
    }
    if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      handleUndo();
    } else if (
      (e.key.toLowerCase() === 'z' && e.shiftKey) ||
      e.key.toLowerCase() === 'y'
    ) {
      e.preventDefault();
      handleRedo();
    }
  };

  // Drag & Drop and Keyboard Move handlers
  const handleDropAtSlot = useCallback(
    (
      payload: DragPayload,
      targetSection: StructureField['recordSection'],
      targetIndexInSection: number
    ) => {
      setActiveDrag(null);
      if (readOnlyPublished) {
        setFeedback({
          kind: 'blocked',
          message:
            'Salida publicada inmutable: no se permiten cambios directos. Cree una nueva revisión para editar.',
        });
        return;
      }

      if (payload.kind === 'library' && payload.libraryItem) {
        const res = insertFieldFromLibrary({
          draft: workingDraft,
          libraryItem: payload.libraryItem,
          targetSection,
          targetIndexInSection,
          family,
        });
        if (!res.allowed) {
          setFeedback({
            kind: 'blocked',
            message: res.reason || 'Inserción no permitida en esta sección.',
          });
          return;
        }
        setHistory((prev) =>
          commitDiagrammerAction(
            prev,
            res.draft,
            res.reason || 'Campo insertado desde biblioteca'
          )
        );
        if (res.affectedFieldId) {
          setSelectedFieldId(res.affectedFieldId);
          flashMovedField(res.affectedFieldId);
        }
        setFeedback({
          kind: 'success',
          message: res.reason || 'Campo insertado correctamente.',
        });
        return;
      }

      if (payload.kind === 'field' && payload.fieldId) {
        const res = moveFieldByDragDrop({
          draft: workingDraft,
          fieldId: payload.fieldId,
          targetSection,
          targetIndexInSection,
          family,
          enforceNormativeProtection,
        });
        if (!res.allowed) {
          setFeedback({
            kind: 'blocked',
            message: res.reason || 'Movimiento bloqueado por regla técnica o normativa.',
          });
          return;
        }
        if (res.draft !== workingDraft) {
          setHistory((prev) =>
            commitDiagrammerAction(prev, res.draft, res.reason || 'Campo reubicado')
          );
          setSelectedFieldId(payload.fieldId);
          flashMovedField(payload.fieldId);
        }
        setFeedback({
          kind: 'success',
          message: res.reason || 'Campo reubicado correctamente.',
        });
      }
    },
    [
      readOnlyPublished,
      workingDraft,
      family,
      enforceNormativeProtection,
      flashMovedField,
    ]
  );

  const handleKeyboardMove = useCallback(
    (
      fieldId: string,
      targetSection: StructureField['recordSection'],
      targetIndexInSection: number
    ) => {
      handleDropAtSlot(
        { kind: 'field', fieldId, label: fieldId },
        targetSection,
        targetIndexInSection
      );
    },
    [handleDropAtSlot]
  );

  const handleInsertLibraryField = useCallback(
    (item: DiagrammerLibraryField, targetSection: StructureField['recordSection']) => {
      handleDropAtSlot(
        { kind: 'library', libraryItem: item, label: item.technicalName },
        targetSection,
        workingDraft.fields.filter((f) => f.recordSection === targetSection).length
      );
    },
    [handleDropAtSlot, workingDraft.fields]
  );

  const handleUpdateProperty = useCallback(
    (fieldId: string, property: EditableFieldProperty, value: unknown) => {
      if (readOnlyPublished) return;
      const res = updateFieldPropertyContextual({
        draft: workingDraft,
        fieldId,
        property,
        value,
        family,
        enforceNormativeProtection,
      });
      if (!res.allowed) {
        setFeedback({
          kind: 'blocked',
          message: res.reason || 'Edición bloqueada por protección normativa.',
        });
        return;
      }
      setHistory((prev) =>
        commitDiagrammerAction(prev, res.draft, res.reason || `Editado ${property}`)
      );
      setFeedback({ kind: 'info', message: res.reason || 'Propiedad actualizada.' });
    },
    [readOnlyPublished, workingDraft, family, enforceNormativeProtection]
  );

  const handleConfirmField = useCallback(
    (fieldId: string) => {
      if (readOnlyPublished) return;
      const res = confirmFieldInDiagrammer(workingDraft, fieldId);
      if (!res.allowed) {
        setFeedback({
          kind: 'blocked',
          message: res.reason || 'No se pudo confirmar el campo.',
        });
        return;
      }
      setHistory((prev) =>
        commitDiagrammerAction(prev, res.draft, 'Campo confirmado en copia de trabajo')
      );
      setFeedback({ kind: 'success', message: res.reason || 'Campo confirmado.' });
    },
    [readOnlyPublished, workingDraft]
  );

  const handleRemoveField = useCallback(
    (fieldId: string) => {
      if (readOnlyPublished) return;
      const res = removeFieldFromDiagrammer({
        draft: workingDraft,
        fieldId,
        family,
        enforceNormativeProtection,
      });
      if (!res.allowed) {
        setFeedback({
          kind: 'blocked',
          message: res.reason || 'No se puede retirar este campo.',
        });
        return;
      }
      setHistory((prev) =>
        commitDiagrammerAction(prev, res.draft, res.reason || 'Campo retirado')
      );
      setSelectedFieldId(res.draft.fields[0]?.id || null);
      setFeedback({ kind: 'info', message: res.reason || 'Campo retirado.' });
    },
    [readOnlyPublished, workingDraft, family, enforceNormativeProtection]
  );

  const handleToggleRule = useCallback(
    (ruleId: string, enabled: boolean) => {
      if (readOnlyPublished) return;
      const res = toggleFieldValidationRule({
        draft: workingDraft,
        ruleId,
        enabled,
        enforceNormativeProtection,
      });
      if (!res.allowed) {
        setFeedback({
          kind: 'blocked',
          message: res.reason || 'Regla normativa protegida.',
        });
        return;
      }
      setHistory((prev) =>
        commitDiagrammerAction(prev, res.draft, res.reason || 'Regla actualizada')
      );
      setFeedback({ kind: 'info', message: res.reason || 'Regla actualizada.' });
    },
    [readOnlyPublished, workingDraft, enforceNormativeProtection]
  );

  const handleAddRule = useCallback(
    (params: {
      fieldTechnicalName: string;
      name: string;
      conditionExpression: string;
      severity: 'Bloqueante' | 'Advertencia';
      diagnosticMessage: string;
    }) => {
      if (readOnlyPublished) return;
      const res = addContextualValidationRule({
        draft: workingDraft,
        ...params,
      });
      if (!res.allowed) {
        setFeedback({ kind: 'blocked', message: res.reason || 'Error al crear regla.' });
        return;
      }
      setHistory((prev) =>
        commitDiagrammerAction(prev, res.draft, res.reason || 'Regla agregada')
      );
      setFeedback({ kind: 'success', message: res.reason || 'Regla agregada.' });
    },
    [readOnlyPublished, workingDraft]
  );

  const handleRecalculatePositions = () => {
    if (readOnlyPublished) return;
    const recalc = recalculatePositionalLayoutForDraft(workingDraft, family);
    setHistory((prev) =>
      commitDiagrammerAction(
        prev,
        recalc,
        'Posiciones de ancho fijo recalculadas sin solapamientos ni huecos'
      )
    );
    setFeedback({
      kind: 'success',
      message: 'Posiciones recalculadas consecutivamente por sección sin solapamientos ni huecos.',
    });
  };

  const handleDiscardChanges = () => {
    setHistory((prev) => resetDiagrammerToBaseline(prev));
    setPersistenceError(null);
    setShowConfirmDialog(false);
    setFeedback({
      kind: 'info',
      message: 'Cambios temporales descartados; copia de trabajo restaurada al estado base.',
    });
  };

  const handleOpenConfirmDialog = () => {
    if (readOnlyPublished) return;
    setPersistenceError(null);
    setShowConfirmDialog(true);
  };

  const handleCommitConfirmedStructure = () => {
    if (readOnlyPublished) return;
    if (!confirmationAudit.canConfirm) {
      setFeedback({
        kind: 'blocked',
        message: confirmationAudit.summaryText,
      });
      return;
    }

    const result = onApplyToBuilderDraft(sessionOutput, confirmationAudit);
    if (!result.ok || !result.persistedDraft) {
      // CRITICAL: Preserve history and workingDraft completely on persistence failure
      const errMsg =
        result.error ||
        'No se pudo guardar la estructura confirmada. Los cambios pendientes se conservan en la copia de trabajo.';
      setPersistenceError(errMsg);
      setShowConfirmDialog(false);
      setFeedback({
        kind: 'blocked',
        message: errMsg,
      });
      return;
    }

    lastSelfAppliedSigRef.current = computeDiagrammerSyncSignature(result.persistedDraft);
    setHistory(createDiagrammerHistory(result.persistedDraft));
    setPersistenceError(null);
    setShowConfirmDialog(false);
    setFeedback({
      kind: 'success',
      message: `Estructura confirmada y guardada en borrador "${result.persistedDraft.code}" (v${result.persistedDraft.version}, ${result.persistedDraft.fields.length} campo(s)).`,
    });
  };

  // Pointer-based Panel Resize Handlers
  const startResizeHorizontal = (
    side: 'nav' | 'inspector',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    const startX = e.clientX;
    const initial = side === 'nav' ? navWidth : inspectorWidth;

    const onMove = (ev: PointerEvent) => {
      const delta = ev.clientX - startX;
      if (side === 'nav') {
        setNavWidth(Math.max(200, Math.min(360, initial + delta)));
      } else {
        setInspectorWidth(Math.max(250, Math.min(440, initial - delta)));
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResizeVertical = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const initial = dockHeight;
    const onMove = (ev: PointerEvent) => {
      const delta = startY - ev.clientY;
      setDockHeight(Math.max(180, Math.min(460, initial + delta)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      onKeyDown={handleContainerKeyDown}
      data-testid="visual-output-diagrammer"
      className="flex flex-col border border-slate-200 rounded-md bg-white overflow-hidden focus:outline-none"
    >
      {/* Top Toolbar */}
      <div className="px-3.5 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Search & Incident Filters */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="relative w-52 sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar campo, tipo o descripción..."
              aria-label="Buscar campo en el lienzo"
              data-testid="diagrammer-search"
              className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1E4E8C]"
            />
          </div>

          <select
            aria-label="Filtrar campos por incidencia"
            data-testid="diagrammer-issue-filter"
            value={issueFilter}
            onChange={(e) =>
              setIssueFilter(
                e.target.value as
                  | 'ALL'
                  | 'BLOCKING'
                  | 'WARNING'
                  | 'PROTECTED'
                  | 'PENDING'
              )
            }
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-700 font-medium focus:outline-none focus:border-[#1E4E8C]"
          >
            <option value="ALL">Todos los campos ({workingDraft.fields.length})</option>
            <option value="BLOCKING">Con errores ({sessionOutput.blockingCount})</option>
            <option value="WARNING">Con advertencias ({sessionOutput.warningCount})</option>
            <option value="PROTECTED">Normativa protegida</option>
            <option value="PENDING">Pendientes de confirmación</option>
          </select>

          {fixedWidth && !readOnlyPublished && (
            <button
              type="button"
              data-testid="diagrammer-recalc-positions"
              onClick={handleRecalculatePositions}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-300 bg-white text-[#1E4E8C] hover:bg-blue-50 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Recalcular posiciones</span>
            </button>
          )}
        </div>

        {/* Right: Undo/Redo + Working Copy Explicit Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!readOnlyPublished && (
            <div className="flex items-center border border-slate-300 rounded overflow-hidden">
              <button
                type="button"
                data-testid="diagrammer-undo"
                disabled={history.past.length === 0}
                onClick={handleUndo}
                title="Deshacer (Ctrl+Z)"
                aria-label="Deshacer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Deshacer</span>
              </button>
              <div className="w-px h-5 bg-slate-200" />
              <button
                type="button"
                data-testid="diagrammer-redo"
                disabled={history.future.length === 0}
                onClick={handleRedo}
                title="Rehacer (Ctrl+Shift+Z)"
                aria-label="Rehacer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Redo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Rehacer</span>
              </button>
            </div>
          )}

          {readOnlyPublished ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <Lock className="w-3.5 h-3.5 text-[#1E4E8C]" />
                <span>Publicada · Solo lectura</span>
              </span>
              {onRequestNewRevision && (
                <button
                  type="button"
                  onClick={onRequestNewRevision}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0F1F38] text-white hover:bg-[#1E4E8C] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  <span>Crear nueva revisión</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {sessionOutput.hasUnconfirmedChanges && (
                <button
                  type="button"
                  data-testid="diagrammer-discard"
                  onClick={handleDiscardChanges}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Descartar</span>
                </button>
              )}
              <button
                type="button"
                data-testid="diagrammer-confirm-structure"
                onClick={handleOpenConfirmDialog}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0F1F38] text-white hover:bg-[#1E4E8C] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  Confirmar estructura
                  {sessionOutput.hasUnconfirmedChanges
                    ? ` (${sessionOutput.pendingChanges.length})`
                    : ''}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Persistence Error Recovery Banner (preserves working copy intact) */}
      {persistenceError && (
        <div
          role="alert"
          data-testid="diagrammer-persist-error"
          className="px-3.5 py-2.5 border-b border-rose-200 bg-rose-50 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-medium">
              <strong>Error de guardado:</strong> {persistenceError} Sus cambios permanecen
              seguros en la copia de trabajo del diagramador.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenConfirmDialog}
              className="px-2.5 py-1 rounded bg-rose-700 text-white hover:bg-rose-800 text-[11px] font-semibold cursor-pointer"
            >
              Reintentar confirmación
            </button>
            <button
              type="button"
              onClick={() => setPersistenceError(null)}
              aria-label="Cerrar alerta de error"
              className="p-1 rounded text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Unconfirmed Working Copy Warning Strip or Feedback Strip */}
      {(sessionOutput.hasUnconfirmedChanges || feedback || readOnlyPublished) && (
        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {feedback ? (
              <>
                {feedback.kind === 'blocked' ? (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                ) : feedback.kind === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[#1E4E8C] shrink-0" />
                )}
                <span
                  data-testid="diagrammer-feedback-message"
                  className={`truncate ${
                    feedback.kind === 'blocked'
                      ? 'font-semibold text-rose-800'
                      : 'text-slate-700'
                  }`}
                >
                  {feedback.message}
                </span>
              </>
            ) : readOnlyPublished ? (
              <span className="text-slate-600">
                Esta versión está <strong>{sourceOutput.status}</strong> y no puede
                sobrescribirse. Puede inspeccionar la estructura, la regla posicional, la
                comparación normativa y el registro de ejemplo.
              </span>
            ) : (
              <span className="text-amber-900 font-medium">
                Copia de trabajo con {sessionOutput.pendingChanges.length} cambio(s) sin
                confirmar. Ningún cambio se guarda automáticamente.
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 text-[11px] tabular-nums shrink-0">
            {sessionOutput.blockingCount > 0 ? (
              <button
                type="button"
                onClick={() => setActiveDockTab('validations')}
                className="font-semibold text-rose-700 hover:underline cursor-pointer"
              >
                {sessionOutput.blockingCount} error(es) bloqueante(s)
              </button>
            ) : (
              <span className="font-semibold text-emerald-700">
                Estructura sin errores bloqueantes
              </span>
            )}
            {sessionOutput.hasUnconfirmedChanges && (
              <>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() => setActiveDockTab('diffs')}
                  className="font-semibold text-[#1E4E8C] hover:underline cursor-pointer"
                >
                  Ver {sessionOutput.pendingChanges.length} cambio(s)
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Main 3-Column Workspace (Areas A, B, C) with Resizable Handles on Desktop */}
      <div
        className="flex flex-col lg:flex-row min-h-[430px] lg:h-[500px] overflow-hidden"
        style={
          {
            '--diag-nav-w': `${navWidth}px`,
            '--diag-insp-w': `${inspectorWidth}px`,
          } as React.CSSProperties
        }
      >
        {/* Area A: Navegador estructural */}
        <div className="w-full lg:w-[var(--diag-nav-w)] lg:shrink-0 h-56 lg:h-full overflow-hidden border-b lg:border-b-0 border-slate-200">
          <DiagrammerNavigatorPanel
            output={workingDraft}
            family={family}
            sectionGroups={sectionGroups}
            allowedSections={allowedSections}
            selectedFieldId={selectedField?.id || null}
            activeSectionFilter={activeSectionFilter}
            libraryFields={libraryFields}
            readOnly={readOnlyPublished}
            onSelectSection={setActiveSectionFilter}
            onSelectField={setSelectedFieldId}
            onStartDrag={setActiveDrag}
            onEndDrag={() => setActiveDrag(null)}
            onInsertLibraryField={handleInsertLibraryField}
          />
        </div>

        {/* Left Resize Handle (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar navegador estructural"
          onPointerDown={(e) => startResizeHorizontal('nav', e)}
          className="hidden lg:block w-1 bg-slate-100 hover:bg-[#1E4E8C]/40 cursor-col-resize shrink-0 transition-colors"
        />

        {/* Area B: Lienzo visual */}
        <div className="flex-1 min-w-0 h-[420px] lg:h-full overflow-hidden">
          <DiagrammerCanvasPanel
            output={workingDraft}
            family={family}
            isFixedWidth={fixedWidth}
            sectionGroups={sectionGroups}
            allowedSections={allowedSections}
            activeSectionFilter={activeSectionFilter}
            searchQuery={searchQuery}
            issueFilter={issueFilter}
            selectedFieldId={selectedField?.id || null}
            recentlyMovedFieldId={recentlyMovedFieldId}
            validationIssues={sessionOutput.validationIssues}
            positionalDiagnostics={sessionOutput.positionalDiagnostics}
            activeDrag={activeDrag}
            readOnly={readOnlyPublished}
            enforceNormativeProtection={enforceNormativeProtection}
            onSelectField={setSelectedFieldId}
            onStartDrag={setActiveDrag}
            onEndDrag={() => setActiveDrag(null)}
            onDropAtSlot={handleDropAtSlot}
            onKeyboardMove={handleKeyboardMove}
          />
        </div>

        {/* Right Resize Handle (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar inspector de propiedades"
          onPointerDown={(e) => startResizeHorizontal('inspector', e)}
          className="hidden lg:block w-1 bg-slate-100 hover:bg-[#1E4E8C]/40 cursor-col-resize shrink-0 transition-colors"
        />

        {/* Area C: Inspector de propiedades */}
        <div className="w-full lg:w-[var(--diag-insp-w)] lg:shrink-0 h-[360px] lg:h-full overflow-hidden border-t lg:border-t-0 border-slate-200">
          <DiagrammerInspectorPanel
            output={workingDraft}
            family={family}
            isFixedWidth={fixedWidth}
            selectedField={selectedField}
            readOnly={readOnlyPublished}
            enforceNormativeProtection={enforceNormativeProtection}
            onUpdateProperty={handleUpdateProperty}
            onConfirmField={handleConfirmField}
            onRemoveField={handleRemoveField}
            onToggleRule={handleToggleRule}
            onAddRule={handleAddRule}
          />
        </div>
      </div>

      {/* Horizontal Resize Handle above Area D */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Redimensionar panel de vista previa y evidencia"
        onPointerDown={startResizeVertical}
        className="h-1.5 bg-slate-100 hover:bg-[#1E4E8C]/35 cursor-row-resize shrink-0 transition-colors flex items-center justify-center"
      >
        <div className="w-10 h-0.5 rounded-full bg-slate-300" />
      </div>

      {/* Area D: Vista previa, comparación normativa, validaciones y diferencias */}
      <div style={{ height: `${dockHeight}px` }} className="shrink-0 overflow-hidden">
        <DiagrammerPreviewEvidenceDock
          activeTab={activeDockTab}
          onChangeTab={setActiveDockTab}
          workingDraft={workingDraft}
          family={family}
          isFixedWidth={fixedWidth}
          selectedField={selectedField}
          comparisonRows={comparisonRows}
          validationIssues={sessionOutput.validationIssues}
          positionalDiagnostics={sessionOutput.positionalDiagnostics}
          pendingChanges={sessionOutput.pendingChanges}
          normativeSourceDocs={normativeSourceDocs}
          onSelectField={setSelectedFieldId}
        />
      </div>

      {/* Pre-Confirmation Audit & Commit Dialog */}
      {showConfirmDialog && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="diagrammer-confirm-title"
            data-testid="diagrammer-confirm-dialog"
            className="bg-white border border-slate-200 rounded-md shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-[#0F1F38] text-white flex items-center justify-between gap-3">
              <div>
                <h3
                  id="diagrammer-confirm-title"
                  className="text-sm font-bold tracking-tight"
                >
                  Confirmar estructura en borrador
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Salida {sourceOutput.code} · v{sourceOutput.version} ·{' '}
                  {workingDraft.fields.length} campo(s) ·{' '}
                  {confirmationAudit.pendingChangesCount} cambio(s) pendiente(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConfirmDialog(false)}
                aria-label="Cerrar diálogo de confirmación"
                className="p-1 rounded hover:bg-white/10 text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs text-slate-700">
              {/* Overall Integrity Banner */}
              <div
                className={`p-3 rounded border ${
                  confirmationAudit.canConfirm
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="font-bold flex items-center gap-1.5">
                  {confirmationAudit.canConfirm ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{confirmationAudit.summaryText}</span>
                </div>
                <p className="text-[11px] mt-1 opacity-90">
                  Esta acción actualizará directamente el borrador existente ({sourceOutput.id}) sin
                  crear salidas duplicadas ni almacenar registros temporales de vista previa.
                </p>
              </div>

              {/* Blocking Errors */}
              {confirmationAudit.blockingIssues.length > 0 && (
                <div className="border border-rose-200 rounded p-3 bg-rose-50/50 space-y-1.5">
                  <div className="font-bold text-rose-800">
                    Errores bloqueantes ({confirmationAudit.blockingIssues.length})
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-rose-900">
                    {confirmationAudit.blockingIssues.map((iss) => (
                      <li key={iss.id}>
                        <strong>{iss.fieldTechnicalName || iss.category}:</strong> {iss.message}{' '}
                        <span className="text-rose-700">({iss.suggestion})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Unauthorized Normative Violations */}
              {confirmationAudit.unauthorizedNormativeViolations.length > 0 && (
                <div className="border border-rose-300 rounded p-3 bg-rose-50 space-y-1.5">
                  <div className="font-bold text-rose-900">
                    Protección normativa (bloqueo activo)
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-rose-900">
                    {confirmationAudit.unauthorizedNormativeViolations.map((msg, idx) => (
                      <li key={idx}>{msg}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Warnings */}
              {confirmationAudit.warningIssues.length > 0 && (
                <div className="border border-amber-200 rounded p-3 bg-amber-50/70 space-y-1.5">
                  <div className="font-bold text-amber-900">
                    Advertencias no bloqueantes ({confirmationAudit.warningIssues.length})
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-900">
                    {confirmationAudit.warningIssues.slice(0, 6).map((w) => (
                      <li key={w.id}>
                        <strong>{w.fieldTechnicalName || w.category}:</strong> {w.message}
                      </li>
                    ))}
                    {confirmationAudit.warningIssues.length > 6 && (
                      <li>
                        y {confirmationAudit.warningIssues.length - 6} advertencia(s) adicional(es)...
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {/* Pending Normative Attributes */}
              {confirmationAudit.pendingAttributes.length > 0 && (
                <div className="border border-slate-200 rounded p-3 bg-slate-50 space-y-1.5">
                  <div className="font-bold text-slate-800">
                    Campos con atributos o confirmación pendiente (
                    {confirmationAudit.pendingAttributes.length})
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Puede confirmar en borrador y completar estos atributos más adelante sin perder
                    su evidencia normativa.
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {confirmationAudit.pendingAttributes.slice(0, 8).map((p) => (
                      <span
                        key={p.fieldId}
                        className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px] text-slate-700"
                      >
                        {p.technicalName}
                        {p.pendingAttributes.length > 0
                          ? ` (${p.pendingAttributes.join(', ')})`
                          : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Downstream Reference Impacts (Step 3 Mappings & Step 4 Validations) */}
              {confirmationAudit.referenceImpacts.length > 0 && (
                <div className="border border-blue-200 rounded p-3 bg-blue-50/50 space-y-1.5">
                  <div className="font-bold text-[#0F1F38]">
                    Impacto en mapeos (Paso 3) y validaciones (Paso 4)
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-700">
                    {confirmationAudit.referenceImpacts.map((imp) => (
                      <li key={`${imp.fieldId}-${imp.impactKind}`}>
                        <span className="font-mono font-semibold text-[#1E4E8C]">
                          {imp.previousTechnicalName}
                          {imp.currentTechnicalName &&
                          imp.currentTechnicalName !== imp.previousTechnicalName
                            ? ` → ${imp.currentTechnicalName}`
                            : ''}
                        </span>
                        : {imp.resolutionNote}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                data-testid="diagrammer-confirm-cancel"
                onClick={() => setShowConfirmDialog(false)}
                className="px-3 py-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                data-testid="diagrammer-confirm-commit"
                disabled={!confirmationAudit.canConfirm}
                onClick={handleCommitConfirmedStructure}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#0F1F38] text-white hover:bg-[#1E4E8C] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Confirmar y guardar en borrador</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
