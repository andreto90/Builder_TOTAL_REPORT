export type TechnicalFamily = 'CSV' | 'TXT' | 'XML' | 'XBRL' | 'AVRO' | 'PDF' | 'XLSX';

export type CapabilitySupportStatus =
  | 'Instalada y certificada'
  | 'Simulada conceptual'
  | 'Candidata por certificar';

export type LifecycleStatus =
  | 'Borrador'
  | 'En revisión'
  | 'Aprobada'
  | 'Publicada'
  | 'Descontinuada';

export type PropertyProtectionClass =
  | 'Normativa protegida'
  | 'Parametrizable'
  | 'Interna'
  | 'Inferida pendiente';

export type EvidenceSupportState =
  | 'Sustento explícito'
  | 'Inferencia de muestra'
  | 'Requiere confirmación'
  | 'Fuentes en conflicto';

export type FieldEvidenceLevel = 'Explícito' | 'Inferido' | 'Contradictorio' | 'Pendiente';

export type NormativeDocumentRole =
  | 'Anexo normativo oficial'
  | 'Análisis regulatorio interno';

export type FieldConfirmationState =
  | 'Confirmado'
  | 'Pendiente de confirmación'
  | 'Pendiente de definición';

export interface FieldEvidenceEntry {
  sourceDocId: string;
  sourceFileName: string;
  sourceRole: NormativeDocumentRole;
  evidenceLevel: FieldEvidenceLevel;
  documentLocation?: string;
  evidenceNote: string;
}

export interface OutputSectionDefinition {
  id: string;
  recordSection: 'Cabecera' | 'Detalle' | 'Cierre / Totales' | 'Nodo raíz / Hecho';
  recordTypeCode?: string;
  name: string;
  order: number;
  description?: string;
  isNormativeProtected?: boolean;
}

export type TransformationKind =
  | 'Directo'
  | 'Constante'
  | 'Variable de contexto'
  | 'Concatenación tipada'
  | 'Máscara fecha/número'
  | 'Expresión declarativa';

export type ValidationLayer =
  | 'Diseño y estructura'
  | 'Mapeo y tipos'
  | 'Datos del formato (DAQUE)'
  | 'Representación y archivo'
  | 'Coherencia de conjunto'
  | 'Precondición de entrega';

export type EmptyDatasetPolicy = 'Omitir archivo' | 'Producir vacío válido' | 'Bloquear generación';

export type UserRole =
  | 'Implementador técnico / regulatorio'
  | 'Responsable del formato'
  | 'Aprobador / Gobierno'
  | 'Administrador de ambiente'
  | 'Operador de reporte';

export interface CsvParameters {
  delimiter: ';' | ',' | '|' | '\t';
  quoteChar: '"' | "'" | 'Ninguno';
  escapeChar: '\\' | '"';
  includeHeader: boolean;
  bom: boolean;
  lineEnding: 'CRLF' | 'LF';
  decimalSeparator: ',' | '.';
  nullRepresentation: string;
}

export interface TxtParameters {
  mode: 'Ancho fijo' | 'Delimitado' | 'Múltiples tipos de registro';
  lengthUnit: 'Caracteres' | 'Bytes';
  defaultPaddingChar: ' ' | '0';
  lineEnding: 'CRLF' | 'LF';
  hasHeaderRecord: boolean;
  hasFooterControlRecord: boolean;
  implicitDecimalScale: boolean;
}

export interface XmlParameters {
  rootElement: string;
  targetNamespace: string;
  xsdSchemaVersion: 'XSD 1.0' | 'XSD 1.1';
  xsdSchemaRef: string;
  emptyElementHandling: 'Omitir nodo' | 'Etiqueta vacía' | 'xsi:nil="true"';
  prettyPrint: boolean;
}

export interface AvroParameters {
  namespace: string;
  recordName: string;
  containerFormat: 'OCF (Object Container File)' | 'Binario sin contenedor' | 'JSON Avro';
  codec: 'null' | 'deflate' | 'snappy' | 'zstandard';
  schemaCompatibility: 'BACKWARD' | 'FORWARD' | 'FULL' | 'NONE';
  logicalDecimalSupport: boolean;
}

export interface XbrlParameters {
  taxonomyPackageRef: string;
  entryPointUri: string;
  defaultEntityScheme: string;
  periodType: 'instant' | 'duration' | 'ambos';
  dimensionsEnabled: boolean;
  allowTaxonomyExtensions: boolean;
  unitsConfigured: string[];
}

