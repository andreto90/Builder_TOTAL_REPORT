/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { ManualDiagramId } from '../domain/functionalManualContent';

interface ManualExecutiveDiagramProps {
  diagramId: ManualDiagramId;
}

export const ManualExecutiveDiagram: React.FC<ManualExecutiveDiagramProps> = ({
  diagramId,
}) => {
  if (diagramId === 'wizard-flow') {
    const steps = [
      {
        num: 'PASO 1',
        title: 'Definición inicial',
        accent: '#1E4E8C',
        bg: '#FFFFFF',
        items: [
          'TOTALiA®: hasta 20 anexos + notas',
          'Progreso real de carga y análisis',
          'Suficiencia y conciliación normativa',
          'O configuración manual guiada',
        ],
      },
      {
        num: 'PASO 2',
        title: 'Estructura y vista previa',
        accent: '#0F1F38',
        bg: '#EFF6FF',
        items: [
          'Cinta viva (separador, decimal, UTF-8)',
          'Arrastre vertical y horizontal',
          'Tabla, Archivo crudo o Dividida',
          '5 temas de Fondo + Ampliar + Excel',
        ],
      },
      {
        num: 'PASO 3',
        title: 'Asociar formatos',
        accent: '#1E4E8C',
        bg: '#FFFFFF',
        items: [
          'Formatos destino compatibles',
          'Modalidades de transmisión',
          'Validación de vigencia única',
          'Sin duplicar estructuras',
        ],
      },
      {
        num: 'PASO 4',
        title: 'Revisión y creación',
        accent: '#0F766E',
        bg: '#F0FDFA',
        items: [
          'Resumen ejecutivo y readiness',
          'Exportación .xlsx / .csv / .json',
          'Trazabilidad TOTALiA® completa',
          'Creación de borrador controlado',
        ],
      },
    ];

    return (
      <svg
        viewBox="0 0 1040 400"
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Flujo integral del Asistente para Construcción de Tipos de Salidas en 4 pasos"
      >
        <rect x="0.75" y="0.75" width="1038.5" height="398.5" rx="8" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
        <path d="M 1 9 A 8 8 0 0 1 9 1 H 1031 A 8 8 0 0 1 1039 9 V 48 H 1 Z" fill="#0F1F38" />
        <text x="24" y="30" fill="#FFFFFF" fontSize="13.5" fontWeight="700" fontFamily="system-ui, -apple-system, sans-serif">
          FLUJO INTEGRAL DEL ASISTENTE PARA CONSTRUCCIÓN DE TIPOS DE SALIDAS (4 PASOS)
        </text>
        <text x="1016" y="30" textAnchor="end" fill="#93C5FD" fontSize="11" fontWeight="600" fontFamily="ui-monospace, monospace">
          TÓTAL REPORT® · TOTALiA®
        </text>

        {steps.map((st, idx) => {
          const x = 28 + idx * 254;
          const y = 72;
          const w = 224;
          const h = 212;
          return (
            <g key={st.num}>
              <rect x={x} y={y} width={w} height={h} rx="7" fill={st.bg} stroke="#CBD5E1" strokeWidth="1.2" />
              <path d={`M ${x} ${y + 7} A 7 7 0 0 1 ${x + 7} ${y} H ${x + w - 7} A 7 7 0 0 1 ${x + w} ${y + 7} V ${y + 42} H ${x} Z`} fill={st.accent} />
              <text x={x + 12} y={y + 17} fill="#DBEAFE" fontSize="10" fontWeight="700" fontFamily="ui-monospace, monospace">
                {st.num}
              </text>
              <text x={x + 12} y={y + 34} fill="#FFFFFF" fontSize="13" fontWeight="700" fontFamily="system-ui, -apple-system, sans-serif">
                {st.title}
              </text>
              {st.items.map((item, iIdx) => (
                <g key={item}>
                  <circle cx={x + 14} cy={y + 66 + iIdx * 34} r="2.2" fill={st.accent} />
                  <text x={x + 22} y={y + 70 + iIdx * 34} fill="#1E293B" fontSize="10.4" fontFamily="system-ui, -apple-system, sans-serif">
                    {item}
                  </text>
                </g>
              ))}
              {idx < steps.length - 1 && (
                <g>
                  <line x1={x + w + 5} y1={y + h / 2} x2={x + w + 21} y2={y + h / 2} stroke="#1E4E8C" strokeWidth="2" />
                  <polygon points={`${x + w + 26},${y + h / 2} ${x + w + 18},${y + h / 2 - 5} ${x + w + 18},${y + h / 2 + 5}`} fill="#1E4E8C" />
                </g>
              )}
            </g>
          );
        })}

        <rect x="28" y="308" width="984" height="68" rx="7" fill="#FFFFFF" stroke="#93C5FD" strokeWidth="1.4" />
        <text x="48" y="334" fill="#1E4E8C" fontSize="12" fontWeight="700" fontFamily="system-ui, -apple-system, sans-serif">
          CONTINUIDAD BIDIRECCIONAL  ⇄  OPCIONES AVANZADAS / DIAGRAMADOR VISUAL (7 PASOS)
        </text>
        <text x="48" y="357" fill="#334155" fontSize="11.5" fontFamily="system-ui, -apple-system, sans-serif">
          Desde cualquier paso se puede abrir el Diseñador Avanzado (reglas DAQUE, mapeos detallados, empaquetado) y regresar al punto exacto sin perder archivos ni ajustes.
        </text>
      </svg>
    );
  }

  if (diagramId === 'excel-anatomy') {
    const sheets = [
      {
        tab: '1. Vista_Previa_Estructura',
        badge: 'NUEVA · HOJA 1',
        accent: '#0F1F38',
        bg: '#EFF6FF',
        border: '#1E4E8C',
        lines: [
          'Columnas visibles exactas',
          'Encabezado técnico 4 filas',
          'Datos de prueba en pantalla',
          'Muestra física serializada',
          'Replica tema de Fondo',
        ],
      },
      {
        tab: '2. Resumen_Salida',
        badge: 'PRESERVADA',
        accent: '#1E3A5F',
        bg: '#FFFFFF',
        border: '#CBD5E1',
        lines: [
          'Identificación institucional',
          'Parámetros físicos',
          'Separador y codificación',
          'Tema visual aplicado',
          'Trazabilidad TOTALiA®',
        ],
      },
      {
        tab: '3. Diccionario_Campos',
        badge: 'PRESERVADA',
        accent: '#1E3A5F',
        bg: '#FFFFFF',
        border: '#CBD5E1',
        lines: [
          'Inventario 100% campos',
          'Sección y tipo registro',
          'Posiciones inicio / fin',
          'Obligatoriedad resaltada',
          'Evidencia y autofiltro',
        ],
      },
      {
        tab: '4. Validaciones',
        badge: 'PRESERVADA',
        accent: '#1E3A5F',
        bg: '#FFFFFF',
        border: '#CBD5E1',
        lines: [
          'Reglas técnicas y DAQUE',
          'Severidad codificada',
          'Bloqueante / Advertencia',
          'Condición y diagnóstico',
          'Autofiltro corporativo',
        ],
      },
      {
        tab: '5. Pendientes_Normativos',
        badge: 'PRESERVADA',
        accent: '#92400E',
        bg: '#FFFBEB',
        border: '#F59E0B',
        lines: [
          'Hallazgos sin evidencia',
          'Categoría regulatoria',
          'Motivo documentado',
          'Acción recomendada',
          'Tono ámbar ejecutivo',
        ],
      },
    ];

    return (
      <svg
        viewBox="0 0 1040 400"
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Anatomía del Libro Excel Ejecutivo de Estructura en 5 hojas formateadas"
      >
        <rect x="0.75" y="0.75" width="1038.5" height="398.5" rx="8" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
        <path d="M 1 9 A 8 8 0 0 1 9 1 H 1031 A 8 8 0 0 1 1039 9 V 48 H 1 Z" fill="#0F1F38" />
        <text x="24" y="30" fill="#FFFFFF" fontSize="14" fontWeight="700" fontFamily="system-ui, -apple-system, sans-serif">
          ANATOMÍA DEL LIBRO EXCEL EJECUTIVO DE ESTRUCTURA (.XLSX)
        </text>
        <text x="1016" y="30" textAnchor="end" fill="#93C5FD" fontSize="11" fontWeight="600" fontFamily="ui-monospace, monospace">
          5 HOJAS FORMATEADAS · CERO PÉRDIDA
        </text>

        {sheets.map((sh, idx) => {
          const x = 28 + idx * 200;
          const y = 72;
          const w = 184;
          const h = 236;
          return (
            <g key={sh.tab}>
              <rect x={x} y={y} width={w} height={h} rx="7" fill={sh.bg} stroke={sh.border} strokeWidth={idx === 0 ? 1.8 : 1.2} />
              <path d={`M ${x} ${y + 7} A 7 7 0 0 1 ${x + 7} ${y} H ${x + w - 7} A 7 7 0 0 1 ${x + w} ${y + 7} V ${y + 46} H ${x} Z`} fill={sh.accent} />
              <text x={x + 10} y={y + 18} fill="#DBEAFE" fontSize="9.5" fontWeight="700" fontFamily="ui-monospace, monospace">
                {sh.badge}
              </text>
              <text x={x + 10} y={y + 36} fill="#FFFFFF" fontSize="11.5" fontWeight="700" fontFamily="system-ui, -apple-system, sans-serif">
                {sh.tab}
              </text>
              {sh.lines.map((line, lIdx) => (
                <g key={line}>
                  <circle cx={x + 14} cy={y + 70 + lIdx * 31} r="2.1" fill={sh.accent} />
                  <text x={x + 22} y={y + 74 + lIdx * 31} fill="#1E293B" fontSize="10.8" fontFamily="system-ui, -apple-system, sans-serif">
                    {line}
                  </text>
                </g>
              ))}
            </g>
          );
        })}

        <rect x="28" y="328" width="984" height="50" rx="7" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
        <text x="44" y="357" fill="#0F1F38" fontSize="11.5" fontWeight="700" fontFamily="system-ui, -apple-system, sans-serif">
          Acabado corporativo en cada hoja:
        </text>
        <text x="262" y="357" fill="#334155" fontSize="11.5" fontFamily="system-ui, -apple-system, sans-serif">
          Banners institucionales · Calibri + Consolas · Bordes y filas zebra · Anchos autoajustados · Autofiltros activos
        </text>
      </svg>
    );
  }

  // architecture
  const layers = [
    {
      title: '1. Capa de Interfaz y UX (React + Tailwind CSS)',
      accent: '#1E4E8C',
      bg: '#EFF6FF',
      desc: 'Asistente 4 pasos · Editor Power Query · 5 temas WCAG AA · Centro de Ayuda · Accesibilidad semántica ARIA y teclado',
    },
    {
      title: '2. Motores Puros de Dominio (TypeScript desacoplado · Pruebas unitarias automatizadas)',
      accent: '#0F1F38',
      bg: '#FFFFFF',
      desc: 'Conciliación normativa (annexCoherence) · Suficiencia (annexSufficiency) · Vista previa viva · Diagramador · Sincronización de sesión',
    },
    {
      title: '3. Transporte Resiliente y Servicios de Interpretación (Express + Streaming NDJSON)',
      accent: '#0F766E',
      bg: '#F0FDFA',
      desc: 'Carga validada hasta 20 anexos · Progreso monotónico + Heartbeat · Reintentos controlados + Fallback de modelos · Claves solo en servidor',
    },
    {
      title: '4. Exportadores Deterministas y Persistencia Defensiva',
      accent: '#334155',
      bg: '#FFFFFF',
      desc: 'Excel multipestaña estilizado (.xlsx) · Manuales PDF y Word (.docx) con capturas y gráficos · CSV UTF-8 BOM · JSON · Respaldo local seguro',
    },
  ];

  return (
    <svg
      viewBox="0 0 1040 400"
      className="w-full h-auto block select-none"
      role="img"
      aria-label="Arquitectura por capas, resiliencia y buenas prácticas de ingeniería"
    >
      <rect x="0.75" y="0.75" width="1038.5" height="398.5" rx="8" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
      <path d="M 1 9 A 8 8 0 0 1 9 1 H 1031 A 8 8 0 0 1 1039 9 V 48 H 1 Z" fill="#0F1F38" />
      <text x="24" y="30" fill="#FFFFFF" fontSize="14" fontWeight="700" fontFamily="system-ui, -apple-system, sans-serif">
        ARQUITECTURA POR CAPAS, RESILIENCIA Y BUENAS PRÁCTICAS DE INGENIERÍA
      </text>
      <text x="1016" y="30" textAnchor="end" fill="#93C5FD" fontSize="11" fontWeight="600" fontFamily="ui-monospace, monospace">
        TYPESCRIPT ESTRICTO · DOMINIO PURO
      </text>

      {layers.map((layer, idx) => {
        const y = 70 + idx * 78;
        return (
          <g key={layer.title}>
            <rect x="28" y={y} width="984" height="66" rx="7" fill={layer.bg} stroke="#CBD5E1" strokeWidth="1.2" />
            <rect x="28" y={y} width="8" height="66" rx="3" fill={layer.accent} />
            <text x="50" y={y + 26} fill={layer.accent} fontSize="13" fontWeight="700" fontFamily="system-ui, -apple-system, sans-serif">
              {layer.title}
            </text>
            <text x="50" y={y + 47} fill="#334155" fontSize="11.4" fontFamily="system-ui, -apple-system, sans-serif">
              {layer.desc}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
