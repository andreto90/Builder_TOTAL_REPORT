export type PreviewSurfaceThemeId = 'white' | 'slate' | 'ivory' | 'ice' | 'dark';

export interface PreviewSurfaceThemeSpec {
  id: PreviewSurfaceThemeId;
  label: string;
  shortLabel: string;
  description: string;
  swatchHex: string;
  swatchBorderHex: string;
  isDark: boolean;
  /** Tailwind surface classes for the structure preview canvas */
  ui: {
    canvasBg: string;
    headerBg: string;
    headerHoverBg: string;
    headerSelectedBg: string;
    headerBorder: string;
    headerText: string;
    headerSubText: string;
    indexColBg: string;
    indexColText: string;
    rowEvenBg: string;
    rowOddBg: string;
    rowBorder: string;
    cellText: string;
    cellNumericText: string;
    cellHoverBg: string;
    cellActiveBg: string;
    cellActiveText: string;
    typeBadgeIdle: string;
    footerBg: string;
    footerBorder: string;
    footerText: string;
    footerStrongText: string;
    rawBg: string;
    rawRowEvenBg: string;
    rawRowOddBg: string;
    rawHeaderBg: string;
    rawText: string;
    rawDelimiterText: string;
    rawRulerText: string;
    splitDividerBg: string;
    splitDividerText: string;
  };
  /** Hex colors (without leading #) for styled Excel Vista_Previa_Estructura sheet */
  excel: {
    headerMetaBg: string;
    headerMetaText: string;
    headerLabelBg: string;
    headerLabelText: string;
    headerTechBg: string;
    headerTechText: string;
    indexBg: string;
    indexText: string;
    rowEvenBg: string;
    rowOddBg: string;
    cellText: string;
    borderRgb: string;
    rawBg: string;
    rawText: string;
  };
}

export const PREVIEW_THEME_STORAGE_KEY = 'totalreport_structure_preview_theme_v1';

