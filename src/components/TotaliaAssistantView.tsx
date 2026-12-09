import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  FileDiff,
  FileText,
  Upload,
  X,
} from 'lucide-react';
import { useConfigurator } from '../context/ConfiguratorContext';
import { applyAcceptedNormativeDiffToRevision } from '../domain/annexInterpreterTypes';
import { classifyIntegrityHash } from '../domain/cryptoIntegrity';
import { HelpTooltip } from './HelpTooltip';
import {
  NormativeAnnexImportPanel,
  ScenarioANewNormConfirmPayload,
  ScenarioBUpdateRevisionConfirmPayload,
} from './NormativeAnnexImportPanel';
import { TotalReportLogo } from './TotalReportLogo';

export const TotaliaAssistantView: React.FC = () => {
  const {
    totaliaSuggestions,
    normativeSources,
    configuredOutputs,
    outputTypes,
    regulatoryFormats,
    receivingOrganisms,
    associations,
    deliveryChannels,
    activeUserRole,
    decideTotaliaSuggestion,
    registerNormativeSourceDoc,
    addReceivingOrganism,
    createRegulatoryFormat,
    editRegulatoryFormat,
    saveConfiguredOutput,
    createNewRevisionFromOutput,
    deriveVariantFromOutput,
    duplicateOutputIndependently,
    openOutputInBuilder,
    openAssociationForOutput,
    notify,
  } = useConfigurator();

  const [showAnnexPanel, setShowAnnexPanel] = useState<boolean>(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const handleConfirmScenarioA = (payload: ScenarioANewNormConfirmPayload) => {
    const registeredDoc = registerNormativeSourceDoc(payload.normativeSourceDoc);
    const registeredComplementaryDoc = payload.applied.complementarySourceDoc
      ? registerNormativeSourceDoc(payload.applied.complementarySourceDoc)
      : undefined;
    if (payload.newOrganismToRegister) {
      addReceivingOrganism(payload.newOrganismToRegister);
    }
    if (payload.newFormatToRegister) {
      createRegulatoryFormat(payload.newFormatToRegister);
    }

    const combinedSourceIds = Array.from(
      new Set([
        ...(payload.applied.draft.sourceDocIds || []),
        registeredDoc.id,
        ...(registeredComplementaryDoc ? [registeredComplementaryDoc.id] : []),
      ])
    );

    const draftOutput = {
      ...payload.applied.draft,
      status: 'Borrador' as const,
      sourceDocIds: combinedSourceIds,
      fields: payload.applied.draft.fields.map((f) => ({
        ...f,
        sourceDocId: f.sourceDocId || registeredDoc.id,
      })),
      validationRules: payload.applied.draft.validationRules.map((r) => ({
        ...r,
        sourceDocId: r.sourceDocId || registeredDoc.id,
      })),
    };

    saveConfiguredOutput(draftOutput, true);
    setShowAnnexPanel(false);

    const registeredParts: string[] = [`Documento ${registeredDoc.id}`];
    if (registeredComplementaryDoc) {
      registeredParts.push(`Complemento ${registeredComplementaryDoc.id}`);
    }
    if (payload.newOrganismToRegister) {
      registeredParts.push(`Organismo "${payload.newOrganismToRegister.name}"`);
    }
    if (payload.newFormatToRegister) {
      registeredParts.push(
        `Formato "${payload.newFormatToRegister.code || payload.newFormatToRegister.name}"`
      );
    }
    registeredParts.push(`Salida Borrador ${draftOutput.code} v${draftOutput.version}`);

    notify(
      'success',
      `Incorporación normativa confirmada en Borrador: ${registeredParts.join(' · ')}. Continúe la revisión en el Diseñador.`
    );
    openOutputInBuilder(draftOutput.id, 1);
  };

  const handleConfirmScenarioB = (payload: ScenarioBUpdateRevisionConfirmPayload) => {
    const registeredDoc = registerNormativeSourceDoc(payload.normativeSourceDoc);
    if (payload.formatToVersionUpdate) {
      editRegulatoryFormat(
        payload.formatToVersionUpdate.updatedFormat,
        true,
        payload.formatToVersionUpdate.changeSummary
      );
    }

    const createdRevision = createNewRevisionFromOutput(
      payload.targetOutput.id,
      `Actualización normativa desde "${payload.interpretation.sourceFileName}" (${payload.acceptedDiffIds.length} cambio(s) aceptados por ${activeUserRole}).`
    );

    if (!createdRevision) {
      notify(
        'error',
        `No se pudo crear la revisión en Borrador a partir de ${payload.targetOutput.code}.`
      );
      return;
    }

    const { updatedRevision, appliedCount } = applyAcceptedNormativeDiffToRevision({
      baseRevisionDraft: createdRevision,
      interpretation: payload.interpretation,
      comparison: payload.comparison,
      acceptedDiffIds: payload.acceptedDiffIds,
      normativeSourceDoc: registeredDoc,
      outputTypes,
      deliveryChannels,
      fieldOverrides: payload.fieldOverrides,
      validationOverrides: payload.validationOverrides,
    });

    saveConfiguredOutput(updatedRevision, true);
    setShowAnnexPanel(false);

    notify(
      'success',
      `Revisión ${updatedRevision.code} v${updatedRevision.version} creada en Borrador con ${appliedCount} cambio(s) aceptado(s) desde ${registeredDoc.id}. La versión v${payload.targetOutput.version} y sus asociaciones activas permanecen intactas.`
    );
    openOutputInBuilder(updatedRevision.id, 2);
  };

  const handleReuseExistingFromAnnex = (
    targetOutput: (typeof configuredOutputs)[number],
    action: 'use_existing' | 'associate_by_reference' | 'derive_variant' | 'duplicate_independent',
    normativeSourceDoc?: (typeof normativeSources)[number]
  ) => {
    const registeredDoc = normativeSourceDoc
      ? registerNormativeSourceDoc(normativeSourceDoc)
      : undefined;
    setShowAnnexPanel(false);

    if (action === 'use_existing') {
      notify(
        'info',
        `Se eligió reutilizar la configuración existente ${targetOutput.code} v${targetOutput.version} sin crear duplicados.`
      );
      openOutputInBuilder(targetOutput.id, 1);
      return;
    }

    if (action === 'associate_by_reference') {
      notify(
        'info',
        `Abriendo asociación por referencia para compartir ${targetOutput.code} v${targetOutput.version} sin duplicar estructura.`
      );
      openAssociationForOutput(targetOutput.id);
      return;
    }

    if (action === 'derive_variant') {
      const varCode = `${targetOutput.code}-VAR-${Date.now().toString(36).slice(-2).toUpperCase()}`;
      const created = deriveVariantFromOutput(
        targetOutput.id,
        varCode,
        `${targetOutput.name} (Variante desde anexo)`
      );
      if (created && registeredDoc) {
        saveConfiguredOutput(
          {
            ...created,
            sourceDocIds: Array.from(new Set([...(created.sourceDocIds || []), registeredDoc.id])),
          },
          true
        );
      }
      if (created) openOutputInBuilder(created.id, 1);
      return;
    }

    const copyCode = `${targetOutput.code}-COPIA-${Date.now().toString(36).slice(-2).toUpperCase()}`;
    const copy = duplicateOutputIndependently(
      targetOutput.id,
      copyCode,
      `${targetOutput.name} (Copia independiente)`
    );
    if (copy && registeredDoc) {
      saveConfiguredOutput(
        {
          ...copy,
          sourceDocIds: Array.from(new Set([...(copy.sourceDocIds || []), registeredDoc.id])),
        },
        true
      );
    }
    if (copy) openOutputInBuilder(copy.id, 1);
  };

  const filteredSuggestions = useMemo(() => {
    return totaliaSuggestions.filter((s) => {
      if (categoryFilter !== 'ALL' && s.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      return true;
    });
  }, [totaliaSuggestions, categoryFilter, statusFilter]);

  const pendingCount = totaliaSuggestions.filter(
    (s) => s.status === 'Pendiente de revisión'
  ).length;
  const acceptedCount = totaliaSuggestions.filter(
    (s) => s.status === 'Aceptada en borrador'
  ).length;

  return (
    <div className="space-y-5 tr-animate-enter">
      {/* Executive Corporate Hero Banner */}
      <div className="bg-gradient-to-r from-[#0F1F38] via-[#13294B] to-[#173562] text-white border border-slate-800 rounded-xl p-5 shadow-md flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold tracking-wide text-blue-200">
            <div className="w-7 h-7 rounded-lg bg-white/10 border border-white/20 p-1 flex items-center justify-center shrink-0">
              <TotalReportLogo className="w-5 h-5 object-contain shrink-0" alt="Logo TOTALiA®" />
            </div>
            <span>E.2 · Asistente Inteligente y Comparación Normativa TOTALiA®</span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="text-blue-100/90 font-normal">Repositorio Normativo Precargado</span>
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2 tracking-tight">
            <span>Análisis Comparado de Cambio Normativo y Propuestas Explicables en Borrador</span>
            <HelpTooltip
              title="Alcance real de TOTALiA® en esta versión"
              description="En este entorno web, TOTALiA® evalúa las fuentes normativas precargadas (Circular Externa 028-2026 / Instructivo v2 vs v3 y esquema Avro v4) y aplica de forma real los ajustes aceptados sobre una revisión en Borrador."
              consequence="La ingesta OCR/NLP en tiempo real de archivos PDF o XSD arbitrarios utiliza el servicio documental backend de TOTALiA®."
            />
          </h1>
          <p className="text-xs text-slate-200/90 leading-relaxed">
            TOTALiA® analiza fuentes normativas registradas (instructivos, esquemas XSD/Avro, muestras), señala el nivel de sustento y aplica los cambios aceptados sobre una revisión en <strong className="text-white">Borrador</strong>. <strong className="text-amber-200">Ninguna sugerencia aprueba, publica ni activa salidas automáticamente.</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowAnnexPanel((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E4E8C] hover:bg-[#2563EB] active:scale-[0.99] border border-blue-400/30 text-white text-xs font-semibold shadow-sm transition-all duration-150 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>
              {showAnnexPanel
                ? 'Ocultar importador de anexos'
                : 'Importar anexo normativo (Escenario A / B)'}
            </span>
          </button>
          <div className="flex items-center gap-3 px-3.5 py-2 rounded-lg bg-[#0B172A]/80 border border-white/10 text-xs">
            <div>
              <span className="text-slate-300">Pendientes: </span>
              <span className="font-mono font-bold text-amber-300 tabular-nums">{pendingCount}</span>
            </div>
            <span className="text-slate-600" aria-hidden="true">|</span>
            <div>
              <span className="text-slate-300">Aceptadas: </span>
              <span className="font-mono font-bold text-emerald-300 tabular-nums">{acceptedCount}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Expandable Normative Annex Importer for Scenario A (New Norm) and Scenario B (Norm Update) */}
      {showAnnexPanel && (
        <div className="tr-animate-enter">
          <NormativeAnnexImportPanel
            outputTypes={outputTypes}
            regulatoryFormats={regulatoryFormats}
            existingCodes={configuredOutputs.map((o) => o.code)}
            responsibleUser={activeUserRole}
            receivingOrganisms={receivingOrganisms}
            configuredOutputs={configuredOutputs}
            associations={associations}
            deliveryChannels={deliveryChannels}
            defaultScenario="auto"
            onConfirmScenarioANewNorm={handleConfirmScenarioA}
            onConfirmScenarioBUpdateRevision={handleConfirmScenarioB}
            onReuseExistingOutput={handleReuseExistingFromAnnex}
            onClose={() => setShowAnnexPanel(false)}
          />
        </div>
      )}

      {/* Normative Sources & Version Comparison Bar */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 pb-3 border-b border-slate-200">
          <h2 className="text-sm font-bold text-[#0F1F38] flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200/80 flex items-center justify-center text-[#1E4E8C] shrink-0">
              <FileDiff className="w-4 h-4" />
            </div>
            <span>Comparación de Fuentes Normativas Registradas (Escenario Cambio Normativo DEMO v2 vs. DEMO v3)</span>
          </h2>
          <span className="text-xs text-slate-600">
            Fuentes normativas precargadas con trazabilidad de evidencia
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 transition-all duration-150 hover:border-slate-300">
            <div className="text-[11px] font-bold text-slate-500">
              01. Fuente Anterior Vigente
            </div>
            <div className="font-bold text-slate-900 mt-1 text-xs">
              Instructivo DEMO v2 + Esquema v3
            </div>
            <div className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">
              Campo <span className="font-mono text-slate-800">nombre_cliente</span>: longitud 50 caracteres · Campo{' '}
              <span className="font-mono text-slate-800">codigo_moneda</span>: no incluido.
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-blue-200 bg-gradient-to-br from-blue-50/70 to-white transition-all duration-150 hover:border-blue-300">
            <div className="text-[11px] font-bold text-[#1E4E8C]">
              02. Fuente Nueva Detectada
            </div>
            <div className="font-bold text-[#0F1F38] mt-1 text-xs">
              Instructivo DEMO v3 + Esquema v4 (Circular 028-2026)
            </div>
            <div className="text-[11px] text-slate-700 mt-1.5 leading-relaxed">
              Amplía <span className="font-mono text-[#1E4E8C] font-semibold">nombre_cliente</span> a 80 caracteres y adiciona{' '}
              <span className="font-mono text-[#1E4E8C] font-semibold">codigo_moneda</span> (Catálogo ISO-4217).
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-amber-200 bg-gradient-to-br from-amber-50/70 to-white transition-all duration-150 hover:border-amber-300">
            <div className="text-[11px] font-bold text-amber-900">
              03. Impacto en Consumidores Compartidos
            </div>
            <div className="font-bold text-amber-950 mt-1 text-xs">
              3 formatos asociados a DEMO-CE-01 / DEMO-CE-02
            </div>
            <div className="text-[11px] text-amber-900 mt-1.5 leading-relaxed">
              Al aceptar una sugerencia, TOTALiA® crea o actualiza una revisión en <strong>Borrador</strong> sin alterar las asociaciones activas de DEMO-01, DEMO-02 ni DEMO-03.
            </div>
          </div>
        </div>

        {/* Registered Normative Documents Table */}
        <div className="pt-2">
          <div className="text-xs font-bold text-[#0F1F38] mb-2.5 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#1E4E8C]" />
            <span>Repositorio de Evidencias y Fuentes Normativas Vinculadas ({normativeSources.length})</span>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0F1F38] text-white text-[11px] font-semibold">
                  <th className="py-2.5 px-3">ID / Documento</th>
                  <th className="py-2.5 px-3">Emisor / Jurisdicción</th>
                  <th className="py-2.5 px-3">Tipo de Fuente</th>
                  <th className="py-2.5 px-3">Localizador</th>
                  <th className="py-2.5 px-3">Huella SHA-256</th>
                  <th className="py-2.5 px-3">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {normativeSources.map((src) => (
                  <tr key={src.id} className="hover:bg-blue-50/40 transition-colors">
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{src.title}</div>
                      <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                        {src.id} · Versión {src.versionDeclared}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {src.issuer} ({src.jurisdiction})
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 font-medium">
                      {src.kind}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                      {src.locator}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 max-w-[260px]">
                      {(() => {
                        const info = classifyIntegrityHash(src.sha256, {
                          isPreloadedDemo: src.isPreloadedDemo,
                        });
                        return (
                          <div className="space-y-0.5">
                            <div className="truncate" title={src.sha256}>
                              {src.sha256}
                            </div>
                            <span
                              title={info.detail}
                              className={`inline-block px-1.5 py-0.2 rounded font-sans text-[10px] font-semibold ${
                                info.isVerified
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {src.hashVerificationStatus || info.label}
                            </span>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          src.status === 'Vigente'
                            ? 'bg-emerald-100 text-emerald-900'
                            : src.status === 'Nueva versión por evaluar'
                            ? 'bg-blue-100 text-blue-900'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {src.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Suggestions Filter & Cards List */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
          <div>
            <h2 className="text-sm font-bold text-[#0F1F38] flex items-center gap-2">
              <span>Propuestas Explicables de TOTALiA® ({filteredSuggestions.length})</span>
              <HelpTooltip
                title="¿Qué ocurre al pulsar 'Aceptar en Borrador'?"
                description="Si la salida objetivo está Publicada o Aprobada, el configurador crea automáticamente una nueva revisión en estado Borrador (ej. v2.2) y aplica el cambio estructural sobre ese borrador."
                consequence="Puede abrir el Diseñador inmediatamente para verificar el campo actualizado o agregado antes de aprobarlo."
              />
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Cada propuesta indica el elemento afectado, el valor actual frente al propuesto, la fuente normativa exacta y el impacto sobre formatos consumidores.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <select
              aria-label="Filtrar sugerencias por categoría"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-1.5 bg-white text-slate-800 font-medium focus:outline-none focus:border-[#1E4E8C] transition-colors cursor-pointer"
            >
              <option value="ALL">Todas las categorías</option>
              <option value="Cambio normativo comparado">Cambio normativo comparado</option>
              <option value="Análisis de especificación">Análisis de especificación</option>
              <option value="Propuesta de mapeo">Propuesta de mapeo</option>
              <option value="Reutilización detectada">Reutilización detectada</option>
              <option value="Casos de prueba recomendados">Casos de prueba recomendados</option>
            </select>

            <select
              aria-label="Filtrar sugerencias por estado"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-1.5 bg-white text-slate-800 font-medium focus:outline-none focus:border-[#1E4E8C] transition-colors cursor-pointer"
            >
              <option value="ALL">Todos los estados</option>
              <option value="Pendiente de revisión">Pendiente de revisión</option>
              <option value="Aceptada en borrador">Aceptada en borrador</option>
              <option value="Rechazada">Rechazada</option>
            </select>
          </div>
        </div>

        <div className="space-y-3.5">
          {filteredSuggestions.map((sug) => {
            const targetOut = configuredOutputs.find((o) => o.id === sug.targetOutputId);
            const isPending = sug.status === 'Pendiente de revisión';

            return (
              <div
                key={sug.id}
                className="border border-slate-200/90 rounded-xl p-4 hover:border-blue-300 hover:shadow-xs transition-all duration-150 bg-gradient-to-br from-white to-slate-50/60"
              >
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#1E4E8C]">
                        {sug.category}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          sug.evidenceState === 'Sustento explícito'
                            ? 'bg-emerald-100 text-emerald-900'
                            : sug.evidenceState === 'Fuentes en conflicto'
                            ? 'bg-rose-100 text-rose-900'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        Evidencia: {sug.evidenceState}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] text-slate-600">
                        Salida objetivo: <strong className="text-[#0F1F38]">{targetOut?.code}</strong> (v{targetOut?.version})
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-[#0F1F38]">{sug.title}</h3>
                    <p className="text-xs text-slate-700 leading-relaxed">{sug.explanation}</p>

                    {/* Diff comparison box */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs">
                      <div className="p-3 rounded-lg bg-white border border-slate-200">
                        <div className="text-[10px] font-bold uppercase text-slate-500">
                          Elemento Afectado y Valor Vigente
                        </div>
                        <div className="font-mono font-semibold text-slate-800 mt-1">
                          {sug.elementAffected}
                        </div>
                        <div className="font-mono text-slate-600 mt-0.5">{sug.currentValue}</div>
                      </div>

                      <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200">
                        <div className="text-[10px] font-bold uppercase text-[#1E4E8C] flex items-center gap-1">
                          <span>Valor Propuesto para Borrador</span>
                          <ArrowRight className="w-3 h-3" />
                        </div>
                        <div className="font-mono font-bold text-[#0F1F38] mt-1">
                          {sug.proposedValue}
                        </div>
                      </div>

                      <div className="p-3 rounded-lg bg-white border border-slate-200">
                        <div className="text-[10px] font-bold uppercase text-slate-500">
                          Sustento Documental y Consumidores
                        </div>
                        <div className="font-mono text-[11px] text-slate-800 mt-1 flex items-center gap-1">
                          <FileText className="w-3 h-3 text-[#1E4E8C]" />
                          {sug.sourceLocator}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          Impacto: {sug.affectedFormatsCount} formato(s) · {sug.consumerImpactSummary}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-col items-end justify-between gap-2.5 shrink-0 min-w-[220px]">
                    <span
                      className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                        sug.status === 'Aceptada en borrador'
                          ? 'bg-emerald-100 text-emerald-900'
                          : sug.status === 'Rechazada'
                          ? 'bg-slate-200 text-slate-700'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {sug.status}
                    </span>

                    {isPending ? (
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() =>
                            decideTotaliaSuggestion(sug.id, 'Aceptada en borrador')
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1E4E8C] text-white text-xs font-semibold hover:bg-[#163A69] active:scale-[0.98] shadow-xs transition-all duration-150 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Aceptar en Borrador
                        </button>
                        <button
                          type="button"
                          onClick={() => decideTotaliaSuggestion(sug.id, 'Rechazada')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Descartar
                        </button>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500 text-right">
                        Decidido por: {sug.decidedBy}
                        <br />
                        <span className="font-mono">{sug.decidedAt}</span>
                      </div>
                    )}

                    {targetOut && (
                      <button
                        type="button"
                        onClick={() => openOutputInBuilder(targetOut.id, 2)}
                        className="text-xs font-semibold text-[#1E4E8C] hover:text-[#163A69] hover:underline mt-1 cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>Inspeccionar en Diseñador →</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Governance Guardrail Footer */}
        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong className="text-[#0F1F38]">Límite operativo de TOTALiA®:</strong> Las propuestas aceptadas se aplican exclusivamente sobre una revisión en estado <strong>Borrador</strong>. La aprobación normativa, publicación de versión y activación por ambiente requieren confirmación explícita de los roles autorizados.
          </div>
        </div>
      </div>
    </div>
  );
};

