import type React from 'react';

interface LitSiftLogoProps {
  size?: number;
  className?: string;
  showText?: boolean;
}

export const LitSiftLogo: React.FC<LitSiftLogoProps> = ({
  size = 20,
  className = '',
  showText = false,
}) => {
  return (
    <div
      className={`inline-flex items-center space-x-2 select-none ${className}`}
    >
      {/* litsift Vector Icon: Sieve & Paper/Insight Node */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="flex-shrink-0"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id="litsift-grad-primary"
            x1="4"
            y1="4"
            x2="28"
            y2="28"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="50%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#6366f1" />
          </linearGradient>
        </defs>

        {/* Outer subtle backdrop */}
        <circle cx="16" cy="16" r="14" fill="#0284c7" fillOpacity="0.08" />

        {/* Funnel / Sieve lines */}
        <path
          d="M 8 9 L 24 9 L 19 17 L 19 23 L 13 23 L 13 17 Z"
          stroke="url(#litsift-grad-primary)"
          strokeWidth="2"
          strokeLinejoin="round"
          fill="none"
        />

        {/* Extracted Paper / Core Insight Node */}
        <circle cx="16" cy="15" r="2" fill="#38bdf8" />
        <line
          x1="16"
          y1="23"
          x2="16"
          y2="25"
          stroke="#38bdf8"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>

      {/* Brand Wordmark */}
      {showText && (
        <span className="font-bold text-white text-sm tracking-wide">
          litsift
        </span>
      )}
    </div>
  );
};

export default LitSiftLogo;