export interface PdfParameters {
  templateEngineRef: string;
  pdfStandard: 'PDF 1.7 Estándar' | 'PDF/A-1b Preservación' | 'PDF/A-2b';
  pageOrientation: 'Vertical (Portrait)' | 'Horizontal (Landscape)';
  pageSize: 'A4' | 'Carta';
  includePaginationFooter: boolean;
  preventTableRowSplit: boolean;
  documentRoleUse: 'Anexo regulatorio' | 'Proforma de consulta' | 'Evidencia interna';
}

export interface OutputType {
  id: string;
  code: string;
  name: string;
  description: string;
  category: 'Estructurado plano' | 'Jerárquico' | 'Binario serializado' | 'Taxonómico' | 'Documental';
  family: TechnicalFamily;
  extension: string;
  mimeType: string;
  serializationEngine: string;
  engineVersion: string;
  engineHash: string;
  characterEncoding: 'UTF-8' | 'UTF-8 con BOM' | 'ISO-8859-1' | 'ASCII' | 'Binario';
  supportStatus: CapabilitySupportStatus;
  canGenerateRealFileInBrowser: boolean;
  capabilities: {
    importSchema: boolean;
    visualStructureBuilder: boolean;
    physicalPreview: boolean;
    artifactGeneration: boolean;
    schemaValidation: boolean;
  };
  compatibilityRestrictions: string[];
  status: 'Activo' | 'En evaluación' | 'Descontinuado';
  version: string;
  updatedAt: string;
  updatedBy: string;
  csvParams?: CsvParameters;
  txtParams?: TxtParameters;
  xmlParams?: XmlParameters;
  avroParams?: AvroParameters;
  xbrlParams?: XbrlParameters;
  pdfParams?: PdfParameters;
}

export interface StructureField {
  id: string;
  technicalName: string;
  label: string;
  description: string;
  recordSection: 'Cabecera' | 'Detalle' | 'Cierre / Totales' | 'Nodo raíz / Hecho';
  sectionId?: string;
  recordTypeCode?: string;
  parentId?: string;
  order: number;
  normativeOrder?: number;
  dataType: 'Texto' | 'Entero' | 'Decimal' | 'Fecha' | 'Booleano' | 'Catálogo' | 'Registro / Grupo';
  physicalType: string;
  length: number;
  lengthUnit: 'Caracteres' | 'Bytes';
  precision?: number;
  scale?: number;
  required: boolean;
  nullable: boolean;
  startPosition?: number;
  endPosition?: number;
  formatMask: string;
  allowedValues?: string[];
  allowedValuesNote?: string;
  defaultValue: string;
  paddingChar: ' ' | '0' | 'Ninguno';
  alignment: 'Izquierda' | 'Derecha';
  overflowRule: 'Bloquear con error' | 'No aplicable';
  protectionClass: PropertyProtectionClass;
  protectedAttributes?: string[];
  normativeProtectionReason?: string;
  evidenceState: EvidenceSupportState;
  evidenceLevel?: FieldEvidenceLevel;
  evidenceSourceRef: string;
  sourceDocId?: string;
  sourceRole?: NormativeDocumentRole;
  documentLocation?: string;
  evidenceSources?: FieldEvidenceEntry[];
  confirmationState?: FieldConfirmationState;
  pendingAttributes?: string[];
  // Family specific metadata
  xmlNodeKind?: 'Elemento' | 'Atributo';
  avroLogicalType?: string;
  xbrlConcept?: string;
  xbrlContextRef?: string;
  xbrlUnitRef?: string;
  // Mapping configuration
  mapping: {
    transformationKind: TransformationKind;
    sourceContractId: string;
    sourceAlias?: string;
    sourceField: string;
    expression: string;
    isParameterizedPoint: boolean;
    parameterName?: string;
    emptyTreatment: 'Error bloqueante' | 'Valor predeterminado' | 'Nulo explícito';
    mappingStatus?:
      | 'Sin asignar'
      | 'Propuesta automática (Requiere confirmación)'
      | 'Confirmado por usuario'
      | 'Requiere revisión por cambio en fuente';
    changeImpactNote?: string;
  };
}

