import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  Columns3,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  GripVertical,
  Maximize2,
  Minimize2,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FileEncoding,
  OutputSectionDefinition,
  OutputType,
  OutputValidationRule,
  StructureField,
  TechnicalFamily,
} from '../domain/types';
import type { NormativeAnnexInterpretation } from '../domain/annexInterpreterTypes';
import {
  ProcessedStructureExportFormat,
  triggerProcessedStructureDownload,
} from '../domain/structureExport';
import {
  WIZARD_SEPARATOR_OPTIONS,
  WizardOutputFormatSettings,
  WizardPreviewExportKind,
  WizardSeparatorOption,
  buildWizardLiveOutputPreview,
  buildWizardPreviewExportPayload,
  computeRecommendedPreviewRows,
  evaluateColumnPreviewQuality,
  familySupportsSeparatorSelection,
  getColumnTypeBadgeMeta,
} from '../domain/wizardStructurePreview';
import {
  PREVIEW_SURFACE_THEMES,
  PreviewSurfaceThemeId,
  getPreviewSurfaceTheme,
  loadPersistedPreviewSurfaceThemeId,
  savePersistedPreviewSurfaceThemeId,
} from '../domain/previewSurfaceThemes';
import { WizardHelpTooltip } from './WizardGuidance';
import { WizardColumnInspectorBar } from './WizardColumnInspectorBar';

export interface WizardFieldUpdatePatch {
  label?: string;
  technicalName?: string;
  dataType?: StructureField['dataType'];
  length?: number;
  required?: boolean;
  formatMask?: string;
  scale?: number;
  alignment?: StructureField['alignment'];
  paddingChar?: StructureField['paddingChar'];
  defaultValue?: string;
}

interface WizardGraphicalStructureEditorProps {
  fields: StructureField[];
  family: TechnicalFamily;
  outputTypes: OutputType[];
  selectedOutputTypeId: string;
  onSelectOutputType: (nextType: OutputType) => void;
  outputName: string;
  outputCode: string;
  jurisdiction: string;
  regulator: string;
  structureOrigin: 'annex' | 'template' | 'empty';
  formatSettings: WizardOutputFormatSettings;
  onChangeFormatSettings: (patch: Partial<WizardOutputFormatSettings>) => void;
  onReorderFields: (fromIndex: number, toIndex: number) => void;
  onUpdateField: (fieldId: string, patch: WizardFieldUpdatePatch) => void;
  onDeleteField: (fieldId: string) => void;
  onQuickAddField: (params: {
    label: string;
    dataType: StructureField['dataType'];
    required: boolean;
  }) => void;
  requestedFormatFieldId?: string | null;
  onClearRequestedFormatField?: () => void;
  sections?: OutputSectionDefinition[];
  validationRules?: OutputValidationRule[];
  interpretation?: NormativeAnnexInterpretation | null;
  fileNamePattern?: string;
}

type PreviewViewMode = 'table' | 'file' | 'split';

const DATA_TYPE_OPTIONS: StructureField['dataType'][] = [
  'Texto',
  'Entero',
  'Decimal',
  'Fecha',
  'Booleano',
  'Catálogo',
];

function triggerBrowserDownload(fileName: string, content: string, mimeType: string) {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // Non-blocking fallback in headless or restricted environments
  }
}

export const WizardGraphicalStructureEditor: React.FC<
  WizardGraphicalStructureEditorProps
