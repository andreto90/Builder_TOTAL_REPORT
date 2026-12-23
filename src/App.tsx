/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  GitBranch,
  HelpCircle,
  Info,
  LayoutGrid,
  Link2,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Sliders,
  Terminal,
  X,
} from 'lucide-react';
import {
  ActiveModuleView,
  ConfiguratorProvider,
  useConfigurator,
} from './context/ConfiguratorContext';
import { UserRole } from './domain/types';
import { DashboardCatalogView } from './components/DashboardCatalogView';
import { OutputTypesCatalogView } from './components/OutputTypesCatalogView';
import { VisualOutputBuilderView } from './components/VisualOutputBuilderView';
import { AssociationsMatrixView } from './components/AssociationsMatrixView';
import { VersionGovernanceView } from './components/VersionGovernanceView';
import { TotaliaAssistantView } from './components/TotaliaAssistantView';
import { ExecutionSimulatorView } from './components/ExecutionSimulatorView';
import { HelpCenterView } from './components/HelpCenterView';
import { HelpTooltip } from './components/HelpTooltip';
import { SimplifiedOutputWizardModal } from './components/SimplifiedOutputWizardModal';
import { getCutoffDateForPeriod } from './domain/engine';
import { DRIVE_LOGO_FALLBACK_URL, TotalReportLogo } from './components/TotalReportLogo';

const NAV_ITEMS: {
  id: ActiveModuleView;
  stepNumber: string;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'dashboard',
    stepNumber: 'A',
    label: 'Salidas configuradas',
    shortDesc: 'Catálogo principal y creación',
    icon: LayoutGrid,
  },
  {
    id: 'output-types',
    stepNumber: 'B',
    label: 'Tipos de salida',
    shortDesc: 'CSV, TXT, XML, AVRO, XBRL, PDF, XLSX',
    icon: Database,
  },
  {
    id: 'builder',
    stepNumber: 'C',
    label: 'Diseñador de salidas',
    shortDesc: 'Asistente visual en 7 pasos',
    icon: Sliders,
  },
  {
    id: 'associations',
    stepNumber: 'D',
    label: 'Formatos y asociaciones',
    shortDesc: 'Formatos, transmisiones y canales',
    icon: Link2,
  },
  {
    id: 'governance',
    stepNumber: 'E',
    label: 'Versiones y publicación',
    shortDesc: 'Revisiones, aprobación y TOTALiA®',
    icon: GitBranch,
  },
  {
    id: 'simulator',
    stepNumber: 'F',
    label: 'Pruebas y generación',
    shortDesc: 'Simulación, validación y descarga',
    icon: Terminal,
  },
  {
    id: 'help',
    stepNumber: 'G',
    label: 'Ayuda',
    shortDesc: 'Manual funcional en PDF y Word',
    icon: HelpCircle,
  },
];