export interface OutputValidationRule {
  id: string;
  code: string;
  name: string;
  layer: ValidationLayer;
  targetFieldOrRole: string;
  conditionExpression: string;
  severity: 'Bloqueante' | 'Advertencia';
  isNormativeProtected: boolean;
  owner: 'Política de salida y entrega' | 'Contrato DAQUE (Referencia)';
  daqueContractRef?: string;
  diagnosticMessage: string;
  enabled: boolean;
  evidenceState?: EvidenceSupportState;
  evidenceLevel?: FieldEvidenceLevel;
  evidenceSourceRef?: string;
  sourceDocId?: string;
  sourceRole?: NormativeDocumentRole;
  documentLocation?: string;
  confirmationState?: FieldConfirmationState;
  normativeProtectionReason?: string;
}

export interface PackageMemberRole {
  id: string;
  role: 'Principal' | 'Detalle' | 'Anexo' | 'Control / Resumen' | 'Evidencia interna';
  cardinality: '1..1 (Obligatorio)' | '0..1 (Opcional)' | '1..N (Segmentable)';
  outputDefinitionId: string;
  outputVersion: string;
  fileNamePattern: string;
  includeInRegulatoryDelivery: boolean;
  allowRoleMappingOverride: boolean;
}

export interface NormativeSourceDoc {
  id: string;
  title: string;
  issuer: string;
  jurisdiction: string;
  versionDeclared: string;
  publicationDate: string;
  sha256: string;
  locator: string;
  kind: 'Esquema / Taxonomía' | 'Instructivo oficial' | 'Archivo de muestra' | 'Plantilla PDF';
  status: 'Vigente' | 'Nueva versión por evaluar' | 'Muestra pendiente de recepción';
  fileName?: string;
  sourceKind?: string;
  normativeReference?: string;
  registeredAt?: string;
  registeredBy?: string;
  hashVerificationStatus?: IntegrityHashStatus;
  isPreloadedDemo?: boolean;
  sourceRole?: NormativeDocumentRole;
  complementaryOfDocId?: string;
}

export type FileEncoding = 'UTF-8' | 'UTF-8 con BOM' | 'ISO-8859-1' | 'Binario';

export type IntegrityHashStatus =
  | 'SHA-256 verificado'
  | 'SHA-256 registrado (64 hex)'
  | 'Histórico no verificable';

export interface VersionHistoryEntry {
  version: string;
  status: LifecycleStatus;
  createdAt: string;
  createdBy: string;
  approvedBy?: string;
  justification: string;
  changesSummary: string[];
  fingerprint: string;
  baseVersionRef?: string;
  derivationKind: 'Creación inicial' | 'Nueva revisión' | 'Variante autorizada' | 'Clonación';
  isPreloadedDemo?: boolean;
}

export type SourceRelationKind =
  | 'Sin unión (Secciones separadas)'
  | '1:1 Exacta por clave única'
  | 'Izquierda (Conservar principal sin coincidencia)'
  | '1:N Detalle (Advierte multiplicación de filas)'
  | 'No soportada (Requiere preparación previa en TÓTAL REPORT®)';

export interface AttachedOutputSource {
  alias: string;
  label: string;
  originRoute: 'Formato generado por TÓTAL REPORT®' | 'Fuente proporcionada por el cliente';
  dataContractId: string;
  catalogEntryId?: string;
  sourceCatalogEntryId?: string;
  selectedExecutionBatchId?: string;
  targetSection:
    | 'Todas las secciones'
    | 'Cabecera'
    | 'Detalle'
    | 'Cierre / Totales'
    | 'Nodo raíz / Hecho';
  combinationRule?: {
    joinWithAlias: string;
    leftKeyField: string;
    rightKeyField: string;
    relationType: SourceRelationKind;
  };
}

export interface VariantFieldOverrideRef {
  fieldId: string;
  technicalName: string;
  origin: 'Heredado' | 'Modificado en variante' | 'Agregado en variante';
  baseFieldId?: string;
  modifiedProperties: string[];
}

export interface VariantComponentInheritanceRef {
  component:
    | 'Identidad y propósito'
    | 'Serialización y archivo'
    | 'Estructura de campos'
    | 'Mapeo y origen de datos'
    | 'Validaciones'
    | 'Entrega y empaquetado';
  mode: 'Heredado por referencia' | 'Personalizado en variante';
  sourceOutputId: string;
  sourceOutputVersion: string;
  overriddenKeys: string[];
}

