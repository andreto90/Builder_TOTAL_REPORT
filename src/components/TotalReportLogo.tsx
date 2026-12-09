import React from 'react';

export const DRIVE_LOGO_FALLBACK_URL =
  'https://lh3.googleusercontent.com/d/1J9Vz7xITde6OJueH7t3h4GMC6Kii8GWm';

interface TotalReportLogoProps {
  className?: string;
  alt?: string;
}

export const TotalReportLogo: React.FC<TotalReportLogoProps> = ({
  className = 'w-10 h-10 object-contain shrink-0',
  alt = 'Logo TÓTAL REPORT®',
}) => {
  return (
    <img
      src="/logo-total-report.png"
      onError={(e) => {
        const target = e.currentTarget;
        if (target.src !== DRIVE_LOGO_FALLBACK_URL) {
          target.src = DRIVE_LOGO_FALLBACK_URL;
        }
      }}
      alt={alt}
      className={className}
    />
  );
};

interface TotaliaBrandLockupProps {
  title?: string;
  subtitle?: string;
  darkBg?: boolean;
  logoClassName?: string;
}

export const TotaliaBrandLockup: React.FC<TotaliaBrandLockupProps> = ({
  title = 'TOTALiA®',
  subtitle,
  darkBg = false,
  logoClassName = 'w-8 h-8 object-contain shrink-0',
}) => {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div
        className={`rounded-lg p-1.5 flex items-center justify-center shrink-0 transition-transform duration-200 ${
          darkBg
            ? 'bg-gradient-to-br from-white/15 to-white/5 border border-white/20 shadow-sm'
            : 'bg-gradient-to-br from-white to-slate-100 border border-slate-200/90 shadow-xs'
        }`}
      >
        <TotalReportLogo
          className={logoClassName}
          alt="Logo TOTALiA® · TÓTAL REPORT®"
        />
      </div>
      <div className="min-w-0">
        <div
          className={`text-sm font-bold tracking-tight flex items-center gap-2 ${
            darkBg ? 'text-white' : 'text-[#0F1F38]'
          }`}
        >
          <span>{title}</span>
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded-md tracking-wide ${
              darkBg
                ? 'bg-[#1E4E8C] text-blue-100 border border-blue-400/30'
                : 'bg-blue-50 text-[#1E4E8C] border border-blue-200'
            }`}
          >
            Asistente Inteligente
          </span>
        </div>
        {subtitle && (
          <p
            className={`text-[11px] truncate mt-0.5 ${
              darkBg ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};