const EnterpriseWorkspaceShell: React.FC = () => {
  const {
    activeModule,
    setActiveModule,
    globalPeriod,
    setGlobalPeriod,
    globalEnvironment,
    setGlobalEnvironment,
    globalEntity,
    setGlobalEntity,
    activeUserRole,
    setActiveUserRole,
    lastSavedAt,
    bannerMessage,
    clearBanner,
    persistenceIssue,
    clearPersistenceIssue,
    exportCorruptPersistenceBackup,
    trimPersistedRunArtifacts,
    exportDomainJson,
    restoreBackupSnapshot,
    resetDemoData,
    totaliaSuggestions,
    configuredOutputs,
    outputTypes,
    receivingOrganisms,
    regulatoryFormats,
    transmissionTypes,
    associations,
    dataContracts,
    deliveryChannels,
    isWizardOpen,
    wizardSession,
    closeOutputWizard,
    handoffWizardToAdvancedBuilder,
    completeOutputWizard,
  } = useConfigurator();

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('total_report_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('total_report_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const pendingSuggestionsCount = totaliaSuggestions.filter(
    (s) => s.status === 'Pendiente de revisión'
  ).length;
  const reviewPendingOutputsCount = configuredOutputs.filter(
    (o) => o.status === 'En revisión' || o.status === 'Borrador'
  ).length;

  return (
    <div className="min-h-screen md:h-screen md:overflow-hidden flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Top Corporate Header */}
      <header className="bg-[#0F1F38] text-white border-b border-slate-800 px-4 py-2 flex flex-wrap items-center justify-between gap-3 shrink-0 z-40">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleSidebar}
            title={isSidebarCollapsed ? 'Expandir panel izquierdo' : 'Contraer panel izquierdo'}
            aria-label={isSidebarCollapsed ? 'Expandir panel izquierdo' : 'Contraer panel izquierdo'}
            className="hidden md:flex items-center justify-center w-8 h-8 rounded bg-[#172B4D] hover:bg-[#1E4E8C] border border-slate-700 text-slate-200 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            {isSidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>

          <div className="flex items-center gap-2.5">
            <TotalReportLogo className="w-10 h-10 object-contain shrink-0 drop-shadow-xs" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm tracking-tight">TÓTAL REPORT®</span>
                <span className="text-slate-400 text-xs">·</span>
                <span className="text-xs font-medium text-blue-200">
                  Configurador de Salidas y Entregas Regulatorias
                </span>
              </div>
              <div className="text-[11px] text-slate-300 hidden sm:block">
                Diseño guiado de archivos regulatorios, asociación a formatos y validación operativa
              </div>
            </div>
          </div>
        </div>

        {/* Operational Context Bar */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1 bg-[#172B4D] border border-slate-700 rounded px-2.5 py-1">
            <span className="text-[11px] text-slate-300">Periodo:</span>
            <select
              aria-label="Seleccionar Periodo Global"
              value={globalPeriod}
              onChange={(e) => setGlobalPeriod(e.target.value)}
              className="bg-transparent font-mono font-semibold text-white text-xs focus:outline-none cursor-pointer"
            >
              <optgroup label="Mensual" className="text-slate-900 font-sans">
                <option value="2026-10" className="text-slate-900">
                  2026-10 (Mensual · Corte 2026-10-31)
                </option>
                <option value="2026-11" className="text-slate-900">
                  2026-11 (Mensual · Corte 2026-11-30)
                </option>
                <option value="2026-12" className="text-slate-900">
                  2026-12 (Mensual · Corte 2026-12-31)
                </option>
              </optgroup>
              <optgroup label="Semanal / Bimestral / Trimestral / Semestral / Anual" className="text-slate-900 font-sans">
                <option value="2026-W48" className="text-slate-900">
                  2026-W48 (Semanal · Corte 2026-11-29)
                </option>
                <option value="2026-B6" className="text-slate-900">
                  2026-B6 (Bimestral Nov-Dic · Corte 2026-12-31)
                </option>
                <option value="2026-Q3" className="text-slate-900">
                  2026-Q3 (Trimestral Jul-Sep · Corte 2026-09-30)
                </option>
                <option value="2026-Q4" className="text-slate-900">
                  2026-Q4 (Trimestral Oct-Dic · Corte 2026-12-31)
                </option>
                <option value="2026-S2" className="text-slate-900">
                  2026-S2 (Semestral Jul-Dic · Corte 2026-12-31)
                </option>
                <option value="2026" className="text-slate-900">
                  2026 (Anual · Corte 2026-12-31)
                </option>
              </optgroup>
            </select>
            <HelpTooltip
              align="right"
              title="Periodo solicitado de evaluación y generación"
              description={`Define el periodo solicitado (${globalPeriod}, corte ${getCutoffDateForPeriod(globalPeriod)}) para resolver marcadores dinámicos ({periodo}) y verificar que el lote de origen seleccionado pertenezca exactamente a este periodo y entidad.`}
              consequence="Cambiar este selector NUNCA altera ni reescribe las fechas de corte ni los saldos de un lote existente. Si no existe un lote compatible para la entidad y el periodo seleccionados, se bloquea la conformidad de datos y la generación operativa hasta seleccionar o cargar un lote compatible."
            />
          </div>

          <div className="flex items-center gap-1 bg-[#172B4D] border border-slate-700 rounded px-2.5 py-1">
            <span className="text-[11px] text-slate-300">Ambiente:</span>
            <select
              aria-label="Seleccionar Ambiente Global"
              value={globalEnvironment}
              onChange={(e) => setGlobalEnvironment(e.target.value as 'QA' | 'Producción')}
              className="bg-transparent font-semibold text-white text-xs focus:outline-none cursor-pointer"
            >
              <option value="QA" className="text-slate-900">
                QA (Pruebas)
              </option>
              <option value="Producción" className="text-slate-900">
                Producción
              </option>
            </select>
            <HelpTooltip
              align="right"
              title="Ambiente operativo"
              description="Filtra y resuelve las asociaciones activas según el ambiente (QA o Producción) en las pantallas D (Formatos y asociaciones) y F (Pruebas y generación)."
              consequence="Una asociación activa en QA no se ejecuta en Producción a menos que exista una asociación activa para Producción."
            />
          </div>

          <div className="flex items-center gap-1 bg-[#172B4D] border border-slate-700 rounded px-2.5 py-1">
            <span className="text-[11px] text-slate-300">Entidad:</span>
            <select
              aria-label="Seleccionar Entidad Global"
              value={globalEntity}
              onChange={(e) => setGlobalEntity(e.target.value)}
              className="bg-transparent font-semibold text-white text-xs focus:outline-none cursor-pointer"
            >
              <option value="Entidad DEMO" className="text-slate-900">
                Entidad DEMO
              </option>
              <option value="Banco Supervisado CO" className="text-slate-900">
                Banco Supervisado CO
              </option>
              <option value="Financiera Regulada PE" className="text-slate-900">
                Financiera Regulada PE
              </option>
            </select>
            <HelpTooltip
              align="right"
              title="Entidad reportante"
              description="Identifica la entidad vigilada que genera el reporte. Reemplaza el marcador {entidad} en los nombres de archivo, cabeceras TXT/XML y contextos XBRL."
              example={`Con "${globalEntity}", el marcador {entidad} se resuelve como "${globalEntity.replace(/\s+/g, '_')}".`}
            />
          </div>

          <div className="flex items-center gap-1 bg-[#1E4E8C] border border-blue-400/30 rounded px-2.5 py-1">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-200 shrink-0" />
            <span className="text-[11px] text-blue-100">Perfil:</span>
            <select
              aria-label="Seleccionar Rol Activo"
              value={activeUserRole}
              onChange={(e) => setActiveUserRole(e.target.value as UserRole)}
              className="bg-transparent font-semibold text-white text-xs focus:outline-none cursor-pointer"
            >
              <option value="Implementador técnico / regulatorio" className="text-slate-900">
                Implementador técnico / regulatorio
              </option>
              <option value="Responsable del formato" className="text-slate-900">
                Responsable del formato
              </option>
              <option value="Aprobador / Gobierno" className="text-slate-900">
                Aprobador / Gobierno
              </option>
              <option value="Administrador de ambiente" className="text-slate-900">
                Administrador de ambiente
              </option>
              <option value="Operador de reporte" className="text-slate-900">
                Operador de reporte
              </option>
            </select>
            <HelpTooltip
              align="right"
              title="Perfil y atribuciones del usuario"
              description="Registra el responsable en la bitácora de auditoría y controla qué acciones de gobierno están habilitadas (por ejemplo: Aprobar y Publicar requieren perfil de Aprobador/Gobierno o Implementador; Instalar/Activar en ambiente corresponden al Administrador de ambiente)."
            />
          </div>
        </div>
      </header>

      {/* Main Layout Container: Static/Collapsible Left Sidebar + Scrollable Right Content Area */}
      <div className="flex-1 flex flex-col md:flex-row md:min-h-0 md:overflow-hidden">
        {/* Left Navigation Sidebar */}
        <aside
          className={`w-full ${
            isSidebarCollapsed ? 'md:w-16' : 'md:w-64'
          } bg-[#12233D] text-slate-200 shrink-0 flex flex-col justify-between border-r border-slate-800 md:h-full md:overflow-y-auto transition-all duration-200 select-none`}
        >
          <div className="p-2.5">
            <div
              className={`flex items-center ${
                isSidebarCollapsed ? 'justify-center' : 'justify-between'
              } px-1.5 py-1.5`}
            >
              {!isSidebarCollapsed && (
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Módulos Principales
                </div>
              )}
              <button
                type="button"
                onClick={toggleSidebar}
                title={isSidebarCollapsed ? 'Expandir menú lateral' : 'Colapsar menú lateral'}
                aria-label={isSidebarCollapsed ? 'Expandir menú lateral' : 'Colapsar menú lateral'}
                className="hidden md:flex items-center gap-1 px-1.5 py-1 rounded text-[10px] font-semibold text-slate-300 hover:text-white hover:bg-[#193052] transition-colors cursor-pointer"
              >
                {isSidebarCollapsed ? (
                  <ChevronRight className="w-4 h-4" />
                ) : (
                  <>
                    <span>Colapsar</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>

            <nav className="space-y-1 mt-1" aria-label="Módulos del Configurador">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive =
                  activeModule === item.id ||
                  (item.id === 'governance' && activeModule === 'totalia');
                const badgeVal =
                  item.id === 'governance' &&
                  reviewPendingOutputsCount + pendingSuggestionsCount > 0
                    ? String(reviewPendingOutputsCount + pendingSuggestionsCount)
                    : undefined;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveModule(item.id)}
                    title={
                      isSidebarCollapsed
                        ? `${item.stepNumber}. ${item.label} — ${item.shortDesc}`
                        : undefined
                    }
                    className={`w-full rounded transition-colors flex ${
                      isSidebarCollapsed
                        ? 'flex-col items-center justify-center px-1.5 py-2.5 gap-1 relative'
                        : 'text-left px-2.5 py-2.5 items-start gap-2.5'
                    } cursor-pointer ${
                      isActive
                        ? 'bg-[#1E4E8C] text-white font-semibold shadow-xs'
                        : 'text-slate-300 hover:bg-[#193052] hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0 mt-0.5" />
                    {isSidebarCollapsed ? (
                      <>
                        <span className="text-[10px] font-mono font-bold leading-none">
                          {item.stepNumber}
                        </span>
                        {badgeVal && (
                          <span
                            title="Elementos pendientes de revisión o sugerencias TOTALiA®"
                            className="absolute top-1 right-1 px-1 py-0.2 rounded-full text-[9px] font-mono font-bold bg-amber-400 text-slate-950 tabular-nums"
                          >
                            {badgeVal}
                          </span>
                        )}
                      </>
                    ) : (
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs leading-tight">
                            {item.stepNumber}. {item.label}
                          </span>
                          {badgeVal && (
                            <span
                              title="Elementos pendientes de revisión o sugerencias TOTALiA®"
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-400 text-slate-950 tabular-nums shrink-0"
                            >
                              {badgeVal}
                            </span>
                          )}
                        </div>
                        <div
                          className={`text-[11px] leading-snug mt-0.5 ${
                            isActive ? 'text-blue-100' : 'text-slate-400'
                          }`}
                        >
                          {item.shortDesc}
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Sidebar Footer */}
          <div className="p-3 border-t border-slate-800 bg-[#0C182B] text-[11px]">
            {isSidebarCollapsed ? (
              <div className="flex flex-col items-center gap-1.5">
                <img
                  src="/logo-total-report.png"
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (target.src !== DRIVE_LOGO_FALLBACK_URL) {
                      target.src = DRIVE_LOGO_FALLBACK_URL;
                    }
                  }}
                  alt="TÓTAL REPORT®"
                  title={`TÓTAL REPORT® · Guardado en navegador: ${lastSavedAt}`}
                  className="w-6 h-6 object-contain"
                />
                <HelpTooltip
                  align="left"
                  title="Persistencia local en navegador"
                  description="Todos los cambios realizados en salidas, revisiones, asociaciones y corridas se guardan automáticamente en el almacenamiento local del navegador (localStorage). Desde la pantalla A puede exportar un respaldo JSON o restaurar los datos iniciales de demostración."
                />
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <img
                      src="/logo-total-report.png"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (target.src !== DRIVE_LOGO_FALLBACK_URL) {
                          target.src = DRIVE_LOGO_FALLBACK_URL;
                        }
                      }}
                      alt="TÓTAL REPORT®"
                      className="w-5 h-5 object-contain shrink-0"
                    />
                    <span>TÓTAL REPORT®</span>
                  </div>
                  <HelpTooltip
                    align="left"
                    title="Persistencia local en navegador"
                    description="Todos los cambios realizados en salidas, revisiones, asociaciones y corridas se guardan automáticamente en el almacenamiento local del navegador (localStorage). Desde la pantalla A puede exportar un respaldo JSON o restaurar los datos iniciales de demostración."
                  />
                </div>
                <div className="text-[10px] text-emerald-300 font-mono mt-1">
                  Guardado en navegador: {lastSavedAt}
                </div>
              </>
            )}
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 md:h-full p-4 lg:p-6 space-y-4 overflow-y-auto">
          {/* Storage Persistence Health & Recovery Banner */}
          {persistenceIssue && (
            <div
              role="alert"
              className={`p-3.5 rounded-md border text-xs space-y-2 ${
                persistenceIssue.severity === 'error'
                  ? 'bg-rose-50 border-rose-300 text-rose-950'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
                  <div>
                    <div className="font-bold">{persistenceIssue.title}</div>
                    <p className="mt-0.5">{persistenceIssue.message}</p>
                  </div>
                </div>
                {!persistenceIssue.blocksAutoOverwrite && (
                  <button
                    type="button"
                    onClick={clearPersistenceIssue}
                    className="text-slate-600 hover:text-slate-900 font-bold cursor-pointer"
                    aria-label="Cerrar alerta de almacenamiento"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {persistenceIssue.kind === 'CORRUPT_JSON' && (
                  <button
                    type="button"
                    onClick={() => {
                      const raw = exportCorruptPersistenceBackup();
                      if (!raw) return;
                      const blob = new Blob([raw], { type: 'application/json;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `respaldo_crudo_localstorage_${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-2.5 py-1 rounded bg-white border border-rose-300 text-rose-900 font-semibold hover:bg-rose-100 cursor-pointer"
                  >
                    Exportar respaldo crudo
                  </button>
                )}
                {persistenceIssue.kind === 'CORRUPT_JSON' && persistenceIssue.legacyBackupAvailable && (
                  <button
                    type="button"
                    onClick={restoreBackupSnapshot}
                    className="px-2.5 py-1 rounded bg-[#1E4E8C] text-white font-semibold hover:bg-[#163A69] cursor-pointer"
                  >
                    Restaurar respaldo previo (v14)
                  </button>
                )}
                {persistenceIssue.kind === 'QUOTA_EXCEEDED' && (
                  <>
                    <button
                      type="button"
                      onClick={trimPersistedRunArtifacts}
                      className="px-2.5 py-1 rounded bg-amber-800 text-white font-semibold hover:bg-amber-900 cursor-pointer"
                    >
                      Liberar caché de archivos generados
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const raw = exportDomainJson();
                        const blob = new Blob([raw], { type: 'application/json;charset=utf-8' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `respaldo_configurador_${new Date().toISOString().slice(0, 10)}.json`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="px-2.5 py-1 rounded bg-white border border-amber-400 text-amber-950 font-semibold hover:bg-amber-100 cursor-pointer"
                    >
                      Exportar respaldo JSON
                    </button>
                  </>
                )}
                {persistenceIssue.kind === 'CORRUPT_JSON' && (
                  <button
                    type="button"
                    onClick={resetDemoData}
                    className="px-2.5 py-1 rounded bg-rose-700 text-white font-semibold hover:bg-rose-800 cursor-pointer"
                  >
                    Restablecer datos demo y desbloquear guardado
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Notification Banner */}
          {bannerMessage && (
            <div
              role="status"
              className={`p-3 rounded-md border flex items-center justify-between gap-3 text-xs font-medium ${
                bannerMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  : bannerMessage.type === 'error'
                  ? 'bg-rose-50 border-rose-300 text-rose-950'
                  : bannerMessage.type === 'warning'
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-blue-50 border-blue-300 text-blue-950'
              }`}
            >
              <div className="flex items-center gap-2">
                {bannerMessage.type === 'success' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                )}
                {bannerMessage.type === 'error' && (
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                )}
                {bannerMessage.type === 'warning' && (
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                )}
                {bannerMessage.type === 'info' && (
                  <Info className="w-4 h-4 text-blue-700 shrink-0" />
                )}
                <span>{bannerMessage.text}</span>
              </div>
              <button
                type="button"
                onClick={clearBanner}
                className="p-1 rounded hover:bg-black/5 text-current cursor-pointer"
                aria-label="Cerrar notificación"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Render Active Module */}
          {activeModule === 'dashboard' && <DashboardCatalogView />}
          {activeModule === 'output-types' && <OutputTypesCatalogView />}
          {activeModule === 'builder' && <VisualOutputBuilderView />}
          {activeModule === 'associations' && <AssociationsMatrixView />}
          {activeModule === 'governance' && <VersionGovernanceView />}
          {activeModule === 'totalia' && <TotaliaAssistantView />}
          {activeModule === 'simulator' && <ExecutionSimulatorView />}
          {activeModule === 'help' && <HelpCenterView />}
        </main>
      </div>

      {/* Global Output Configuration Wizard (preserves session across Opciones Avanzadas round-trips) */}
      <SimplifiedOutputWizardModal
        isOpen={isWizardOpen}
        onClose={() => closeOutputWizard({ keepSession: false })}
        resumeSession={wizardSession}
        outputTypes={outputTypes}
        receivingOrganisms={receivingOrganisms}
        regulatoryFormats={regulatoryFormats}
        transmissionTypes={transmissionTypes}
        existingAssociations={associations}
        existingCodes={configuredOutputs
          .filter((o) => !wizardSession?.draftOutputId || o.id !== wizardSession.draftOutputId)
          .map((o) => o.code)}
        responsibleUser={activeUserRole}
        globalEntity={globalEntity}
        globalPeriod={globalPeriod}
        globalEnvironment={globalEnvironment}
        defaultContractId={dataContracts[0]?.id}
        defaultChannelId={deliveryChannels[0]?.id}
        defaultContractName={dataContracts[0]?.name}
        defaultChannelName={
          deliveryChannels[0]
            ? `${deliveryChannels[0].name} (${deliveryChannels[0].protocol})`
            : undefined
        }
        onOpenAdvancedOptions={(draft, snapshot, targetStep) =>
          handoffWizardToAdvancedBuilder(draft, snapshot, targetStep)
        }
        onCreateOutput={completeOutputWizard}
      />
    </div>
  );
};

export default function App() {
  return (
    <ConfiguratorProvider>
      <EnterpriseWorkspaceShell />
    </ConfiguratorProvider>
  );
}