export interface VariantInheritanceSpec {
  baseOutputId: string;
  baseOutputCode: string;
  baseOutputVersion: string;
  baseFingerprint: string;
  derivedAt: string;
  lastBaseSyncAt?: string;
  inheritedComponents: VariantComponentInheritanceRef[];
  fieldOverrides: VariantFieldOverrideRef[];
  normativeProtectionEnforced: boolean;
}

export type SimilarityLevel = 'Alta' | 'Media' | 'Baja';
export type TechnicalCompatibilityStatus =
  | 'Compatible'
  | 'Compatible con ajustes'
  | 'Incompatible';
export type NormativeEquivalenceStatus =
  | 'Equivalente (mismo organismo y formato)'
  | 'Parcial (misma jurisdicción / distinto formato)'
  | 'No equivalente (requiere validación normativa)'
  | 'No aplica (salida personalizada)';
export type ReuseOperationKind =
  | 'use_existing'
  | 'associate_by_reference'
  | 'derive_variant'
  | 'create_revision'
  | 'duplicate_independent';

export interface StructuralFieldMatchPair {
  queryFieldName: string;
  candidateFieldName: string;
  matchType: 'Exacto' | 'Semántico' | 'Parcial';
  typeCompatible: boolean;
  lengthCompatible: boolean;
  detail: string;
}

export interface ReuseAlternativeSummary {
  operation: ReuseOperationKind;
  label: string;
  recommended: boolean;
  disabledReason?: string;
  consequence: string;
}

export interface StructuralSimilarityCandidate {
  output: ConfiguredOutput;
  outputTypeFamily: TechnicalFamily;
  similarityScore: number;
  similarityLevel: SimilarityLevel;
  technicalCompatibility: TechnicalCompatibilityStatus;
  normativeEquivalence: NormativeEquivalenceStatus;
  dimensionScores: {
    identityPurpose: number;
    familySerialization: number;
    fieldsSemantics: number;
    typesLengthsPrecision: number;
    orderPositionsRequired: number;
    sectionsComposition: number;
    validationsRestrictions: number;
    deliveryConditions: number;
  };
  matchedFields: StructuralFieldMatchPair[];
  matches: string[];
  differences: string[];
  restrictions: string[];
  consumerImpactCount: number;
  associationValidationSummary?: string;
  sourceCompatibilitySummary?: string;
  recommendedOperation: ReuseOperationKind;
  operationAlternatives: ReuseAlternativeSummary[];
  authorizationNotice: string;
}

export interface StructuralSimilarityReport {
  evaluatedCount: number;
  candidates: StructuralSimilarityCandidate[];
  topRecommendation?: StructuralSimilarityCandidate;
  summary: string;
  semanticAnalysisMode: 'Determinista estructural' | 'Determinista + complemento TOTALiA®';
}

export interface NormativeProtectionViolation {
  targetKind: 'field' | 'validation';
  targetId: string;
  targetName: string;
  protectionClass: PropertyProtectionClass | 'Regla normativa protegida';
  attemptedAction: 'Eliminar' | 'Modificar propiedad protegida' | 'Deshabilitar regla';
  propertiesAffected: string[];
  message: string;
  requiredProcedure: string;
}

export interface NormativeProtectionCheckResult {
  allowed: boolean;
  enforced: boolean;
  isRegulatoryVariant: boolean;
  violations: NormativeProtectionViolation[];
  summary: string;
}

export interface VariantIntegrityIssue {
  severity: 'Bloqueante' | 'Advertencia';
  code:
    | 'MISSING_BASE'
    | 'CYCLE_DETECTED'
    | 'VERSION_MISMATCH'
    | 'FAMILY_INCOMPATIBLE'
    | 'NORMATIVE_VIOLATION'
    | 'NEWER_BASE_AVAILABLE';
  message: string;
}

export interface VariantIntegrityCheckResult {
  isValid: boolean;
  hasCycle: boolean;
  hasMissingBase: boolean;
  resolvedBase?: ConfiguredOutput;
  newerPublishedBase?: ConfiguredOutput;
  issues: VariantIntegrityIssue[];
  inheritedComponentCount: number;
  customizedComponentCount: number;
  inheritedFieldCount: number;
  modifiedFieldCount: number;
  addedFieldCount: number;
}