export const PREVIEW_SURFACE_THEMES: PreviewSurfaceThemeSpec[] = [
  {
    id: 'white',
    label: 'Blanco clásico',
    shortLabel: 'Blanco',
    description: 'Fondo claro neutro de alta nitidez',
    swatchHex: '#FFFFFF',
    swatchBorderHex: '#CBD5E1',
    isDark: false,
    ui: {
      canvasBg: 'bg-white',
      headerBg: 'bg-[#F8FAFC]',
      headerHoverBg: 'bg-slate-100/90',
      headerSelectedBg: 'bg-[#EFF6FF] border-b-[#1E4E8C]',
      headerBorder: 'border-slate-300',
      headerText: 'text-slate-900',
      headerSubText: 'text-slate-500',
      indexColBg: 'bg-[#F1F5F9]',
      indexColText: 'text-slate-500',
      rowEvenBg: 'bg-white',
      rowOddBg: 'bg-slate-50/55',
      rowBorder: 'border-slate-200',
      cellText: 'text-slate-800',
      cellNumericText: 'text-slate-900',
      cellHoverBg: 'hover:bg-slate-100/60',
      cellActiveBg: 'bg-blue-50/75',
      cellActiveText: 'text-[#0F1F38]',
      typeBadgeIdle: 'border-slate-300 bg-white text-[#0F1F38] hover:border-[#1E4E8C] hover:text-[#1E4E8C]',
      footerBg: 'bg-[#F8FAFC]',
      footerBorder: 'border-slate-200',
      footerText: 'text-slate-600',
      footerStrongText: 'text-slate-800',
      rawBg: 'bg-[#FAFBFC]',
      rawRowEvenBg: 'bg-white',
      rawRowOddBg: 'bg-slate-50/70',
      rawHeaderBg: 'bg-slate-100/90',
      rawText: 'text-slate-800',
      rawDelimiterText: 'text-[#1E4E8C]',
      rawRulerText: 'text-slate-400',
      splitDividerBg: 'bg-slate-100',
      splitDividerText: 'text-slate-600',
    },
    excel: {
      headerMetaBg: 'E2E8F0',
      headerMetaText: '1E293B',
      headerLabelBg: 'F1F5F9',
      headerLabelText: '0F172A',
      headerTechBg: 'F8FAFC',
      headerTechText: '475569',
      indexBg: 'F1F5F9',
      indexText: '475569',
      rowEvenBg: 'FFFFFF',
      rowOddBg: 'F8FAFC',
      cellText: '0F172A',
      borderRgb: 'CBD5E1',
      rawBg: 'F8FAFC',
      rawText: '0F172A',
    },
  },
  {
    id: 'slate',
    label: 'Gris pizarra suave',
    shortLabel: 'Gris suave',
    description: 'Reduce brillo en jornadas largas',
    swatchHex: '#E2E8F0',
    swatchBorderHex: '#94A3B8',
    isDark: false,
    ui: {
      canvasBg: 'bg-[#EEF2F6]',
      headerBg: 'bg-[#E2E8F0]',
      headerHoverBg: 'bg-[#D6DFE9]',
      headerSelectedBg: 'bg-[#DBEAFE] border-b-[#1E4E8C]',
      headerBorder: 'border-slate-300',
      headerText: 'text-slate-900',
      headerSubText: 'text-slate-600',
      indexColBg: 'bg-[#DCE3EC]',
      indexColText: 'text-slate-600',
      rowEvenBg: 'bg-[#F1F5F9]',
      rowOddBg: 'bg-[#E6ECF3]',
      rowBorder: 'border-slate-300/80',
      cellText: 'text-slate-800',
      cellNumericText: 'text-slate-950',
      cellHoverBg: 'hover:bg-[#DCE5F0]',
      cellActiveBg: 'bg-blue-100/75',
      cellActiveText: 'text-[#0F1F38]',
      typeBadgeIdle: 'border-slate-400/80 bg-[#F8FAFC] text-[#0F1F38] hover:border-[#1E4E8C] hover:text-[#1E4E8C]',
      footerBg: 'bg-[#E2E8F0]',
      footerBorder: 'border-slate-300',
      footerText: 'text-slate-700',
      footerStrongText: 'text-slate-900',
      rawBg: 'bg-[#E8EEF5]',
      rawRowEvenBg: 'bg-[#F1F5F9]',
      rawRowOddBg: 'bg-[#E6ECF3]',
      rawHeaderBg: 'bg-[#DCE4EE]',
      rawText: 'text-slate-900',
      rawDelimiterText: 'text-[#1E4E8C]',
      rawRulerText: 'text-slate-500',
      splitDividerBg: 'bg-[#DCE4EE]',
      splitDividerText: 'text-slate-700',
    },
    excel: {
      headerMetaBg: 'CBD5E1',
      headerMetaText: '0F172A',
      headerLabelBg: 'DDE5EF',
      headerLabelText: '0F172A',
      headerTechBg: 'E8EEF5',
      headerTechText: '334155',
      indexBg: 'DCE3EC',
      indexText: '334155',
      rowEvenBg: 'F1F5F9',
      rowOddBg: 'E6ECF3',
      cellText: '0F172A',
      borderRgb: 'B8C5D6',
      rawBg: 'E8EEF5',
      rawText: '0F172A',
    },
  },
  {
    id: 'ivory',
    label: 'Papel técnico marfil',
    shortLabel: 'Marfil',
    description: 'Tono cálido tipo papel de revisión',
    swatchHex: '#F5EFE6',
    swatchBorderHex: '#D6C7B2',
    isDark: false,
    ui: {
      canvasBg: 'bg-[#FAF7F0]',
      headerBg: 'bg-[#F2ECE1]',
      headerHoverBg: 'bg-[#EAE1D2]',
      headerSelectedBg: 'bg-[#EFE4D0] border-b-[#92400E]',
      headerBorder: 'border-[#D8CEBE]',
      headerText: 'text-stone-900',
      headerSubText: 'text-stone-600',
      indexColBg: 'bg-[#EDE5D7]',
      indexColText: 'text-stone-600',
      rowEvenBg: 'bg-[#FAF7F0]',
      rowOddBg: 'bg-[#F3EDE2]',
      rowBorder: 'border-[#E3D9C9]',
      cellText: 'text-stone-800',
      cellNumericText: 'text-stone-950',
      cellHoverBg: 'hover:bg-[#ECE3D3]',
      cellActiveBg: 'bg-amber-100/65',
      cellActiveText: 'text-stone-950',
      typeBadgeIdle: 'border-[#CFC2AE] bg-[#FFFDF9] text-stone-800 hover:border-[#92400E] hover:text-[#92400E]',
      footerBg: 'bg-[#F2ECE1]',
      footerBorder: 'border-[#D8CEBE]',
      footerText: 'text-stone-700',
      footerStrongText: 'text-stone-900',
      rawBg: 'bg-[#F6F1E7]',
      rawRowEvenBg: 'bg-[#FAF7F0]',
      rawRowOddBg: 'bg-[#F2EBE0]',
      rawHeaderBg: 'bg-[#EBE2D3]',
      rawText: 'text-stone-900',
      rawDelimiterText: 'text-[#9A3412]',
      rawRulerText: 'text-stone-500',
      splitDividerBg: 'bg-[#EBE2D3]',
      splitDividerText: 'text-stone-700',
    },
    excel: {
      headerMetaBg: 'E7DEC9',
      headerMetaText: '292524',
      headerLabelBg: 'F2ECE1',
      headerLabelText: '1C1917',
      headerTechBg: 'F7F3EA',
      headerTechText: '57534E',
      indexBg: 'EDE5D7',
      indexText: '57534E',
      rowEvenBg: 'FAF7F0',
      rowOddBg: 'F3EDE2',
      cellText: '1C1917',
      borderRgb: 'D6CBB8',
      rawBg: 'F5EFE4',
      rawText: '1C1917',
    },
  },
  {
    id: 'ice',
    label: 'Azul institucional tenue',
    shortLabel: 'Azul tenue',
    description: 'Contraste suave alineado a TÓTAL REPORT®',
    swatchHex: '#DBEAFE',
    swatchBorderHex: '#93C5FD',
    isDark: false,
    ui: {
      canvasBg: 'bg-[#F0F6FC]',
      headerBg: 'bg-[#DFECF9]',
      headerHoverBg: 'bg-[#D1E3F6]',
      headerSelectedBg: 'bg-[#CBE0F7] border-b-[#1E4E8C]',
      headerBorder: 'border-[#BFD6EE]',
      headerText: 'text-[#0F1F38]',
      headerSubText: 'text-slate-600',
      indexColBg: 'bg-[#D6E6F6]',
      indexColText: 'text-[#1E4E8C]',
      rowEvenBg: 'bg-[#F3F8FD]',
      rowOddBg: 'bg-[#E8F1FA]',
      rowBorder: 'border-[#CBE0F2]',
      cellText: 'text-[#0F1F38]',
      cellNumericText: 'text-[#0B172A]',
      cellHoverBg: 'hover:bg-[#DCEAF7]',
      cellActiveBg: 'bg-[#CBE0F7]/75',
      cellActiveText: 'text-[#0F1F38]',
      typeBadgeIdle: 'border-[#9EC0E6] bg-white text-[#0F1F38] hover:border-[#1E4E8C] hover:text-[#1E4E8C]',
      footerBg: 'bg-[#DFECF9]',
      footerBorder: 'border-[#BFD6EE]',
      footerText: 'text-[#1E3A5F]',
      footerStrongText: 'text-[#0F1F38]',
      rawBg: 'bg-[#EBF3FB]',
      rawRowEvenBg: 'bg-[#F3F8FD]',
      rawRowOddBg: 'bg-[#E7F0FA]',
      rawHeaderBg: 'bg-[#D7E6F6]',
      rawText: 'text-[#0F1F38]',
      rawDelimiterText: 'text-[#1D4ED8]',
      rawRulerText: 'text-slate-500',
      splitDividerBg: 'bg-[#D7E6F6]',
      splitDividerText: 'text-[#0F1F38]',
    },
    excel: {
      headerMetaBg: 'CBE0F5',
      headerMetaText: '0F1F38',
      headerLabelBg: 'DFECF9',
      headerLabelText: '0F1F38',
      headerTechBg: 'EBF3FB',
      headerTechText: '1E4E8C',
      indexBg: 'D6E6F6',
      indexText: '1E4E8C',
      rowEvenBg: 'F3F8FD',
      rowOddBg: 'E8F1FA',
      cellText: '0F1F38',
      borderRgb: 'B4CCE6',
      rawBg: 'EBF3FB',
      rawText: '0F1F38',
    },
  },
  {
    id: 'dark',
    label: 'Oscuro técnico',
    shortLabel: 'Oscuro',
    description: 'Alto contraste en modo nocturno',
    swatchHex: '#0F172A',
    swatchBorderHex: '#475569',
    isDark: true,
    ui: {
      canvasBg: 'bg-[#0F172A]',
      headerBg: 'bg-[#1E293B]',
      headerHoverBg: 'bg-[#26354C]',
      headerSelectedBg: 'bg-[#1D3557] border-b-[#60A5FA]',
      headerBorder: 'border-slate-700',
      headerText: 'text-slate-100',
      headerSubText: 'text-slate-400',
      indexColBg: 'bg-[#162033]',
      indexColText: 'text-slate-400',
      rowEvenBg: 'bg-[#0F172A]',
      rowOddBg: 'bg-[#152036]',
      rowBorder: 'border-slate-800',
      cellText: 'text-slate-200',
      cellNumericText: 'text-white',
      cellHoverBg: 'hover:bg-[#1E2E47]',
      cellActiveBg: 'bg-[#1D3557]/80',
      cellActiveText: 'text-blue-100',
      typeBadgeIdle: 'border-slate-600 bg-[#0F172A] text-blue-200 hover:border-blue-400 hover:text-white',
      footerBg: 'bg-[#162033]',
      footerBorder: 'border-slate-700',
      footerText: 'text-slate-300',
      footerStrongText: 'text-white',
      rawBg: 'bg-[#0B1220]',
      rawRowEvenBg: 'bg-[#0F172A]',
      rawRowOddBg: 'bg-[#152036]',
      rawHeaderBg: 'bg-[#1E293B]',
      rawText: 'text-slate-100',
      rawDelimiterText: 'text-sky-400',
      rawRulerText: 'text-slate-500',
      splitDividerBg: 'bg-[#1E293B]',
      splitDividerText: 'text-slate-300',
    },
    excel: {
      headerMetaBg: '1E293B',
      headerMetaText: '93C5FD',
      headerLabelBg: '1E293B',
      headerLabelText: 'F8FAFC',
      headerTechBg: '162033',
      headerTechText: 'CBD5E1',
      indexBg: '162033',
      indexText: '94A3B8',
      rowEvenBg: '0F172A',
      rowOddBg: '152036',
      cellText: 'F1F5F9',
      borderRgb: '334155',
      rawBg: '0F172A',
      rawText: 'E2E8F0',
    },
  },
];

export function getPreviewSurfaceTheme(
  id?: PreviewSurfaceThemeId | string | null
): PreviewSurfaceThemeSpec {
  return (
    PREVIEW_SURFACE_THEMES.find((t) => t.id === id) || PREVIEW_SURFACE_THEMES[0]
  );
}

export function loadPersistedPreviewSurfaceThemeId(): PreviewSurfaceThemeId {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'white';
    const raw = window.localStorage.getItem(PREVIEW_THEME_STORAGE_KEY);
    if (PREVIEW_SURFACE_THEMES.some((t) => t.id === raw)) {
      return raw as PreviewSurfaceThemeId;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return 'white';
}

export function savePersistedPreviewSurfaceThemeId(id: PreviewSurfaceThemeId): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PREVIEW_THEME_STORAGE_KEY, id);
    }
  } catch {
    // Ignore storage access restrictions
  }
}
