import React, { useId } from 'react';

interface IupodOfficialLogoProps {
  /** 'full' includes the "ILOILO UNIFIED PMOC ONLINE DATABASE" tagline; 'compact' renders just the i-UPOD mark */
  variant?: 'full' | 'compact';
  /** Automatically lightens the tagline ink when displayed on dark workspace themes */
  darkSurface?: boolean;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
}

export const IupodOfficialLogo: React.FC<IupodOfficialLogoProps> = ({
  variant = 'full',
  darkSurface = false,
  className = 'h-10 w-auto',
  style,
  title = 'i-UPOD — Iloilo Unified PMOC Online Database',
}) => {
  const uid = useId().replace(/:/g, '');
  const tealId = `iupod-teal-${uid}`;
  const uGradId = `iupod-u-${uid}`;
  const circuitId = `iupod-circuit-${uid}`;
  const heartId = `iupod-heart-${uid}`;
  const podId = `iupod-pod-${uid}`;

  const isFull = variant === 'full';
  const viewBox = isFull ? '0 0 680 248' : '0 0 680 202';
  const subtitleColor = darkSurface ? '#e2e8f0' : '#152340';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      fill="none"
      role="img"
      aria-label={title}
      shapeRendering="geometricPrecision"
      textRendering="geometricPrecision"
      className={className}
      style={style}
    >
      <title>{title}</title>
      <defs>
        <linearGradient id={tealId} x1="0" y1="45" x2="0" y2="195" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0ec794" />
          <stop offset="48%" stopColor="#00908a" />
          <stop offset="100%" stopColor="#005566" />
        </linearGradient>
        <linearGradient id={uGradId} x1="238" y1="44" x2="238" y2="198" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#14cc97" />
          <stop offset="52%" stopColor="#008987" />
          <stop offset="100%" stopColor="#004e60" />
        </linearGradient>
        <linearGradient id={circuitId} x1="185" y1="70" x2="290" y2="188" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#a7f3d0" />
          <stop offset="100%" stopColor="#5eead4" />
        </linearGradient>
        <linearGradient id={heartId} x1="238" y1="8" x2="238" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ff4d6d" />
          <stop offset="100%" stopColor="#d61f45" />
        </linearGradient>
        <linearGradient id={podId} x1="314" y1="128" x2="658" y2="128" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e53958" />
          <stop offset="36%" stopColor="#f15b38" />
          <stop offset="72%" stopColor="#f6881f" />
          <stop offset="100%" stopColor="#fbb414" />
        </linearGradient>
      </defs>

      {/* Lowercase "i" */}
      <circle cx="72" cy="60" r="16.5" fill={`url(#${tealId})`} />
      <rect x="57" y="88" width="30" height="104" rx="2.5" fill={`url(#${tealId})`} />

      {/* Hyphen "-" */}
      <rect x="104" y="130" width="52" height="23" rx="2.5" fill={`url(#${tealId})`} />

      {/* Twin Warm Signal Arcs above the U */}
      <path
        d="M198 56 C214 38, 262 38, 278 56"
        stroke="#ee4458"
        strokeWidth="4.5"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M204 63 C218 48, 258 48, 272 63"
        stroke="#f7b035"
        strokeWidth="3.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Smaller Left Heart */}
      <path
        d="M189 44 C189 44, 175 35, 175 26 C175 21, 179 18, 183.5 18 C186.2 18, 188.2 19.6, 189 21.6 C189.8 19.6, 191.8 18, 194.5 18 C199 18, 203 21, 203 26 C203 35, 189 44, 189 44 Z"
        fill={`url(#${heartId})`}
        stroke="#f7b733"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />

      {/* Primary Center Heart */}
      <path
        d="M238 52 C238 52, 214 36.5, 214 22.5 C214 14.2, 220.4 9, 227.5 9 C232.3 9, 236.2 11.8, 238 15.6 C239.8 11.8, 243.7 9, 248.5 9 C255.6 9, 262 14.2, 262 22.5 C262 36.5, 238 52, 238 52 Z"
        fill={`url(#${heartId})`}
        stroke="#f7b733"
        strokeWidth="4.2"
        strokeLinejoin="round"
      />
      <path
        d="M223 19 C224.5 15.5, 228 14.5, 230.5 16"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.65"
      />

      {/* Stylized Circuit-U Cradle */}
      <path
        d="M172 54 C184 54, 195 62, 199 75 L199 124 C199 148, 216 164, 238 164 C260 164, 277 148, 277 124 L277 75 C281 62, 292 54, 304 54 L304 126 C304 167, 276 196, 238 196 C200 196, 172 167, 172 126 Z"
        fill={`url(#${uGradId})`}
      />

      {/* Glowing Circuit Traces & Nodes inside the U */}
      <g
        stroke={`url(#${circuitId})`}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <path d="M210 100 L192 100 L184 92 L184 72" />
        <path d="M210 118 L189 118 L182 125 L182 142" />
        <path d="M210 135 L197 135 L190 144 L190 154" />
        <path d="M266 100 L284 100 L292 92 L292 72" />
        <path d="M266 118 L287 118 L294 125 L294 142" />
        <path d="M266 135 L279 135 L286 144 L286 154" />
        <path d="M228 153 L228 171 L219 180" />
        <path d="M238 154 L238 184" />
        <path d="M248 153 L248 171 L257 180" />
      </g>
      <g fill="#7efbe0">
        <circle cx="184" cy="72" r="3.1" />
        <circle cx="182" cy="142" r="3.1" />
        <circle cx="190" cy="154" r="2.7" />
        <circle cx="292" cy="72" r="3.1" />
        <circle cx="294" cy="142" r="3.1" />
        <circle cx="286" cy="154" r="2.7" />
        <circle cx="219" cy="180" r="3.1" />
        <circle cx="238" cy="184" r="3.4" />
        <circle cx="257" cy="180" r="3.1" />
      </g>

      {/* 3-Tier Database Cylinder Stack */}
      <g>
        <path
          d="M211 84 L211 143 C211 150.5, 223.1 155, 238 155 C252.9 155, 265 150.5, 265 143 L265 84 Z"
          fill="#ffffff"
          stroke="#006d77"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        <path
          d="M212.5 103 C217 108, 226.5 110.5, 238 110.5 C249.5 110.5, 259 108, 263.5 103 L263.5 119 C259 124, 249.5 126.5, 238 126.5 C226.5 126.5, 217 124, 212.5 119 Z"
          fill="#e6fffa"
        />
        <ellipse
          cx="238"
          cy="84"
          rx="27"
          ry="10.5"
          fill="#f0fdfa"
          stroke="#006d77"
          strokeWidth="3.2"
        />
        <ellipse
          cx="238"
          cy="84"
          rx="18"
          ry="5.5"
          fill="none"
          stroke="#14b8a6"
          strokeWidth="1.6"
          opacity="0.65"
        />
        <path
          d="M211 103 C211 110.5, 223.1 115, 238 115 C252.9 115, 265 110.5, 265 103"
          stroke="#006d77"
          strokeWidth="3.2"
          fill="none"
        />
        <path
          d="M211 123 C211 130.5, 223.1 135, 238 135 C252.9 135, 265 130.5, 265 123"
          stroke="#006d77"
          strokeWidth="3.2"
          fill="none"
        />
        <g fill="#0d9488">
          <circle cx="250" cy="102" r="2.2" />
          <circle cx="257" cy="100" r="2.2" />
          <circle cx="250" cy="122" r="2.2" />
          <circle cx="257" cy="120" r="2.2" />
          <circle cx="250" cy="142" r="2.2" />
          <circle cx="257" cy="140" r="2.2" />
        </g>
      </g>

      {/* Bold Geometric "POD" */}
      <g fill={`url(#${podId})`}>
        <path
          fillRule="evenodd"
          d="M316 68 L368 68 C397 68, 415 84, 415 109 C415 134, 397 150, 368 150 L345 150 L345 192 L316 192 Z M345 92 L345 126 L366 126 C379 126, 386 119, 386 109 C386 99, 379 92, 366 92 Z"
        />
        <path
          fillRule="evenodd"
          d="M476 64 C514 64, 538 91, 538 130 C538 169, 514 196, 476 196 C438 196, 414 169, 414 130 C414 91, 438 64, 476 64 Z M476 90 C455 90, 444 106, 444 130 C444 154, 455 170, 476 170 C497 170, 508 154, 508 130 C508 106, 497 90, 476 90 Z"
        />
        <path
          fillRule="evenodd"
          d="M552 68 L595 68 C634 68, 658 92, 658 130 C658 168, 634 192, 595 192 L552 192 Z M581 93 L581 167 L595 167 C616 167, 628 153, 628 130 C628 107, 616 93, 595 93 Z"
        />
      </g>

      {/* Official Tagline */}
      {isFull && (
        <text
          x="356"
          y="233"
          textAnchor="middle"
          fill={subtitleColor}
          fontFamily="'Outfit', 'DM Sans', system-ui, -apple-system, sans-serif"
          fontSize="25.5"
          fontWeight="700"
          letterSpacing="1.6"
        >
          ILOILO UNIFIED PMOC ONLINE DATABASE
        </text>
      )}
    </svg>
  );
};