export interface VariantBaseChangeItem {
  id: string;
  category: 'Campo' | 'Serialización' | 'Validación' | 'Entrega';
  target: string;
  basePreviousValue: string;
  baseNewValue: string;
  variantCurrentValue: string;
  hasConflictWithVariantOverride: boolean;
  detail: string;
}

export interface VariantBaseCompatibilityReport {
  currentBaseId: string;
  currentBaseVersion: string;
  candidateBaseId: string;
  candidateBaseVersion: string;
  compatible: boolean;
  conflictCount: number;
  changes: VariantBaseChangeItem[];
  preservedVariantOverrides: string[];
  summary: string;
}

export interface ConfiguredOutput {
  id: string;
  code: string;
  name: string;
  purpose: string;
  jurisdiction: string;
  regulator: string;
  outputTypeId: string;
  description: string;
  responsibleUser: string;
  validFrom: string;
  validTo: string;
  version: string;
  status: LifecycleStatus;
  baseOutputId?: string;
  baseOutputVersion?: string;
  previousRevisionId?: string;
  previousRevisionVersion?: string;
  derivationType: 'Original' | 'Revisión' | 'Variante autorizada' | 'Copia independiente';
  variantInheritance?: VariantInheritanceSpec;
  updatedAt: string;
  fingerprint: string;
  // Etapa 2: Archivo y composición
  composition: {
    fileNamePattern: string;
    extension: string;
    encoding: FileEncoding;
    delimiter: ';' | ',' | '|' | '\t' | 'Ancho fijo' | 'N/A';
    decimalSeparator: ',' | '.';
    includeHeader: boolean;
    includeControlTotals: boolean;
    includeFooter: boolean;
    packaging: 'Sin empaquetar' | 'ZIP' | 'GZIP';
    maxPackageBytes: number;
    emptyDatasetPolicy: EmptyDatasetPolicy;
    packageMembers: PackageMemberRole[];
  };
  csvParamsOverride?: Partial<CsvParameters>;
  txtParamsOverride?: Partial<TxtParameters>;
  xmlParamsOverride?: Partial<XmlParameters>;
  pdfParamsOverride?: Partial<PdfParameters>;
  // Etapa 3 & 4: Estructura y Mapeo
  dataContractId: string;
  sourceCatalogEntryId?: string;
  selectedSourceExecutionId?: string;
  attachedSources?: AttachedOutputSource[];
  sections?: OutputSectionDefinition[];
  fields: StructureField[];
  // Etapa 5: Reglas y controles de salida
  validationRules: OutputValidationRule[];
  // Etapa 6: Generación y entrega predeterminada
  defaultDeliveryChannelId: string;
  signatureServiceRef: string;
  encryptionPolicy: 'Sin cifrado adicional (TLS canal)' | 'PGP / KMS institucional' | 'Firma XAdES / CMS';
  deliveryConditionsNote?: string;
  // Fuentes y versiones
  sourceDocIds: string[];
  versionHistory: VersionHistoryEntry[];
}

export interface DataContractField {
  name: string;
  label: string;
  dataType: 'Texto' | 'Entero' | 'Decimal' | 'Fecha' | 'Booleano' | 'Catálogo';
  length: number;
  precision?: number;
  scale?: number;
  nullable: boolean;
  formatMask?: string;
  lineage: string;
  sampleValues: (string | number | null)[];
  sectionName?: string;
  propertyOrigin?:
    | 'Declarada oficialmente'
    | 'Inferida de muestra (Requiere confirmación)'
    | 'Datos sintéticos de prueba';
  formatWarning?: string;
}

export interface SourceExecutionBatch {
  id: string;
  executionCode: string;
  entityScope: string;
  cutoffPeriod: string;
  cutoffDate?: string;
  createdAt: string;
  sourceCatalogEntryId?: string;
  sourceStructureVersion?: string;
  originKind:
    | 'Ejecución de informe TÓTAL REPORT®'
    | 'Carga de lote de fuente cliente'
    | 'Lote de demostración precargado'
    | 'Generación sintética explícita de demostración';
  validationStatus:
    | 'Validado y conforme'
    | 'Con advertencias'
    | 'Con advertencias no bloqueantes'
    | 'Con bloqueos de calidad';
  recordCount: number;
  rows: Record<string, string | number | null>[];
  loadReport?: {
    fileName?: string;
    sheetName?: string;
    totalRowsRead: number;
    acceptedRows: number;
    rejectedRows: number;
    rejections?: Array<{ rowNumber: number; reason: string }>;
  };
}

