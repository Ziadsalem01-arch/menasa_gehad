import React, { useEffect, useState } from 'react';

interface WhaleLogoProps {
  className?: string;
  size?: number;
  variant?: 'blue' | 'navy' | 'gold';
}

export const WhaleLogo: React.FC<WhaleLogoProps> = ({
  className = '',
  size = 36,
  variant = 'blue',
}) => {
  const fill = variant === 'navy' ? 'var(--bg-main)' : 'var(--blue-accent)';
  return (
    <svg
      viewBox="0 0 400 440"
      width={size}
      height={size}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="255" cy="42" r="15" fill={fill} />
      <circle cx="322" cy="30" r="21" fill={fill} />
      <circle cx="298" cy="84" r="13" fill={fill} />
      <path
        d="M222 102 C214 96 202 100 198 110 L185 138 C118 148 68 205 68 275 C68 352 130 415 208 415 C265 415 314 380 335 330"
        stroke={fill}
        strokeWidth="24"
        strokeLinecap="round"
      />
      <path
        d="M222 102 L292 134 C302 139 306 151 301 161 L288 189 C322 212 342 246 346 286"
        stroke={fill}
        strokeWidth="24"
        strokeLinecap="round"
      />
      <path
        d="M122 332 C108 272 145 205 215 192 L222 162 C238 164 252 178 256 196 C295 212 318 248 318 282 L225 274 C215 305 232 335 268 345 C295 322 332 322 355 342 C332 365 305 372 285 365 C272 385 245 398 215 395 C235 372 242 352 238 338 C192 365 138 362 105 335 C135 342 168 340 195 325 C165 328 140 332 122 332 Z"
        fill={fill}
      />
    </svg>
  );
};

interface TeacherPortraitProps {
  src?: string;
  alt?: string;
  className?: string;
  compact?: boolean;
}

export const TeacherPortrait: React.FC<TeacherPortraitProps> = ({
  src,
  alt = 'Gehad EL-Masry',
  className = '',
  compact = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedSrc = src ? src.trim() : '';

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || imgFailed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#202124] text-center select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        <WhaleLogo size={compact ? 30 : 62} variant="blue" />
        {!compact && (
          <div className="mt-2 px-2">
            <p className="text-xs font-bold tracking-wide text-[#EAECEF]" dir="ltr">
              Gehad EL-Masry
            </p>
            <p className="text-[11px] text-[#8AB4F8] mt-0.5">حيتان الكيمياء والعلوم</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`object-cover ${className}`}
    />
  );
};

export const ChemistryMotifBackground: React.FC = () => (
  <div
    className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-[0.02]"
    aria-hidden="true"
  >
    <svg
      className="absolute -top-20 -left-20 w-[460px] h-[460px] text-[#8AB4F8]"
      viewBox="0 0 240 240"
      fill="none"
    >
      <polygon
        points="120,25 180,60 180,130 120,165 60,130 60,60"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <polygon
        points="120,45 162,70 162,120 120,145 78,120 78,70"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="4 4"
      />
      <circle cx="120" cy="25" r="5" fill="currentColor" />
      <circle cx="180" cy="60" r="5" fill="currentColor" />
      <circle cx="180" cy="130" r="5" fill="currentColor" />
      <circle cx="120" cy="165" r="5" fill="currentColor" />
      <circle cx="60" cy="130" r="5" fill="currentColor" />
      <circle cx="60" cy="60" r="5" fill="currentColor" />
      <line x1="180" y1="60" x2="225" y2="35" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="225" cy="35" r="6" stroke="currentColor" strokeWidth="1.5" />
    </svg>

    <div className="absolute inset-0 flex items-center justify-center opacity-60">
      <WhaleLogo size={420} variant="blue" />
    </div>
  </div>
);
