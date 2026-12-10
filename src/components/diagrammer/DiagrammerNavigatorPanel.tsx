import React, { useMemo, useState } from 'react';
import {
  Database,
  FolderTree,
  GripVertical,
  Layers,
  Lock,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import type { ConfiguredOutput, StructureField, TechnicalFamily } from '../../domain/types';
import type { NormalizedSectionGroup } from '../../domain/normativeNormalization';
import type { DiagrammerLibraryField } from '../../domain/visualDiagrammerEngine';

export interface DragPayload {
  kind: 'field' | 'library';
  fieldId?: string;
  libraryItem?: DiagrammerLibraryField;
  sourceSection?: StructureField['recordSection'];
  label: string;
}

interface DiagrammerNavigatorPanelProps {
  output: ConfiguredOutput;
  family: TechnicalFamily;
  sectionGroups: NormalizedSectionGroup[];
  allowedSections: StructureField['recordSection'][];
  selectedFieldId: string | null;
  activeSectionFilter: StructureField['recordSection'] | 'ALL';
  libraryFields: DiagrammerLibraryField[];
  readOnly: boolean;
  onSelectSection: (section: StructureField['recordSection'] | 'ALL') => void;
  onSelectField: (fieldId: string) => void;
  onStartDrag: (payload: DragPayload) => void;
  onEndDrag: () => void;
  onInsertLibraryField: (
    item: DiagrammerLibraryField,
    targetSection: StructureField['recordSection']
  ) => void;
}

export const DiagrammerNavigatorPanel: React.FC<DiagrammerNavigatorPanelProps> = ({
  output,
  family,
  sectionGroups,
  allowedSections,
  selectedFieldId,
  activeSectionFilter,
  libraryFields,
  readOnly,
  onSelectSection,
  onSelectField,
  onStartDrag,
  onEndDrag,
  onInsertLibraryField,
}) => {
  const [navTab, setNavTab] = useState<'estructura' | 'biblioteca'>('estructura');
  const [libraryQuery, setLibraryQuery] = useState<string>('');
  const [insertSection, setInsertSection] = useState<StructureField['recordSection']>(
    allowedSections.includes('Detalle') ? 'Detalle' : allowedSections[0] || 'Detalle'
  );

  const filteredLibrary = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    if (!q) return libraryFields;
    return libraryFields.filter(
      (item) =>
        item.technicalName.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.dataType.toLowerCase().includes(q)
    );
  }, [libraryFields, libraryQuery]);

  const effectiveInsertSection = allowedSections.includes(insertSection)
    ? insertSection
    : allowedSections[0] || 'Detalle';

  return (
    <aside
      aria-label="Navegador estructural"
      data-testid="diagrammer-navigator"
      className="flex flex-col h-full bg-white border-r border-slate-200 min-w-0 overflow-hidden"
    >
      {/* Output Identity Header */}
      <div className="px-3.5 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Salida configurada
        </div>
        <div className="mt-0.5 text-xs font-bold text-[#0F1F38] truncate" title={output.name}>
          {output.code} · {output.name}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 tabular-nums">
          <span className="font-mono font-semibold text-[#1E4E8C]">v{output.version}</span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-slate-800">{family}</span>
          <span aria-hidden="true">·</span>
          <span>{output.status}</span>
        </div>
      </div>

      {/* Mode Switcher: Jerarquía vs Biblioteca */}
      <div className="grid grid-cols-2 border-b border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => setNavTab('estructura')}
          data-testid="nav-tab-estructura"
          className={`flex items-center justify-center gap-1.5 py-2 text-[11px] font-semibold transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
            navTab === 'estructura'
              ? 'border-[#1E4E8C] text-[#1E4E8C] bg-blue-50/40'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <FolderTree className="w-3.5 h-3.5 shrink-0" />
          <span>Jerarquía ({output.fields.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setNavTab('biblioteca')}
          data-testid="nav-tab-biblioteca"
          className={`flex items-center justify-center gap-1.5 py-2 text-[11px] font-semibold transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
            navTab === 'biblioteca'
              ? 'border-[#1E4E8C] text-[#1E4E8C] bg-blue-50/40'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Database className="w-3.5 h-3.5 shrink-0" />
          <span>Biblioteca ({libraryFields.length})</span>
        </button>
      </div>

      {navTab === 'estructura' ? (
        <div className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-3">
          {/* Quick filter: All sections */}
          <button
            type="button"
            onClick={() => onSelectSection('ALL')}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left text-xs transition-colors cursor-pointer ${
              activeSectionFilter === 'ALL'
                ? 'bg-[#0F1F38] text-white font-semibold'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span className="flex items-center gap-1.5 truncate">
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Todas las secciones</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums opacity-85">
              {output.fields.length}
            </span>
          </button>

          {/* Sections & Record Types Tree */}
          <div className="space-y-2.5">
            {allowedSections.map((secName) => {
              const matchingGroup = sectionGroups.find(
                (g) => g.section.recordSection === secName
              );
              const fields = matchingGroup?.fields || [];
              const isSelectedSection = activeSectionFilter === secName;

              return (
                <div key={secName} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => onSelectSection(isSelectedSection ? 'ALL' : secName)}
                    data-testid={`nav-section-${secName}`}
                    className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-left text-[11px] font-bold uppercase tracking-wide transition-colors cursor-pointer ${
                      isSelectedSection
                        ? 'bg-blue-50 text-[#1E4E8C]'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="truncate">
                      {matchingGroup?.section.name || secName}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-slate-500">
                      {fields.length}
                    </span>
                  </button>

                  {fields.length > 0 ? (
                    <ul className="pl-2 border-l border-slate-200 ml-2 space-y-0.5">
                      {fields.map((field) => {
                        const isSelected = field.id === selectedFieldId;
                        const isProtected = field.protectionClass === 'Normativa protegida';
                        return (
                          <li key={field.id}>
                            <button
                              type="button"
                              onClick={() => onSelectField(field.id)}
                              className={`w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded text-left text-[11px] transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-50 text-[#1E4E8C] font-semibold'
                                  : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                                  {String(field.order).padStart(2, '0')}
                                </span>
                                <span className="font-mono truncate">
                                  {field.technicalName}
                                </span>
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                {field.required && (
                                  <span
                                    title="Campo obligatorio"
                                    className="text-[10px] font-bold text-rose-600"
                                  >
                                    *
                                  </span>
                                )}
                                {isProtected && (
                                  <Lock
                                    aria-label="Normativa protegida"
                                    className="w-3 h-3 text-slate-400"
                                  />
                                )}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="pl-4 text-[11px] text-slate-400 italic">
                      Sin campos asignados
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="p-2.5 border-b border-slate-200 space-y-2 bg-slate-50/40">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={libraryQuery}
                onChange={(e) => setLibraryQuery(e.target.value)}
                placeholder="Buscar campo en biblioteca..."
                aria-label="Buscar campo en biblioteca"
                className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#1E4E8C]"
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <label htmlFor="lib-target-sec" className="text-slate-600 font-medium shrink-0">
                Insertar en:
              </label>
              <select
                id="lib-target-sec"
                value={effectiveInsertSection}
                onChange={(e) =>
                  setInsertSection(e.target.value as StructureField['recordSection'])
                }
                disabled={readOnly}
                className="flex-1 min-w-0 border border-slate-200 rounded px-2 py-1 text-[11px] font-semibold bg-white text-slate-800 focus:outline-none focus:border-[#1E4E8C]"
              >
                {allowedSections.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Arrastre cualquier campo al lienzo o use <span className="font-semibold">+</span>{' '}
              para insertarlo con teclado.
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {filteredLibrary.length === 0 ? (
              <div className="py-8 px-3 text-center text-xs text-slate-500">
                No se encontraron campos en la biblioteca para &ldquo;{libraryQuery}&rdquo;.
              </div>
            ) : (
              filteredLibrary.map((item) => (
                <div
                  key={item.id}
                  draggable={!readOnly}
                  data-testid={`library-item-${item.technicalName}`}
                  onDragStart={(e) => {
                    if (readOnly) {
                      e.preventDefault();
                      return;
                    }
                    const payload: DragPayload = {
                      kind: 'library',
                      libraryItem: item,
                      label: `${item.technicalName} (${item.dataType})`,
                    };
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData(
                      'application/x-totalreport-diagrammer',
                      JSON.stringify(payload)
                    );
                    e.dataTransfer.setData('text/plain', item.technicalName);
                    onStartDrag(payload);
                  }}
                  onDragEnd={onEndDrag}
                  className={`group flex items-start justify-between gap-2 p-2 rounded border border-slate-200 bg-white transition-colors ${
                    readOnly
                      ? 'opacity-60 cursor-not-allowed'
                      : 'hover:border-[#1E4E8C] hover:bg-blue-50/30 cursor-grab active:cursor-grabbing'
                  }`}
                >
                  <div className="flex items-start gap-1.5 min-w-0">
                    <GripVertical className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] font-bold text-[#0F1F38] truncate">
                        {item.technicalName}
                      </div>
                      <div className="text-[11px] text-slate-600 truncate">{item.label}</div>
                      <div className="mt-0.5 text-[10px] text-slate-500 tabular-nums flex items-center gap-1.5">
                        <span>{item.dataType}</span>
                        <span>·</span>
                        <span>Lon {item.length}</span>
                        <span>·</span>
                        <span className="truncate">
                          {item.sourceKind === 'Contrato de datos' ? (
                            'Contrato'
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[#1E4E8C]">
                              <Sparkles className="w-2.5 h-2.5" />
                              Plantilla
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      title={`Insertar ${item.technicalName} en ${effectiveInsertSection}`}
                      aria-label={`Insertar ${item.technicalName} en ${effectiveInsertSection}`}
                      data-testid={`library-insert-${item.technicalName}`}
                      onClick={() => onInsertLibraryField(item, effectiveInsertSection)}
                      className="shrink-0 p-1 rounded border border-slate-200 text-[#1E4E8C] hover:bg-[#1E4E8C] hover:text-white transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