export interface CatalogSourceFormatEntry {
  id: string;
  country: 'Colombia' | 'Perú';
  regulatorOrOrganism: string;
  formatCode: string;
  internalNumberPeru?: string;
  reportName: string;
  annexOrFormLabelPeru?: string;
  periodicity: string;
  sourceDescriptionColombia?: string;
  areaColombia?: string;
  responsibleColombia?: string;
  suggestedTechnicalFamily?: TechnicalFamily;
  catalogStatus:
    | 'Formato registrado; estructura pendiente'
    | 'Estructura disponible'
    | 'Estructura y datos disponibles'
    | 'Con observaciones de catálogo por revisar';
  catalogAnomalies: string[];
  linkedDataContractId?: string;
  originEvidenceNote: string;
  provenanceKind?:
    | 'Referencia contrastada de catálogo (Excel / Imagen)'
    | 'Referencia contrastada (Catálogo suministrado)'
    | 'Importado desde archivo real en sesión'
    | 'Importado desde archivo de usuario'
    | 'Ficha sintética de demostración (No atribuida a adjuntos)'
    | 'Ficha sintética de demostración';
  provenanceRef?:
    | string
    | {
        fileName?: string;
        sheetName?: string;
        rowNumber?: number;
        imageReference?: string;
      };
  rawOriginalValues?: Record<string, string | undefined>;
}

export interface DataContract {
  id: string;
  code: string;
  name: string;
  version: string;
  sourceSystem:
    | 'TÓTAL REPORT® — Núcleo de Preparación'
    | 'Fuente Externa Registrada por el Cliente';
  originRoute?: 'Formato generado por TÓTAL REPORT®' | 'Fuente proporcionada por el cliente';
  jurisdiction?: string;
  regulatorOrReceiver?: string;
  periodicity?: string;
  structureAvailability?: 'Estructura disponible' | 'Formato registrado; estructura pendiente';
  structureEvidenceKind?:
    | 'Estructura oficial del sistema'
    | 'Estructura declarada por plantilla/esquema'
    | 'Estructura inferida de archivo de ejemplo'
    | 'Datos sintéticos de prueba'
    | 'Estructura pendiente de definición';
  availableSections?: string[];
  granularity: string;
  primaryKey: string[];
  snapshotId: string;
  fields: DataContractField[];
  demoRows: Record<string, string | number | null>[];
  executionBatches?: SourceExecutionBatch[];
  peruMetadata?: {
    nroInterno: string;
    nombreInforme: string;
    informe: string;
    periodicidad: string;
    requiresConfirmation?: boolean;
  };
  colombiaMetadata?: {
    organismo: string;
    codigoOriginal: string;
    nombre: string;
    periodicidadOriginal: string;
    descripcionFuentes: string;
    area: string;
    responsable: string;
    suggestedFamily?: TechnicalFamily;
    catalogAnomalies?: string[];
  };
}

export interface DaqueFormatProfile {
  id: string;
  code: string;
  name: string;
  version: string;
  formatId: string;
  rulesCount: number;
  keyBusinessRules: {
    code: string;
    description: string;
    condition: string;
    rejectsZeroBalance?: boolean;
  }[];
  evidenceStatus: 'Vigente y conforme' | 'Caducada / Requiere revalidación' | 'Con bloqueos de datos';
  lastEvaluatedSnapshot: string;
}

export interface EntityTypeDefinition {
  id: string;
  code: string;
  name: string;
  country: string;
  description: string;
  regulatorMain: string;
}

export interface ReceivingOrganismDefinition {
  id: string;
  code: string;
  name: string;
  shortName: string;
  country: string;
  description: string;
  officialUrl: string;
  referenceUrls: string[];
  consultationDate: string;
  isSystemDefault?: boolean;
}

export type FormatLifecycleStatus =
  | 'Borrador'
  | 'Pendiente de validación'
  | 'Activo'
  | 'Inactivo';