> = ({
  fields,
  family,
  outputTypes,
  selectedOutputTypeId,
  onSelectOutputType,
  outputName,
  outputCode,
  jurisdiction,
  regulator,
  structureOrigin,
  formatSettings,
  onChangeFormatSettings,
  onReorderFields,
  onUpdateField,
  onDeleteField,
  onQuickAddField,
  requestedFormatFieldId,
  onClearRequestedFormatField,
  sections,
  validationRules,
  interpretation,
  fileNamePattern,
}) => {
  const [quickLabel, setQuickLabel] = useState('');
  const [quickDataType, setQuickDataType] =
    useState<StructureField['dataType']>('Texto');
  const [quickRequired, setQuickRequired] = useState(true);

  // Power Query–inspired Workbench State
  const [viewMode, setViewMode] = useState<PreviewViewMode>('table');
  const [showColumnsSidebar, setShowColumnsSidebar] = useState<boolean>(true);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [hoveredFieldId, setHoveredFieldId] = useState<string | null>(null);
  const [openTypePickerFieldId, setOpenTypePickerFieldId] = useState<string | null>(null);
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');
  const [columnSearch, setColumnSearch] = useState<string>('');

  // Vertical list & horizontal grid Drag-and-Drop state
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    index: number;
    position: 'before' | 'after';
  } | null>(null);
  const [dragColFieldId, setDragColFieldId] = useState<string | null>(null);
  const [dropColFieldId, setDropColFieldId] = useState<string | null>(null);

  const [showFixedSpaces, setShowFixedSpaces] = useState<boolean>(false);
  const [copiedPreview, setCopiedPreview] = useState<boolean>(false);
  const [exportedLabel, setExportedLabel] = useState<string>('');
  const [exportMenuOpen, setExportMenuOpen] = useState<'inline' | 'expanded' | null>(null);
  const [bgMenuOpen, setBgMenuOpen] = useState<'inline' | 'expanded' | null>(null);
  const [previewThemeId, setPreviewThemeId] = useState<PreviewSurfaceThemeId>(() =>
    loadPersistedPreviewSurfaceThemeId()
  );
  const [isPreviewExpanded, setIsPreviewExpanded] = useState<boolean>(false);
  const [rowCountMode, setRowCountMode] = useState<'auto' | 15 | 20 | 25>('auto');
  const [columnsPaneHeight, setColumnsPaneHeight] = useState<number>(460);

  const columnsPaneRef = useRef<HTMLDivElement>(null);
  const exportMenuInlineRef = useRef<HTMLDivElement>(null);
  const exportMenuExpandedRef = useRef<HTMLDivElement>(null);
  const bgMenuInlineRef = useRef<HTMLDivElement>(null);
  const bgMenuExpandedRef = useRef<HTMLDivElement>(null);

  const previewTheme = useMemo(
    () => getPreviewSurfaceTheme(previewThemeId),
    [previewThemeId]
  );

  const handleSelectPreviewTheme = (nextThemeId: PreviewSurfaceThemeId) => {
    setPreviewThemeId(nextThemeId);
    savePersistedPreviewSurfaceThemeId(nextThemeId);
    setBgMenuOpen(null);
  };

  const supportsSeparator = familySupportsSeparatorSelection(family);
  const isFixedWidth =
    (family === 'TXT' || family === 'CSV') && formatSettings.delimiter === 'Ancho fijo';

  // Keep selectedFieldId valid when fields change
  useEffect(() => {
    if (selectedFieldId && !fields.some((f) => f.id === selectedFieldId)) {
      setSelectedFieldId(fields[0]?.id || null);
    }
  }, [fields, selectedFieldId]);

  // Reset section filter if selected section disappears
  useEffect(() => {
    if (sectionFilter === 'ALL') return;
    const stillExists = fields.some(
      (f) => (f.recordSection || 'Detalle') === sectionFilter
    );
    if (!stillExists) setSectionFilter('ALL');
  }, [fields, sectionFilter]);

  // Measure left vertical columns list height so preview matches height cleanly
  useEffect(() => {
    const el = columnsPaneRef.current;
    if (!el) return;
    const updateHeight = () => {
      const h = Math.min(520, Math.round(el.scrollHeight || el.getBoundingClientRect().height));
      if (h > 120) setColumnsPaneHeight(h);
    };
    updateHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateHeight());
    observer.observe(el);
    return () => observer.disconnect();
  }, [fields.length, showColumnsSidebar]);

  // Honor external guidance requests to inspect a specific column
  useEffect(() => {
    if (!requestedFormatFieldId) return;
    setSelectedFieldId(requestedFormatFieldId);
    const cardEl = document.querySelector(
      `[data-field-card-id="${requestedFormatFieldId}"]`
    );
    if (cardEl && 'scrollIntoView' in cardEl) {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    onClearRequestedFormatField?.();
  }, [requestedFormatFieldId, onClearRequestedFormatField]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!exportMenuOpen && !bgMenuOpen && !openTypePickerFieldId) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (exportMenuOpen) {
        const inInline = exportMenuInlineRef.current?.contains(target);
        const inExpanded = exportMenuExpandedRef.current?.contains(target);
        if (!inInline && !inExpanded) setExportMenuOpen(null);
      }
      if (bgMenuOpen) {
        const inInline = bgMenuInlineRef.current?.contains(target);
        const inExpanded = bgMenuExpandedRef.current?.contains(target);
        if (!inInline && !inExpanded) setBgMenuOpen(null);
      }
      if (openTypePickerFieldId) {
        const el = e.target as HTMLElement | null;
        if (!el?.closest('[data-type-picker-root]')) {
          setOpenTypePickerFieldId(null);
        }
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportMenuOpen(null);
        setBgMenuOpen(null);
        setOpenTypePickerFieldId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [exportMenuOpen, bgMenuOpen, openTypePickerFieldId]);

  // Escape closes expanded preview without closing parent wizard
  useEffect(() => {
    if (!isPreviewExpanded) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsPreviewExpanded(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isPreviewExpanded]);

  const autoSampleRows = useMemo(
    () =>
      computeRecommendedPreviewRows({
        columnsPanelHeightPx: columnsPaneHeight,
        fieldCount: fields.length,
        isExpanded: isPreviewExpanded,
        includeHeader: formatSettings.includeHeader,
      }),
    [columnsPaneHeight, fields.length, isPreviewExpanded, formatSettings.includeHeader]
  );

  const effectiveSampleRows =
    rowCountMode === 'auto'
      ? autoSampleRows
      : Math.max(rowCountMode, isPreviewExpanded ? 20 : rowCountMode);

  const preview = useMemo(
    () =>
      buildWizardLiveOutputPreview({
        fields,
        family,
        settings: formatSettings,
        outputName,
        sampleRowCount: effectiveSampleRows,
        sectionFilter,
      }),
    [fields, family, formatSettings, outputName, effectiveSampleRows, sectionFilter]
  );

  const fieldIndexById = useMemo(() => {
    const map = new Map<string, number>();
    fields.forEach((f, idx) => map.set(f.id, idx));
    return map;
  }, [fields]);

  const visibleHeaderTokens = useMemo(() => {
    const q = columnSearch.trim().toLowerCase();
    if (!q) return preview.headerTokens;
    return preview.headerTokens.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.technicalName.toLowerCase().includes(q) ||
        t.dataType.toLowerCase().includes(q)
    );
  }, [preview.headerTokens, columnSearch]);

  const visibleTokenIdSet = useMemo(
    () => new Set(visibleHeaderTokens.map((t) => t.fieldId)),
    [visibleHeaderTokens]
  );

  const selectedField = useMemo(
    () => (selectedFieldId ? fields.find((f) => f.id === selectedFieldId) || null : null),
    [fields, selectedFieldId]
  );

  const selectedFieldIndex = selectedField
    ? fieldIndexById.get(selectedField.id) ?? -1
    : -1;

  const activeHighlightId = hoveredFieldId || selectedFieldId;

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onQuickAddField({
      label: quickLabel.trim() || `Campo ${fields.length + 1}`,
      dataType: quickDataType,
      required: quickRequired,
    });
    setQuickLabel('');
  };

  // Vertical sidebar DnD handlers
  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, index: number) => {
    setDragIndex(index);
    setSelectedFieldId(fields[index]?.id || null);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOverCard = (e: React.DragEvent<HTMLDivElement>, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragIndex === null || dragIndex === index) {
      if (dropTarget !== null) setDropTarget(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;
    const position: 'before' | 'after' = e.clientY < midpoint ? 'before' : 'after';
    if (!dropTarget || dropTarget.index !== index || dropTarget.position !== position) {
      setDropTarget({ index, position });
    }
  };

  const handleDropOnCard = (e: React.DragEvent<HTMLDivElement>, targetIndex: number) => {
    e.preventDefault();
    const rawFrom = e.dataTransfer.getData('text/plain');
    const fromIndex =
      dragIndex !== null ? dragIndex : rawFrom !== '' ? Number(rawFrom) : -1;
    if (fromIndex < 0 || Number.isNaN(fromIndex)) {
      setDragIndex(null);
      setDropTarget(null);
      return;
    }
    const pos = dropTarget?.index === targetIndex ? dropTarget.position : 'before';
    let insertionIndex = pos === 'after' ? targetIndex + 1 : targetIndex;
    if (fromIndex < insertionIndex) insertionIndex -= 1;
    const clampedTarget = Math.max(0, Math.min(fields.length - 1, insertionIndex));
    if (fromIndex !== clampedTarget) {
      onReorderFields(fromIndex, clampedTarget);
    }
    setDragIndex(null);
    setDropTarget(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDropTarget(null);
  };

  // Horizontal Table Header DnD handlers (Power Query–style column drag!)
  const handleColumnDragStart = (
    e: React.DragEvent<HTMLTableCellElement>,
    fieldId: string
  ) => {
    setDragColFieldId(fieldId);
    setSelectedFieldId(fieldId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', fieldId);
  };

  const handleColumnDragOver = (
    e: React.DragEvent<HTMLTableCellElement>,
    targetFieldId: string
  ) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragColFieldId && dragColFieldId !== targetFieldId) {
      setDropColFieldId(targetFieldId);
    }
  };

  const handleColumnDrop = (
    e: React.DragEvent<HTMLTableCellElement>,
    targetFieldId: string
  ) => {
    e.preventDefault();
    const sourceId = dragColFieldId || e.dataTransfer.getData('text/plain');
    const fromIdx = fieldIndexById.get(sourceId);
    const toIdx = fieldIndexById.get(targetFieldId);
    if (
      typeof fromIdx === 'number' &&
      typeof toIdx === 'number' &&
      fromIdx !== toIdx
    ) {
      onReorderFields(fromIdx, toIdx);
    }
    setDragColFieldId(null);
    setDropColFieldId(null);
  };

  const handleCopyPreview = () => {
    if (!preview.serializedText) return;
    navigator.clipboard?.writeText(preview.serializedText).catch(() => {});
    setCopiedPreview(true);
    window.setTimeout(() => setCopiedPreview(false), 1800);
  };

  const handleExportPreview = (kind: WizardPreviewExportKind) => {
    if (fields.length === 0) return;
    const payload = buildWizardPreviewExportPayload({
      fields,
      family,
      settings: formatSettings,
      outputName: outputName.trim() || 'Salida Regulatoria',
      outputCode,
      jurisdiction,
      regulator,
      kind,
      sampleRowCount: Math.max(15, effectiveSampleRows),
    });
    triggerBrowserDownload(payload.fileName, payload.content, payload.mimeType);
    setExportMenuOpen(null);
    setExportedLabel(
      kind === 'sample-file' ? `Muestra (${payload.fileName})` : 'Referencia HTML'
    );
    window.setTimeout(() => setExportedLabel(''), 2600);
  };

  const handleExportProcessedStructure = (format: ProcessedStructureExportFormat) => {
    if (fields.length === 0) return;

    // Preserve the exact columns & order currently visible in the on-screen preview table
    const visibleFieldsForPreview = visibleHeaderTokens
      .map((token) => fields.find((f) => f.id === token.fieldId))
      .filter((f): f is StructureField => Boolean(f));

    const filterNotes: string[] = [];
    if (sectionFilter !== 'ALL') filterNotes.push(`Sección ${sectionFilter}`);
    if (columnSearch.trim()) filterNotes.push(`Filtro "${columnSearch.trim()}"`);

    const downloadedName = triggerProcessedStructureDownload(
      {
        outputName: outputName.trim() || 'Salida Regulatoria',
        outputCode,
        family,
        jurisdiction,
        regulator,
        fileNamePattern,
        formatSettings,
        fields,
        visibleFields:
          visibleFieldsForPreview.length > 0 ? visibleFieldsForPreview : fields,
        previewSampleRowCount: effectiveSampleRows,
        previewThemeId,
        previewFilterNote: filterNotes.length > 0 ? filterNotes.join(' · ') : undefined,
        sections,
        validationRules,
        interpretation,
      },
      format
    );
    setExportMenuOpen(null);
    setExportedLabel(`Estructura (${downloadedName})`);
    window.setTimeout(() => setExportedLabel(''), 2600);
  };

  const formatFixedDisplay = (val: string) =>
    showFixedSpaces ? val.replace(/ /g, '·') : val;

  const renderBackgroundThemeControl = (scope: 'inline' | 'expanded') => {
    const isOpen = bgMenuOpen === scope;
    const refObj = scope === 'inline' ? bgMenuInlineRef : bgMenuExpandedRef;
    return (
      <div ref={refObj} className="relative">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-label="Cambiar color de fondo de la vista de estructura"
          title={`Color de fondo de vista previa: ${previewTheme.label}`}
          data-testid={
            scope === 'inline' ? 'preview-bg-theme-btn' : 'preview-bg-theme-btn-expanded'
          }
          onClick={() => {
            setExportMenuOpen(null);
            setBgMenuOpen((prev) => (prev === scope ? null : scope));
          }}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 whitespace-nowrap cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="w-3 h-3 rounded-sm border shrink-0"
            style={{
              backgroundColor: previewTheme.swatchHex,
              borderColor: previewTheme.swatchBorderHex,
            }}
          />
          <Palette className="w-3 h-3 text-[#1E4E8C]" />
          <span>Fondo</span>
          <ChevronDown className="w-3 h-3 opacity-70" />
        </button>

        {isOpen && (
          <div
            role="menu"
            data-testid="preview-bg-theme-menu"
            className={`absolute ${
              scope === 'inline' ? 'left-0' : 'right-0'
            } mt-1 w-64 rounded-md border border-slate-200 bg-white shadow-lg z-40 py-1 text-left`}
          >
            <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Color de fondo de la estructura
            </div>
            {PREVIEW_SURFACE_THEMES.map((themeOpt) => {
              const isActive = themeOpt.id === previewTheme.id;
              return (
                <button
                  key={themeOpt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  data-testid={`preview-bg-option-${themeOpt.id}`}
                  onClick={() => handleSelectPreviewTheme(themeOpt.id)}
                  className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    isActive ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-4 h-4 rounded border shrink-0 shadow-xs"
                      style={{
                        backgroundColor: themeOpt.swatchHex,
                        borderColor: themeOpt.swatchBorderHex,
                      }}
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-900 truncate">
                        {themeOpt.label}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {themeOpt.description}
                      </div>
                    </div>
                  </div>
                  {isActive && <Check className="w-3.5 h-3.5 text-[#1E4E8C] shrink-0" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderExportControl = (scope: 'inline' | 'expanded') => {
    const isOpen = exportMenuOpen === scope;
    const refObj = scope === 'inline' ? exportMenuInlineRef : exportMenuExpandedRef;
    return (
      <div ref={refObj} className="relative">
        <button
          type="button"
          disabled={fields.length === 0}
          aria-expanded={isOpen}
          aria-label="Exportar vista previa y estructura procesada"
          onClick={() => {
            setBgMenuOpen(null);
            setExportMenuOpen((prev) => (prev === scope ? null : scope));
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
        >
          <Download className="w-3 h-3 text-[#1E4E8C]" />
          <span>Exportar</span>
          <ChevronDown className="w-3 h-3 opacity-70" />
        </button>

        {isOpen && (
          <div
            role="menu"
            className={`absolute ${
              scope === 'inline' ? 'left-0' : 'right-0'
            } mt-1 w-72 rounded-md border border-slate-200 bg-white shadow-lg z-40 py-1 text-left`}
          >
            <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Estructura procesada
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleExportProcessedStructure('xlsx')}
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
              onClick={() => handleExportProcessedStructure('csv')}
              className="w-full px-3 py-2 hover:bg-slate-50 flex items-start gap-2 text-left border-t border-slate-100 cursor-pointer"
            >
              <Table2 className="w-3.5 h-3.5 text-[#1E4E8C] shrink-0 mt-0.5" />
              <div>
                <div className="text-[11px] font-semibold text-slate-900">
                  Diccionario de campos (.csv)
                </div>
                <div className="text-[10px] text-slate-500">
                  Columnas ordenadas, tipos, longitudes, posiciones y evidencia.
                </div>
              </div>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleExportProcessedStructure('json')}
              className="w-full px-3 py-2 hover:bg-slate-50 flex items-start gap-2 text-left border-t border-slate-100 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5 text-slate-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-[11px] font-semibold text-slate-900">
                  Especificación técnica (.json)
                </div>
                <div className="text-[10px] text-slate-500">
                  Esquema completo con parámetros y trazabilidad normativa.
                </div>
              </div>
            </button>

            <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 border-t border-slate-200 mt-1">
              Muestra visual del archivo
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleExportPreview('sample-file')}
              className="w-full px-3 py-2 hover:bg-slate-50 flex items-start gap-2 text-left cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5 text-[#1E4E8C] shrink-0 mt-0.5" />
              <div>
                <div className="text-[11px] font-semibold text-slate-900">
                  Archivo de muestra ({family})
                </div>
                <div className="text-[10px] text-slate-500">
                  Registros simulados con el separador y codificación actuales.
                </div>
              </div>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleExportPreview('visual-reference-html')}
              className="w-full px-3 py-2 hover:bg-slate-50 flex items-start gap-2 text-left border-t border-slate-100 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-slate-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-[11px] font-semibold text-slate-900">
                  Ficha visual referenciada (.html)
                </div>
                <div className="text-[10px] text-slate-500">
                  Documento imprimible con tabla de columnas y muestra.
                </div>
              </div>
            </button>
          </div>
        )}
      </div>
    );
  };

  // Power Query–inspired Top Configuration Ribbon (Origin, Delimiter, Format, Header, Decimal)
  const renderFormatControlsBar = (isModal = false) => (
    <div
      data-testid={isModal ? 'wizard-expanded-format-bar' : 'wizard-technical-annex-bar'}
      className="rounded-md border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* Format Family */}
        <div className="inline-flex items-center gap-1.5">
          <label
            htmlFor={isModal ? 'expanded-output-type' : 'step2-output-type'}
            className="text-[11px] font-semibold text-slate-700 whitespace-nowrap"
          >
            Formato
          </label>
          <select
            id={isModal ? 'expanded-output-type' : 'step2-output-type'}
            aria-label="Cambiar formato de salida desde el editor"
            value={selectedOutputTypeId}
            onChange={(e) => {
              const found = outputTypes.find((t) => t.id === e.target.value);
              if (found) onSelectOutputType(found);
            }}
            className="border border-slate-300 rounded px-2 py-1 bg-white font-mono text-[11px] font-semibold text-[#0F1F38] focus:outline-none focus:border-[#1E4E8C] cursor-pointer"
          >
            {(['CSV', 'TXT', 'XML', 'XLSX', 'PDF', 'XBRL', 'AVRO'] as TechnicalFamily[]).map(
              (fam) => {
                const ot = outputTypes.find((t) => t.family === fam);
                if (!ot) return null;
                return (
                  <option key={ot.id} value={ot.id}>
                    {ot.family} (.{ot.extension})
                  </option>
                );
              }
            )}
          </select>
        </div>

        {/* Encoding (like Power Query File Origin) */}
        <div className="inline-flex items-center gap-1.5">
          <label
            htmlFor={isModal ? 'expanded-encoding' : 'step2-encoding'}
            className="text-[11px] font-semibold text-slate-700 whitespace-nowrap"
          >
            Codificación
          </label>
          <select
            id={isModal ? 'expanded-encoding' : 'step2-encoding'}
            aria-label="Codificación de caracteres de salida"
            value={formatSettings.encoding}
            onChange={(e) =>
              onChangeFormatSettings({ encoding: e.target.value as FileEncoding })
            }
            className="border border-slate-300 rounded px-2 py-1 bg-white font-mono text-[11px] text-slate-800 focus:outline-none focus:border-[#1E4E8C] cursor-pointer"
          >
            <option value="UTF-8">UTF-8</option>
            <option value="UTF-8 con BOM">UTF-8 con BOM</option>
            <option value="ISO-8859-1">ISO-8859-1</option>
            {family === 'AVRO' && <option value="Binario">Binario</option>}
          </select>
        </div>

        {/* Delimiter / Fixed-Width Selector */}
        {supportsSeparator && (
          <div className="inline-flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
              Separador
            </span>
            <div
              role="group"
              aria-label="Seleccionar separador de salida"
              className="inline-flex rounded border border-slate-300 bg-white overflow-hidden divide-x divide-slate-200"
            >
              {WIZARD_SEPARATOR_OPTIONS.map((opt) => {
                const active = formatSettings.delimiter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    title={opt.label}
                    onClick={() =>
                      onChangeFormatSettings({
                        delimiter: opt.value as WizardSeparatorOption,
                      })
                    }
                    className={`px-2 py-1 text-[11px] font-mono font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#0F1F38] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right serialization options */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[11px] text-slate-700">
        {(supportsSeparator || family === 'XLSX' || family === 'PDF') && (
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              aria-label="Incluir fila de encabezados"
              checked={formatSettings.includeHeader}
              onChange={(e) =>
                onChangeFormatSettings({ includeHeader: e.target.checked })
              }
              className="rounded border-slate-300 text-[#1E4E8C] focus:ring-[#1E4E8C]"
            />
            <span className="font-medium text-slate-800">Fila de encabezados</span>
          </label>
        )}

        <label className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="text-slate-600">Decimal</span>
          <select
            aria-label="Separador decimal"
            value={formatSettings.decimalSeparator}
            onChange={(e) =>
              onChangeFormatSettings({
                decimalSeparator: e.target.value as '.' | ',',
              })
            }
            className="border border-slate-300 rounded px-1.5 py-0.5 bg-white font-mono text-[11px] text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
          >
            <option value=".">Punto (.)</option>
            <option value=",">Coma (,)</option>
          </select>
        </label>

        {family === 'CSV' && formatSettings.delimiter !== 'Ancho fijo' && (
          <label className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="text-slate-600">Texto</span>
            <select
              aria-label="Calificador de texto CSV"
              value={formatSettings.quoteChar}
              onChange={(e) =>
                onChangeFormatSettings({
                  quoteChar: e.target.value as '"' | "'" | 'Ninguno',
                })
              }
              className="border border-slate-300 rounded px-1.5 py-0.5 bg-white font-mono text-[11px] text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
            >
              <option value='"'>&quot; Doble</option>
              <option value="'">&apos; Simple</option>
              <option value="Ninguno">Sin comillas</option>
            </select>
          </label>
        )}

        {supportsSeparator && (
          <label className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="text-slate-600">Fin línea</span>
            <select
              aria-label="Fin de línea del archivo"
              value={formatSettings.lineEnding}
              onChange={(e) =>
                onChangeFormatSettings({
                  lineEnding: e.target.value as 'CRLF' | 'LF',
                })
              }
              className="border border-slate-300 rounded px-1.5 py-0.5 bg-white font-mono text-[11px] text-slate-900 focus:outline-none focus:border-[#1E4E8C]"
            >
              <option value="CRLF">CRLF</option>
              <option value="LF">LF</option>
            </select>
          </label>
        )}

        <WizardHelpTooltip
          label="Ayuda sobre parámetros del anexo"
          title="Configuración viva tipo Power Query"
          content="Ajuste aquí formato, codificación, separador, decimales y encabezados. Haga clic sobre el tipo (ABC, 123, FEC) o cualquier columna de la tabla para editarla directamente."
          align="right"
        />
      </div>
    </div>
  );

  // Power Query–Inspired Interactive Data Table Grid
  const renderPowerQueryTableGrid = (isExpandedCanvas: boolean) => {
    const ui = previewTheme.ui;

    if (fields.length === 0) {
      return (
        <div
          className={`flex-1 min-h-[260px] flex flex-col items-center justify-center p-8 text-center ${ui.canvasBg}`}
        >
          <Table2 className={`w-7 h-7 mb-2 ${ui.headerSubText}`} />
          <p className={`text-xs font-semibold ${ui.headerText}`}>
            No hay columnas configuradas todavía
          </p>
          <p className={`text-[11px] mt-1 max-w-sm ${ui.headerSubText}`}>
            Agregue columnas desde el panel izquierdo o cargue un anexo normativo con TOTALiA® para visualizar la tabla de datos y el archivo resultante.
          </p>
        </div>
      );
    }

    if (visibleHeaderTokens.length === 0) {
      return (
        <div
          className={`flex-1 min-h-[200px] flex flex-col items-center justify-center p-6 text-center ${ui.canvasBg}`}
        >
          <p className={`text-xs font-medium ${ui.headerText}`}>
            Ninguna columna coincide con &ldquo;{columnSearch}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => setColumnSearch('')}
            className={`mt-2 text-[11px] font-semibold hover:underline cursor-pointer ${
              previewTheme.isDark ? 'text-sky-400' : 'text-[#1E4E8C]'
            }`}
          >
            Limpiar filtro de columnas
          </button>
        </div>
      );
    }

    return (
      <div
        data-testid="wizard-pq-table-grid"
        data-preview-theme={previewTheme.id}
        className={`flex-1 overflow-auto ${ui.canvasBg} ${
          isExpandedCanvas ? 'min-h-0' : 'max-h-[340px]'
        }`}
      >
        <table className="w-max min-w-full border-collapse text-[11px]">
          <thead className="sticky top-0 z-20">
            <tr className={ui.headerBg}>
              {/* Sticky Row Index Corner */}
              <th
                scope="col"
                className={`sticky left-0 z-30 w-10 min-w-[40px] px-2 py-2 border-b border-r ${ui.headerBorder} ${ui.indexColBg} text-center font-mono text-[10px] font-semibold ${ui.indexColText} select-none`}
              >
                #
              </th>

              {visibleHeaderTokens.map((token) => {
                const fieldIdx = fieldIndexById.get(token.fieldId) ?? 0;
                const isSelected = selectedFieldId === token.fieldId;
                const isHovered = hoveredFieldId === token.fieldId;
                const isDropTarget = dropColFieldId === token.fieldId;
                const typeMeta = getColumnTypeBadgeMeta(token.dataType);
                const isTypeMenuOpen = openTypePickerFieldId === token.fieldId;

                const qualityBarColor =
                  token.qualityStatus === 'complete'
                    ? 'bg-emerald-500'
                    : token.qualityStatus === 'warning'
                    ? 'bg-rose-500'
                    : 'bg-amber-400';

                return (
                  <th
                    key={token.fieldId}
                    scope="col"
                    draggable
                    onDragStart={(e) => handleColumnDragStart(e, token.fieldId)}
                    onDragOver={(e) => handleColumnDragOver(e, token.fieldId)}
                    onDragLeave={() =>
                      setDropColFieldId((prev) => (prev === token.fieldId ? null : prev))
                    }
                    onDrop={(e) => handleColumnDrop(e, token.fieldId)}
                    onDragEnd={() => {
                      setDragColFieldId(null);
                      setDropColFieldId(null);
                    }}
                    onMouseEnter={() => setHoveredFieldId(token.fieldId)}
                    onMouseLeave={() =>
                      setHoveredFieldId((prev) => (prev === token.fieldId ? null : prev))
                    }
                    onClick={() => setSelectedFieldId(token.fieldId)}
                    className={`relative min-w-[144px] max-w-[215px] p-0 border-b border-r ${ui.headerBorder} text-left align-top transition-colors select-none cursor-pointer ${
                      isSelected
                        ? ui.headerSelectedBg
                        : isHovered
                        ? ui.headerHoverBg
                        : ui.headerBg
                    } ${isDropTarget ? 'ring-2 ring-inset ring-[#1E4E8C]' : ''}`}
                  >
                    {/* Power Query–style 3px Column Quality / Normative Compliance Bar */}
                    <div
                      title={`${token.qualityLabel}: ${token.qualityReason}`}
                      className={`h-[3px] w-full ${qualityBarColor}`}
                    />

                    <div className="px-2.5 py-2 space-y-1">
                      {/* Top Header Row: Type Picker Icon + Order + Quick Horizontal Move */}
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {/* Clickable Data-Type Switcher (Power Query style) */}
                          <div data-type-picker-root className="relative">
                            <button
                              type="button"
                              aria-label={`Cambiar tipo de dato de ${token.label}`}
                              aria-expanded={isTypeMenuOpen}
                              title={`Tipo actual: ${typeMeta.label}. Clic para cambiar.`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedFieldId(token.fieldId);
                                setOpenTypePickerFieldId((prev) =>
                                  prev === token.fieldId ? null : token.fieldId
                                );
                              }}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold transition-colors cursor-pointer ${
                                isSelected
                                  ? 'border-[#1E4E8C] bg-[#1E4E8C] text-white'
                                  : ui.typeBadgeIdle
                              }`}
                            >
                              <span>{typeMeta.code}</span>
                            </button>

                            {isTypeMenuOpen && (
                              <div
                                role="menu"
                                onClick={(e) => e.stopPropagation()}
                                className="absolute left-0 mt-1 w-40 rounded-md border border-slate-200 bg-white shadow-lg z-50 py-1"
                              >
                                {DATA_TYPE_OPTIONS.map((dt) => {
                                  const dtMeta = getColumnTypeBadgeMeta(dt);
                                  const activeDt = token.dataType === dt;
                                  return (
                                    <button
                                      key={dt}
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        onUpdateField(token.fieldId, { dataType: dt });
                                        setOpenTypePickerFieldId(null);
                                      }}
                                      className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between text-[11px] cursor-pointer ${
                                        activeDt
                                          ? 'bg-blue-50 text-[#1E4E8C] font-semibold'
                                          : 'text-slate-700 hover:bg-slate-50'
                                      }`}
                                    >
                                      <span className="flex items-center gap-2">
                                        <span className="font-mono text-[10px] font-bold w-7 text-slate-500">
                                          {dtMeta.code}
                                        </span>
                                        <span>{dtMeta.shortLabel}</span>
                                      </span>
                                      {activeDt && <Check className="w-3 h-3" />}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          <span className={`font-mono text-[10px] tabular-nums ${ui.headerSubText}`}>
                            #{String(token.order).padStart(2, '0')}
                          </span>
                          {token.required && (
                            <span
                              title="Campo obligatorio"
                              className={`font-bold text-xs leading-none ${
                                previewTheme.isDark ? 'text-rose-400' : 'text-rose-600'
                              }`}
                            >
                              *
                            </span>
                          )}
                        </div>

                        {/* Quick Horizontal Move Left/Right directly on Header */}
                        <div
                          className={`flex items-center gap-0.5 transition-opacity ${
                            isSelected || isHovered ? 'opacity-100' : 'opacity-45'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={fieldIdx <= 0}
                            aria-label={`Mover columna ${token.label} antes`}
                            title="Mover columna a la izquierda"
                            onClick={(e) => {
                              e.stopPropagation();
                              onReorderFields(fieldIdx, fieldIdx - 1);
                            }}
                            className={`p-0.5 rounded disabled:opacity-25 cursor-pointer ${
                              previewTheme.isDark
                                ? 'text-slate-300 hover:bg-slate-700'
                                : 'text-slate-600 hover:bg-slate-200/80'
                            }`}
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={fieldIdx >= fields.length - 1}
                            aria-label={`Mover columna ${token.label} después`}
                            title="Mover columna a la derecha"
                            onClick={(e) => {
                              e.stopPropagation();
                              onReorderFields(fieldIdx, fieldIdx + 1);
                            }}
                            className={`p-0.5 rounded disabled:opacity-25 cursor-pointer ${
                              previewTheme.isDark
                                ? 'text-slate-300 hover:bg-slate-700'
                                : 'text-slate-600 hover:bg-slate-200/80'
                            }`}
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Column Label & Technical Name */}
                      <div className="min-w-0">
                        <div
                          title={token.label}
                          className={`font-semibold truncate leading-snug ${ui.headerText}`}
                        >
                          {token.label}
                        </div>
                        <div
                          title={token.technicalName}
                          className={`font-mono text-[10px] truncate ${ui.headerSubText}`}
                        >
                          {token.technicalName}
                        </div>
                      </div>

                      {/* Compact Technical Metadata Strip */}
                      <div
                        className={`flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums pt-0.5 border-t ${ui.rowBorder} ${ui.headerSubText}`}
                      >
                        <span>
                          {preview.mode === 'fixed-width'
                            ? `Pos ${token.startPosition}–${token.endPosition} (${token.width})`
                            : `${token.width} car.${
                                token.formatMask ? ` · ${token.formatMask}` : ''
                              }`}
                        </span>
                        {preview.availableSections.length > 1 && (
                          <span className={`text-[9px] truncate max-w-[70px] ${ui.headerSubText}`}>
                            {token.recordTypeCode || token.recordSection}
                          </span>
                        )}
                      </div>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {preview.rows.map((row, rowIdx) => {
              const filteredCells = row.cells.filter((c) =>
                visibleTokenIdSet.has(c.fieldId)
              );
              return (
                <tr
                  key={row.rowNumber}
                  className={rowIdx % 2 === 0 ? ui.rowEvenBg : ui.rowOddBg}
                >
                  <td
                    className={`sticky left-0 z-10 px-2 py-1.5 border-b border-r ${ui.rowBorder} ${ui.indexColBg} text-center font-mono text-[10px] ${ui.indexColText} tabular-nums select-none`}
                  >
                    {row.rowNumber}
                  </td>
                  {filteredCells.map((cell) => {
                    const token = visibleHeaderTokens.find(
                      (t) => t.fieldId === cell.fieldId
                    );
                    const isNumeric =
                      token?.dataType === 'Entero' || token?.dataType === 'Decimal';
                    const isColActive = activeHighlightId === cell.fieldId;
                    const displayVal =
                      preview.mode === 'fixed-width'
                        ? formatFixedDisplay(cell.formattedValue)
                        : cell.rawValue;

                    return (
                      <td
                        key={`${row.rowNumber}-${cell.fieldId}`}
                        onClick={() => setSelectedFieldId(cell.fieldId)}
                        onMouseEnter={() => setHoveredFieldId(cell.fieldId)}
                        onMouseLeave={() =>
                          setHoveredFieldId((prev) =>
                            prev === cell.fieldId ? null : prev
                          )
                        }
                        className={`px-2.5 py-1.5 border-b border-r ${ui.rowBorder} font-mono text-[11px] whitespace-nowrap cursor-pointer transition-colors ${
                          isNumeric
                            ? `text-right tabular-nums ${ui.cellNumericText}`
                            : `text-left ${ui.cellText}`
                        } ${
                          isColActive
                            ? `${ui.cellActiveBg} ${ui.cellActiveText} font-medium`
                            : ui.cellHoverBg
                        }`}
                      >
                        {displayVal}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  // Clean Raw Serialized Output Preview (Theme-aware with vivid delimiter highlights)
  const renderRawFilePreview = (isExpandedCanvas: boolean, isSplit = false) => {
    const ui = previewTheme.ui;

    if (fields.length === 0) {
      return (
        <div
          className={`flex-1 min-h-[160px] flex items-center justify-center p-6 text-xs ${ui.headerSubText} ${ui.rawBg}`}
        >
          Agregue columnas para previsualizar el archivo serializado.
        </div>
      );
    }

    return (
      <div
        data-testid="wizard-raw-file-preview"
        data-preview-theme={previewTheme.id}
        className={`flex-1 overflow-auto ${ui.rawBg} font-mono text-[11px] leading-[1.65] ${ui.rawText} ${
          isExpandedCanvas
            ? 'min-h-0'
            : isSplit
            ? 'max-h-[165px]'
            : 'max-h-[340px]'
        }`}
      >
        <div className="min-w-max py-2">
          {/* Positional Character Ruler for Fixed-Width */}
          {preview.mode === 'fixed-width' && preview.characterRuler && (
            <div
              className={`flex items-center px-3 pb-1.5 mb-1 border-b ${ui.rowBorder} ${ui.rawRulerText} select-none`}
            >
              <span
                className={`w-10 text-right pr-2.5 text-[10px] font-semibold ${ui.indexColText} shrink-0`}
              >
                POS
              </span>
              <span className="whitespace-pre text-[10px]">{preview.characterRuler}</span>
            </div>
          )}

          {/* Header Row Line */}
          {preview.includeHeader &&
            (preview.mode === 'delimited' || preview.mode === 'fixed-width') && (
              <div
                className={`flex items-center px-3 py-0.5 ${ui.rawHeaderBg} border-b ${ui.rowBorder} font-semibold ${ui.headerText}`}
              >
                <span
                  className={`w-10 text-right pr-2.5 text-[10px] ${ui.rawDelimiterText} select-none shrink-0`}
                >
                  ENC
                </span>
                <div className="whitespace-pre flex items-center">
                  {preview.headerTokens.map((token, idx) => {
                    const isColActive = activeHighlightId === token.fieldId;
                    return (
                      <React.Fragment key={token.fieldId}>
                        <button
                          type="button"
                          onClick={() => setSelectedFieldId(token.fieldId)}
                          onMouseEnter={() => setHoveredFieldId(token.fieldId)}
                          onMouseLeave={() => setHoveredFieldId(null)}
                          className={`rounded px-0.5 transition-colors cursor-pointer ${
                            isColActive
                              ? 'bg-[#1E4E8C] text-white'
                              : `${ui.headerText} ${ui.cellHoverBg}`
                          }`}
                        >
                          {preview.mode === 'fixed-width'
                            ? formatFixedDisplay(token.text)
                            : token.technicalName}
                        </button>
                        {idx < preview.headerTokens.length - 1 &&
                          preview.mode === 'delimited' && (
                            <span className={`${ui.rawDelimiterText} font-bold px-0.5 select-none`}>
                              {preview.delimiter === '\t' ? '⇥' : preview.delimiter}
                            </span>
                          )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            )}

          {/* Serialized Sample Rows */}
          {preview.rows.map((row, idx) => (
            <div
              key={row.rowNumber}
              className={`flex items-center px-3 py-0.5 ${
                idx % 2 === 0 ? ui.rawRowEvenBg : ui.rawRowOddBg
              }`}
            >
              <span
                className={`w-10 text-right pr-2.5 text-[10px] ${ui.rawRulerText} tabular-nums select-none shrink-0`}
              >
                {String(row.rowNumber).padStart(2, '0')}
              </span>

              {preview.mode === 'delimited' || preview.mode === 'fixed-width' ? (
                <div className="whitespace-pre flex items-center">
                  {row.cells.map((cell, cIdx) => {
                    const isColActive = activeHighlightId === cell.fieldId;
                    const displayVal =
                      preview.mode === 'fixed-width'
                        ? formatFixedDisplay(cell.formattedValue)
                        : cell.formattedValue;
                    return (
                      <React.Fragment key={`${row.rowNumber}-${cell.fieldId}`}>
                        <span
                          onClick={() => setSelectedFieldId(cell.fieldId)}
                          onMouseEnter={() => setHoveredFieldId(cell.fieldId)}
                          onMouseLeave={() => setHoveredFieldId(null)}
                          className={`rounded px-0.5 transition-colors cursor-pointer ${
                            isColActive
                              ? `${ui.cellActiveBg} ${ui.cellActiveText} font-semibold`
                              : `${ui.rawText} ${ui.cellHoverBg}`
                          }`}
                        >
                          {displayVal}
                        </span>
                        {cIdx < row.cells.length - 1 && preview.mode === 'delimited' && (
                          <span className={`${ui.rawDelimiterText} font-bold px-0.5 select-none`}>
                            {preview.delimiter === '\t' ? '⇥' : preview.delimiter}
                          </span>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              ) : (
                <span className={`whitespace-pre ${ui.rawText}`}>{row.serializedLine}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Preview Toolbar (View Mode Switcher + Section Tabs + Column Filter + Actions)
  const renderPreviewToolbar = (scope: 'inline' | 'expanded') => (
    <div className="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {scope === 'inline' && (
          <button
            type="button"
            onClick={() => setShowColumnsSidebar((prev) => !prev)}
            title={
              showColumnsSidebar
                ? 'Ocultar panel lateral de columnas para ver más columnas en la tabla'
                : 'Mostrar panel lateral de orden vertical de columnas'
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer whitespace-nowrap"
          >
            {showColumnsSidebar ? (
              <PanelLeftClose className="w-3.5 h-3.5 text-slate-600" />
            ) : (
              <PanelLeftOpen className="w-3.5 h-3.5 text-[#1E4E8C]" />
            )}
            <span className="hidden sm:inline">
              {showColumnsSidebar ? 'Ocultar' : `Lista (${fields.length})`}
            </span>
          </button>
        )}

        {/* View Switcher: Vista tabla (default!) | Archivo crudo | Dividida */}
        <div
          role="group"
          aria-label="Modo de visualización de la vista previa"
          className="inline-flex rounded border border-slate-300 bg-slate-50 overflow-hidden divide-x divide-slate-200"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'table'}
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              viewMode === 'table'
                ? 'bg-[#0F1F38] text-white'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Table2 className="w-3 h-3" />
            <span>Vista tabla</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'file'}
            onClick={() => setViewMode('file')}
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              viewMode === 'file'
                ? 'bg-[#0F1F38] text-white'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            <FileCode2 className="w-3 h-3" />
            <span>Archivo crudo</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'split'}
            onClick={() => setViewMode('split')}
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              viewMode === 'split'
                ? 'bg-[#0F1F38] text-white'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Columns3 className="w-3 h-3" />
            <span>Dividida</span>
          </button>
        </div>

        {/* Column Search Filter */}
        {fields.length > 0 && viewMode !== 'file' && (
          <div className="relative">
            <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Filtrar columnas en la vista previa"
              value={columnSearch}
              onChange={(e) => setColumnSearch(e.target.value)}
              placeholder="Buscar columna..."
              className="w-28 xl:w-32 border border-slate-200 rounded pl-6 pr-5 py-1 text-[11px] bg-slate-50/70 focus:bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#1E4E8C]"
            />
            {columnSearch && (
              <button
                type="button"
                aria-label="Limpiar búsqueda de columnas"
                onClick={() => setColumnSearch('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right Action Group */}
      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {preview.mode === 'fixed-width' && (
          <label className="inline-flex items-center gap-1 text-[10px] text-slate-600 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={showFixedSpaces}
              onChange={(e) => setShowFixedSpaces(e.target.checked)}
              className="rounded border-slate-300 text-[#1E4E8C]"
            />
            <span>Espacios (·)</span>
          </label>
        )}

        <select
          aria-label="Cantidad de filas de muestra en vista previa"
          title="Cantidad de filas de muestra"
          value={String(rowCountMode)}
          onChange={(e) => {
            const val = e.target.value;
            setRowCountMode(val === 'auto' ? 'auto' : (Number(val) as 15 | 20 | 25));
          }}
          className="border border-slate-300 rounded px-1.5 py-1 bg-white font-mono text-[10px] text-slate-700 focus:outline-none focus:border-[#1E4E8C] cursor-pointer"
        >
          <option value="auto">Auto ({autoSampleRows} filas)</option>
          <option value="15">15 filas</option>
          <option value="20">20 filas</option>
          <option value="25">25 filas</option>
        </select>

        {renderBackgroundThemeControl(scope)}
        {renderExportControl(scope)}

        <button
          type="button"
          disabled={fields.length === 0}
          onClick={handleCopyPreview}
          title="Copiar muestra al portapapeles"
          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
        >
          {copiedPreview ? (
            <>
              <Check className="w-3 h-3 text-emerald-600" />
              <span>Copiado</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copiar</span>
            </>
          )}
        </button>

        {scope === 'inline' ? (
          <button
            type="button"
            disabled={fields.length === 0}
            aria-label="Ampliar vista previa de la salida"
            onClick={() => setIsPreviewExpanded(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-[#0F1F38] disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <Maximize2 className="w-3 h-3 text-[#1E4E8C]" />
            <span>Ampliar</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsPreviewExpanded(false)}
            aria-label="Contraer vista previa ampliada"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0F1F38] hover:bg-[#1E4E8C] text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
          >
            <Minimize2 className="w-3 h-3" />
            <span>Contraer</span>
          </button>
        )}
      </div>
    </div>
  );

  // Multi-Section Record Tabs (Cabecera / Detalle / Cierre) when present
  const renderSectionFilterTabs = () => {
    if (preview.availableSections.length <= 1) return null;
    return (
      <div
        role="tablist"
        aria-label="Filtrar columnas por sección de registro"
        className="px-3.5 py-1.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5 text-[11px]"
      >
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mr-1">
          Sección:
        </span>
        <button
          type="button"
          role="tab"
          aria-selected={sectionFilter === 'ALL'}
          onClick={() => setSectionFilter('ALL')}
          className={`px-2 py-0.5 rounded font-medium cursor-pointer transition-colors ${
            sectionFilter === 'ALL'
              ? 'bg-[#0F1F38] text-white'
              : 'text-slate-700 hover:bg-slate-200/70'
          }`}
        >
          Todas ({fields.length})
        </button>
        {preview.availableSections.map((sec) => {
          const active = sectionFilter === sec.section;
          return (
            <button
              key={sec.section}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSectionFilter(sec.section)}
              className={`px-2 py-0.5 rounded font-medium cursor-pointer transition-colors ${
                active
                  ? 'bg-[#1E4E8C] text-white'
                  : 'text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              {sec.section}
              {sec.recordTypeCode ? ` [${sec.recordTypeCode}]` : ''} ({sec.count})
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-3" data-testid="wizard-graphical-structure-editor">
      {/* Top Power Query–inspired Output Settings Ribbon */}
      {renderFormatControlsBar(false)}

      {/* Main Responsive Workbench: Collapsible Vertical Organizer + Dominant Preview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        {/* LEFT SIDEBAR: Clean Collapsible Vertical Column Organizer */}
        {showColumnsSidebar && (
          <div className="lg:col-span-4 border border-slate-200 rounded-md bg-white overflow-hidden flex flex-col">
            <div className="px-3 py-2 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-slate-900 truncate">
                  Orden de columnas ({fields.length})
                </h3>
                <p className="text-[10px] text-slate-500">
                  Arrastre o haga clic para inspeccionar
                </p>
              </div>
              <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                {preview.summaryStats.requiredCount} oblig.
              </span>
            </div>

            {/* Compact Add Column Bar */}
            <form
              onSubmit={handleQuickAddSubmit}
              className="px-2.5 py-2 border-b border-slate-200 bg-slate-50/60 flex items-center gap-1.5"
            >
              <input
                type="text"
                aria-label="Nombre de nueva columna"
                value={quickLabel}
                onChange={(e) => setQuickLabel(e.target.value)}
                placeholder="Nueva columna..."
                className="flex-1 min-w-0 border border-slate-300 rounded px-2 py-1 text-[11px] bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1E4E8C]"
              />
              <select
                aria-label="Tipo de dato de nueva columna"
                value={quickDataType}
                onChange={(e) =>
                  setQuickDataType(e.target.value as StructureField['dataType'])
                }
                className="border border-slate-300 rounded px-1.5 py-1 text-[11px] bg-white text-slate-800 focus:outline-none focus:border-[#1E4E8C]"
              >
                {DATA_TYPE_OPTIONS.map((dt) => (
                  <option key={dt} value={dt}>
                    {dt}
                  </option>
                ))}
              </select>
              <label
                title="Marcar columna nueva como obligatoria"
                className="inline-flex items-center gap-0.5 text-[10px] text-slate-600 cursor-pointer shrink-0"
              >
                <input
                  type="checkbox"
                  checked={quickRequired}
                  onChange={(e) => setQuickRequired(e.target.checked)}
                  className="rounded border-slate-300 text-[#1E4E8C]"
                />
                <span>*</span>
              </label>
              <button
                type="submit"
                aria-label="Agregar columna"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0F1F38] hover:bg-[#1E4E8C] text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>Agregar</span>
              </button>
            </form>

            {/* Clean Vertical Draggable Column List */}
            <div
              ref={columnsPaneRef}
              data-testid="wizard-vertical-columns-list"
              className="flex-1 max-h-[340px] overflow-y-auto divide-y divide-slate-100"
            >
              {fields.length === 0 ? (
                <div className="p-6 text-center text-[11px] text-slate-500">
                  Sin columnas. Agregue una columna arriba.
                </div>
              ) : (
                fields.map((field, index) => {
                  const isSelected = selectedFieldId === field.id;
                  const isHovered = hoveredFieldId === field.id;
                  const isDraggingItem = dragIndex === index;
                  const showDropBefore =
                    dropTarget?.index === index && dropTarget.position === 'before';
                  const showDropAfter =
                    dropTarget?.index === index && dropTarget.position === 'after';
                  const typeMeta = getColumnTypeBadgeMeta(field.dataType);
                  const quality = evaluateColumnPreviewQuality(field, { isFixedWidth });

                  return (
                    <div
                      key={field.id}
                      data-field-card-id={field.id}
                      data-testid={`wizard-column-card-${index}`}
                      draggable
                      onDragStart={(e) => handleDragStart(e, index)}
                      onDragOver={(e) => handleDragOverCard(e, index)}
                      onDrop={(e) => handleDropOnCard(e, index)}
                      onDragEnd={handleDragEnd}
                      onMouseEnter={() => setHoveredFieldId(field.id)}
                      onMouseLeave={() =>
                        setHoveredFieldId((prev) => (prev === field.id ? null : prev))
                      }
                      onClick={() => setSelectedFieldId(field.id)}
                      className={`relative px-2.5 py-2 flex items-center gap-2 transition-colors cursor-pointer ${
                        isDraggingItem
                          ? 'opacity-45 bg-slate-50'
                          : isSelected
                          ? 'bg-[#EFF6FF] border-l-2 border-l-[#1E4E8C]'
                          : isHovered
                          ? 'bg-slate-50'
                          : 'bg-white'
                      }`}
                    >
                      {showDropBefore && (
                        <div className="absolute top-0 left-0 right-0 h-0.5 bg-[#1E4E8C]" />
                      )}
                      {showDropAfter && (
                        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1E4E8C]" />
                      )}

                      <span
                        title="Arrastrar para reordenar"
                        className="text-slate-400 hover:text-slate-600 cursor-grab active:cursor-grabbing shrink-0"
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </span>

                      <span className="font-mono text-[10px] font-semibold text-slate-400 tabular-nums w-4 shrink-0">
                        {String(index + 1).padStart(2, '0')}
                      </span>

                      <span className="px-1 py-0.5 rounded border border-slate-200 bg-slate-50 font-mono text-[9px] font-bold text-[#0F1F38] shrink-0">
                        {typeMeta.code}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-[11px] font-semibold text-slate-900 truncate">
                            {field.label}
                          </span>
                          {field.required && (
                            <span className="text-rose-600 font-bold text-[11px] shrink-0">
                              *
                            </span>
                          )}
                          <span
                            title={quality.reason}
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              quality.status === 'complete'
                                ? 'bg-emerald-500'
                                : quality.status === 'warning'
                                ? 'bg-rose-500'
                                : 'bg-amber-400'
                            }`}
                          />
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          {field.technicalName} · {field.length} car.
                          {preview.availableSections.length > 1
                            ? ` · ${field.recordSection}`
                            : ''}
                        </div>
                      </div>

                      {/* Compact Vertical Reorder & Delete */}
                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => onReorderFields(index, index - 1)}
                          aria-label={`Subir columna ${field.label}`}
                          title="Subir una posición"
                          className="p-0.5 rounded text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={index === fields.length - 1}
                          onClick={() => onReorderFields(index, index + 1)}
                          aria-label={`Bajar columna ${field.label}`}
                          title="Bajar una posición"
                          className="p-0.5 rounded text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={structureOrigin !== 'empty' && fields.length <= 1}
                          onClick={() => onDeleteField(field.id)}
                          aria-label={`Eliminar columna ${field.label}`}
                          title="Eliminar columna"
                          className="p-0.5 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-25 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* RIGHT DOMINANT WORKBENCH: Power Query–Inspired Interactive Preview */}
        <div
          data-testid="wizard-live-output-preview"
          data-preview-theme={previewTheme.id}
          className={`${
            showColumnsSidebar ? 'lg:col-span-8' : 'lg:col-span-12'
          } border border-slate-200 rounded-md ${previewTheme.ui.canvasBg} overflow-hidden flex flex-col`}
        >
          {renderPreviewToolbar('inline')}
          {renderSectionFilterTabs()}

          {/* Canvas Area: Table (default) | Raw File | Split */}
          {viewMode === 'table' && renderPowerQueryTableGrid(false)}
          {viewMode === 'file' && renderRawFilePreview(false, false)}
          {viewMode === 'split' && (
            <div className="flex flex-col divide-y divide-slate-200">
              <div className="max-h-[210px] overflow-hidden flex flex-col">
                {renderPowerQueryTableGrid(false)}
              </div>
              <div className="flex flex-col">
                <div
                  className={`px-3 py-1 ${previewTheme.ui.splitDividerBg} border-b ${previewTheme.ui.headerBorder} text-[10px] font-semibold uppercase tracking-wide ${previewTheme.ui.splitDividerText} flex items-center justify-between`}
                >
                  <span>Resultado serializado ({preview.separatorDisplayLabel})</span>
                  <span className="font-mono">{formatSettings.encoding}</span>
                </div>
                {renderRawFilePreview(false, true)}
              </div>
            </div>
          )}

          {/* Clean Status Footer (Power Query–style bottom bar) */}
          <div
            className={`px-3.5 py-2 ${previewTheme.ui.footerBg} border-t ${previewTheme.ui.footerBorder} flex flex-wrap items-center justify-between gap-2 text-[10px] ${previewTheme.ui.footerText}`}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span
                className={`font-mono tabular-nums font-semibold ${previewTheme.ui.footerStrongText}`}
              >
                {preview.summaryStats.fieldCount} columnas · {preview.rows.length} filas de muestra
              </span>
              <span className="opacity-35">|</span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                <span>{preview.summaryStats.completeColumnsCount} completas</span>
              </span>
              {preview.summaryStats.pendingOrWarningColumnsCount > 0 && (
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    previewTheme.isDark ? 'text-amber-300' : 'text-amber-800'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
                  <span>
                    {preview.summaryStats.pendingOrWarningColumnsCount} por revisar
                  </span>
                </span>
              )}
            </div>

            <span className={`font-mono tabular-nums ${previewTheme.ui.footerText}`}>
              {exportedLabel
                ? `Exportado: ${exportedLabel}`
                : preview.mode === 'fixed-width'
                ? `Ancho registro: ${preview.totalFixedWidth} car. · ${formatSettings.encoding}`
                : `${preview.separatorDisplayLabel} · ${formatSettings.encoding} · ${formatSettings.lineEnding}`}
            </span>
          </div>
        </div>
      </div>

      {/* SYNCHRONIZED COLUMN INSPECTOR (Opens cleanly whenever a column is selected) */}
      {selectedField && selectedFieldIndex >= 0 ? (
        <WizardColumnInspectorBar
          field={selectedField}
          fieldIndex={selectedFieldIndex}
          totalFields={fields.length}
          isFixedWidth={isFixedWidth}
          structureOrigin={structureOrigin}
          onUpdateField={onUpdateField}
          onReorderFields={onReorderFields}
          onDeleteField={onDeleteField}
          onClose={() => setSelectedFieldId(null)}
        />
      ) : (
        fields.length > 0 && (
          <div className="px-3.5 py-2 rounded-md border border-dashed border-slate-300 bg-slate-50/70 text-[11px] text-slate-600 flex items-center justify-between gap-2">
            <span>
              Haga clic en el encabezado de cualquier columna en la tabla (o en su icono de tipo{' '}
              <strong className="font-mono text-slate-800">ABC / 123 / FEC</strong>) para editar sus propiedades, máscara o posición. También puede arrastrar encabezados directamente para reordenar.
            </span>
            <button
              type="button"
              onClick={() => setSelectedFieldId(fields[0]?.id || null)}
              className="text-[#1E4E8C] font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Editar columna 1
            </button>
          </div>
        )
      )}

      {/* EXPANDED FULL-SCREEN POWER QUERY PREVIEW MODAL */}
      {isPreviewExpanded && (
        <div
          data-testid="wizard-expanded-preview-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Vista previa ampliada del formato de salida"
          className="fixed inset-0 z-[60] bg-slate-900/65 flex items-center justify-center p-3 sm:p-5"
        >
          <div className="bg-white border border-slate-300 rounded-lg shadow-2xl w-full max-w-[96vw] h-[90vh] flex flex-col overflow-hidden">
            {/* Expanded Header */}
            <div className="px-5 py-3 bg-[#0F1F38] text-white flex flex-wrap items-center justify-between gap-3 shrink-0 border-b border-slate-800">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h4 className="text-sm font-bold tracking-tight">
                    Vista previa ampliada — {outputName || 'Salida en configuración'}
                  </h4>
                  <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                    {outputCode} · {family} · {preview.summaryStats.fieldCount} columnas ·{' '}
                    {preview.rows.length} filas
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Reordene columnas, ajuste tipos y parámetros del archivo o exporte la muestra referenciada.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsPreviewExpanded(false)}
                aria-label="Cerrar vista ampliada"
                className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live Format Controls inside Expanded View */}
            <div className="p-3 bg-slate-100/70 border-b border-slate-200 shrink-0">
              {renderFormatControlsBar(true)}
            </div>

            {renderPreviewToolbar('expanded')}
            {renderSectionFilterTabs()}

            {/* Expanded Canvas Body */}
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {viewMode === 'table' && renderPowerQueryTableGrid(true)}
              {viewMode === 'file' && renderRawFilePreview(true, false)}
              {viewMode === 'split' && (
                <div className="flex-1 min-h-0 grid grid-rows-2 divide-y divide-slate-200 overflow-hidden">
                  <div className="min-h-0 flex flex-col overflow-hidden">
                    {renderPowerQueryTableGrid(true)}
                  </div>
                  <div className="min-h-0 flex flex-col overflow-hidden">
                    <div
                      className={`px-3.5 py-1 ${previewTheme.ui.splitDividerBg} border-b ${previewTheme.ui.headerBorder} text-[10px] font-semibold uppercase tracking-wide ${previewTheme.ui.splitDividerText} shrink-0`}
                    >
                      Resultado serializado ({preview.separatorDisplayLabel})
                    </div>
                    {renderRawFilePreview(true, true)}
                  </div>
                </div>
              )}
            </div>

            {/* Docked Column Inspector inside Expanded View when a column is selected */}
            {selectedField && selectedFieldIndex >= 0 && (
              <div className="p-3 bg-slate-50 border-t border-slate-200 shrink-0">
                <WizardColumnInspectorBar
                  field={selectedField}
                  fieldIndex={selectedFieldIndex}
                  totalFields={fields.length}
                  isFixedWidth={isFixedWidth}
                  structureOrigin={structureOrigin}
                  onUpdateField={onUpdateField}
                  onReorderFields={onReorderFields}
                  onDeleteField={onDeleteField}
                  onClose={() => setSelectedFieldId(null)}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