export interface FormatVersionEntry {
  versionLabel: string;
  validFrom: string;
  validTo: string;
  periodicity: string;
  applicableEntityTypes: string[];
  supportedFamilies: TechnicalFamily[];
  changedAt: string;
  changedBy: string;
  changeKind:
    | 'Creación inicial'
    | 'Corrección descriptiva'
    | 'Nueva versión de especificación'
    | 'Cambio de estado';
  changeSummary: string;
}

export interface RegulatoryFormat {
  id: string;
  code: string; // Código oficial (puede ser vacío si el reporte se identifica por nombre o anexo)
  internalCode?: string; // Identificador interno estable separado del código oficial
  name: string;
  jurisdiction: string;
  country?: string;
  regulator: string; // Organismo receptor (ej. SFC, DIAN, Fogafín, UIAF, SBS Perú, CNBV, BCB, EBA)
  issuingOrganism?: string; // Organismo emisor de la instrucción técnica cuando difiere del receptor (ej. SFC para anexos SIREL recibidos por UIAF)
  obligation: string;
  periodicity: 'Mensual' | 'Trimestral' | 'Anual' | 'Diaria' | 'Por evento' | string;
  reportingModality?: 'Periódico' | 'Por evento';
  normativeVersion: string;
  daqueProfileId: string;
  enabledTransmissionTypes: string[];
  description: string;

  // Attributes for country, organism, and entity type filtering, fidelity, and lifecycle administration
  internalNumberPeru?: string;
  annexOrFormLabelPeru?: string;
  applicableEntityTypes: string[]; // List of entity type names/codes. Empty array means NOT YET CLASSIFIED
  additionalApplicabilityConditions?: string;
  classificationStatus:
    | 'Clasificado y validado'
    | 'Pendiente de clasificación'
    | 'Con observaciones de aplicabilidad';
  classificationNotes?: string;
  classificationValidatedBy?: string;
  classificationValidatedAt?: string;
  lifecycleStatus?: FormatLifecycleStatus;
  deactivatedAt?: string;
  deactivationReason?: string;
  normativeAvailability:
    | 'Vigente'
    | 'Por entrar en vigencia'
    | 'Histórico / En revisión'
    | 'Pendiente de especificación';
  specificationValidity?: {
    validFrom: string;
    validTo: string;
    versionLabel: string;
  };
  technicalReadinessStatus:
    | 'Especificación técnica completa'
    | 'Especificación parcial'
    | 'Pendiente de especificación técnica';
  supportedFamilies?: TechnicalFamily[];
  documentedRequirements?: string[];
  provenanceKind?:
    | 'Oficial'
    | 'Aportado por el cliente'
    | 'Referencia interna'
    | 'Referencia contrastada de catálogo (Excel / Imagen)'
    | 'Ficha sintética de demostración'
    | 'Registro administrativo validado';
  provenanceRef?: string;
  sourceUrl?: string;
  consultationDate?: string;
  verificationLevel?:
    | 'Oficial contrastado'
    | 'Referencia de catálogo (Excel / Imagen)'
    | 'Aportado por el cliente'
    | 'Referencia interna';
  supportDocument?: {
    fileName: string;
    uploadedAt: string;
    summary: string;
  };
  versionHistory?: FormatVersionEntry[];
  rawOriginalValues?: Record<string, string | undefined>;
}

export interface TransmissionType {
  id: string;
  code: string;
  name: string;
  modality: 'Envío ordinario / Inicial' | 'Corrección' | 'Retransmisión / Reemplazo';
  description: string;
  compatibleFamilies: TechnicalFamily[];
  requiresAntecedentRef: boolean;
}

export interface DeliveryChannel {
  id: string;
  code: string;
  name: string;
  protocol: 'SFTP' | 'API REST' | 'Descarga controlada (Manual)' | 'Depósito en repositorio';
  deliveryMode: 'Automática por conector' | 'Manual controlada';
  connectionVaultRef: string;
  logicalDestination: string;
  maxRetries: number;
  timeoutSeconds: number;
  ackMechanism: string;
  status: 'Habilitado' | 'En pruebas' | 'Pendiente de conector';
}

export interface FormatOutputAssociation {
  id: string;
  code: string;
  formatId: string;
  transmissionTypeId: string;
  modality: 'Inicial' | 'Corrección' | 'Reemplazo';
  configuredOutputId: string;
  configuredOutputVersion: string;
  deliveryChannelId: string;
  daqueProfileId: string;
  entityScope: string;
  entityTypeScope?: string; // Categoría institucional de la entidad (ej. Establecimientos Bancarios)
  environment: 'QA' | 'Producción';
  validFrom: string;
  validTo: string; // 'Abierta' or YYYY-MM-DD
  status: 'Activa' | 'Instalada sin activar' | 'Borrador' | 'Retirada';
  parameterOverrides: {
    fileNamePrefix?: string;
    customMappingRef?: string;
    includeSummaryFile?: boolean;
    zeroBalancePolicyOverride?: string;
  };
  updatedAt: string;
  updatedBy: string;
}

export interface EnvironmentDeploymentState {
  id: string;
  environmentName: 'QA Conectado' | 'Producción Conectado' | 'Producción Desconectado';
  connectivity: 'Conectado' | 'Desconectado (Paquete verificable)';
  configuredOutputId: string;
  associationId: string;
  formatCode: string;
  availableVersion: string;
  installedVersion: string;
  activeVersion: string;
  previousCompatibleVersion?: string;
  notificationDate: string;
  downloadedDate?: string;
  installedDate?: string;
  activatedDate?: string;
  compatibilityStatus: 'Conforme' | 'Por verificar' | 'Bloqueado por dependencia';
  blockingReason?: string;
  binaryRuntimeVersion: string;
  binaryFingerprint: string;
  auditTrail: {
    stage: 'Notificación' | 'Descarga' | 'Instalación' | 'Activación' | 'Reversión';
    timestamp: string;
    actor: string;
    version: string;
    detail: string;
  }[];
}

export interface TotaliaSuggestion {
  id: string;
  targetOutputId: string;
  category:
    | 'Análisis de especificación'
    | 'Estructura y tipo lógico'
    | 'Propuesta de mapeo'
    | 'Cambio normativo comparado'
    | 'Casos de prueba recomendados'
    | 'Reutilización detectada';
  title: string;
  elementAffected: string;
  currentValue: string;
  proposedValue: string;
  sourceDocRef: string;
  sourceLocator: string;
  evidenceState: EvidenceSupportState;
  consumerImpactSummary: string;
  affectedFormatsCount: number;
  status: 'Pendiente de revisión' | 'Aceptada en borrador' | 'Rechazada';
  explanation: string;
  decidedBy?: string;
  decidedAt?: string;
  // Action payload to apply on draft if accepted
  fieldPatch?: {
    fieldTechnicalName: string;
    updates: Partial<StructureField>;
  };
}

export interface ExecutionFinding {
  id: string;
  code: string;
  layer: ValidationLayer;
  severity: 'Bloqueante' | 'Advertencia';
  location: string;
  fieldTechnicalName?: string;
  description: string;
  suggestedAction: string;
}

export interface ExecutionRun {
  id: string;
  runCode: string;
  createdAt: string;
  entityScope: string;
  environment: 'QA' | 'Producción';
  cutoffPeriod: string;
  formatId: string;
  transmissionTypeId: string;
  modality: 'Inicial' | 'Corrección' | 'Reemplazo';
  associationId: string;
  configuredOutputId: string;
  configuredOutputVersion: string;
  deliveryChannelId: string;
  daqueProfileId: string;
  snapshotId: string;
  sourceExecutionBatchId?: string;
  sourceExecutionSummary?: string;
  recordsReviewed: number;
  blockingCount: number;
  warningCount: number;
  generationState:
    | 'Lista para entrega'
    | 'Validación superada (Sin generador binario en esta versión)'
    | 'Bloqueada en precondición DAQUE'
    | 'Bloqueada en estructura/archivo';
  deliveryState:
    | 'Pendiente de envío / descarga'
    | 'Descargada manualmente (Sin acreditar envío)'
    | 'Presentación manual registrada'
    | 'Enviada por conector'
    | 'Recibida técnicamente (Acuse)'
    | 'Aceptada por el ente'
    | 'Rechazada por el ente';
  externalAckReceipt?: string;
  generatedFileName: string;
  generatedFileContent: string;
  generatedMimeType: string;
  generatedEncoding?: FileEncoding;
  generatedByteLength?: number;
  sha256Hash: string;
  hashVerificationStatus?: IntegrityHashStatus;
  binaryRuntimeFingerprint: string;
  configFingerprint?: string;
  isPreloadedDemo?: boolean;
  findings: ExecutionFinding[];
}
