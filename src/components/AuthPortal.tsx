import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useIUPOD } from '../context/IUPODContext';
import {
  IloiloDistrictMap,
  normalizeIloiloLguName,
} from './IloiloDistrictMap';
import { IloiloMapLgu } from '../data/iloiloMapPaths';
import { isSafeImageUrl } from '../utils/pmocUtils';
import { getFactsForDateAndMunicipality } from '../data/pmocCalendarFacts';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import {
  userCanSignInAtDistrict,
  userCanSignInAtMunicipality,
  userCanSignInAtProvince,
} from '../utils/staffScopeUtils';
import {
  ShieldCheck,
  Smartphone,
  AlertCircle,
  Loader2,
  MapPin,
  UserPlus,
  X,
  CornerDownLeft,
  Eye,
  EyeOff,
  Sparkles,
  BookmarkCheck,
  ArrowRight,
  FlaskConical,
  Cake,
  Calendar,
  Award,
  BarChart3,
  Download,
} from 'lucide-react';
import { usePwaInstall } from '../hooks/usePwaInstall';
import {
  clearSavedRecentCouple,
  loadSavedRecentCouple,
  saveRecentCouple,
  SavedRecentCouple,
} from '../utils/recentCoupleStorage';
import { fetchIntakeBundleByCode } from '../lib/supabaseService';
import { formatDateMmDdYyyy } from '../utils/dateFormat';

import type { LogoOriginRect } from './LoginCardFlipTransition';

interface AuthPortalProps {
  forceSandboxMode?: boolean;
  onLaunchPhoneIntake: (code: string, party?: 'groom' | 'bride' | null) => void;
  onLaunchProvincialApply?: () => void;
  onVerifyCertificate?: (query: string) => void;
  onOpenPublicDashboard?: () => void;
  onBeginLogoCardTransition?: (originRect: LogoOriginRect) => Promise<void>;
}

type PromptScopeMode = 'municipality' | 'district' | 'province' | null;

type RingCollisionOutcome = 'interlock' | 'heart_burst' | 'spark_flash' | 'confetti_hop';

const RING_COLLISION_OUTCOMES: RingCollisionOutcome[] = [
  'interlock',
  'heart_burst',
  'spark_flash',
  'confetti_hop',
];

const BURST_HEARTS = [
  { id: 'h1', dx: -32, dy: -38, delay: 0.9, duration: 1.4, scale: 0.95, color: '#fb7185' },
  { id: 'h2', dx: -14, dy: -52, delay: 0.95, duration: 1.48, scale: 1.18, color: '#f43f5e' },
  { id: 'h3', dx: 14, dy: -54, delay: 0.92, duration: 1.45, scale: 1.08, color: '#ec4899' },
  { id: 'h4', dx: 34, dy: -36, delay: 0.98, duration: 1.38, scale: 0.92, color: '#fb7185' },
  { id: 'h5', dx: 0, dy: -42, delay: 1.04, duration: 1.42, scale: 0.88, color: '#fda4af' },
  { id: 'h6', dx: -22, dy: -28, delay: 1.1, duration: 1.32, scale: 0.82, color: '#f472b6' },
  { id: 'h7', dx: 24, dy: -46, delay: 1.18, duration: 1.28, scale: 0.96, color: '#f43f5e' },
  { id: 'h8', dx: -6, dy: -60, delay: 1.24, duration: 1.25, scale: 1.02, color: '#fb7185' },
  { id: 'h9', dx: 8, dy: -32, delay: 1.32, duration: 1.18, scale: 0.78, color: '#fda4af' },
  { id: 'h10', dx: -28, dy: -48, delay: 1.36, duration: 1.15, scale: 0.86, color: '#ec4899' },
];

const SPARK_RAYS = [
  { id: 's1', angle: -160, dist: 34 },
  { id: 's2', angle: -132, dist: 42 },
  { id: 's3', angle: -108, dist: 46 },
  { id: 's4', angle: -90, dist: 48 },
  { id: 's5', angle: -72, dist: 46 },
  { id: 's6', angle: -48, dist: 42 },
  { id: 's7', angle: -20, dist: 34 },
  { id: 's8', angle: 22, dist: 28 },
  { id: 's9', angle: 158, dist: 28 },
  { id: 's10', angle: -90, dist: 32 },
];

const SPARK_TWINKLES = [
  { id: 'tw1', x: -34, y: -24, delay: 1.08, size: 12 },
  { id: 'tw2', x: 34, y: -22, delay: 1.16, size: 11 },
  { id: 'tw3', x: -16, y: -42, delay: 1.24, size: 14 },
  { id: 'tw4', x: 18, y: -40, delay: 1.32, size: 12 },
  { id: 'tw5', x: 0, y: -28, delay: 1.44, size: 15 },
  { id: 'tw6', x: 28, y: -8, delay: 1.5, size: 10 },
];

const CONFETTI_FLECKS = [
  { id: 'c1', dx: -44, dy: -40, rot: -165, delay: 0.88, color: '#f59e0b' },
  { id: 'c2', dx: -24, dy: -54, rot: 130, delay: 0.91, color: '#fb7185' },
  { id: 'c3', dx: -5, dy: -58, rot: -105, delay: 0.94, color: '#38bdf8' },
  { id: 'c4', dx: 16, dy: -54, rot: 155, delay: 0.92, color: '#34d399' },
  { id: 'c5', dx: 40, dy: -40, rot: -140, delay: 0.96, color: '#a78bfa' },
  { id: 'c6', dx: 48, dy: -20, rot: 115, delay: 0.99, color: '#facc15' },
  { id: 'c7', dx: -48, dy: -18, rot: 145, delay: 1.02, color: '#f472b6' },
  { id: 'c8', dx: 8, dy: -42, rot: -180, delay: 1.05, color: '#fb923c' },
  { id: 'c9', dx: -32, dy: -48, rot: 160, delay: 1.14, color: '#38bdf8' },
  { id: 'c10', dx: 28, dy: -48, rot: -150, delay: 1.18, color: '#f59e0b' },
  { id: 'c11', dx: -12, dy: -44, rot: 125, delay: 1.22, color: '#34d399' },
  { id: 'c12', dx: 18, dy: -34, rot: -120, delay: 1.26, color: '#fb7185' },
];

const PasswordBoxGlowAura: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;
  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none absolute -inset-6 rounded-3xl z-0"
      style={{
        background:
          'radial-gradient(ellipse at center, rgba(251,191,36,0.52) 0%, rgba(16,185,129,0.28) 42%, rgba(251,191,36,0) 72%)',
        willChange: 'transform, opacity',
      }}
      initial={{ opacity: 0, scale: 0.86 }}
      animate={{
        opacity: [0, 0.95, 0.72, 0],
        scale: [0.86, 1.14, 1.24, 1.3],
      }}
      transition={{
        duration: 1.05,
        times: [0, 0.34, 0.62, 1],
        ease: [0.22, 1, 0.36, 1],
      }}
    />
  );
};

const PasswordBoxRingCollision: React.FC<{
  active: boolean;
  outcome: RingCollisionOutcome;
}> = ({ active, outcome }) => {
  if (!active) return null;

  const isInterlock = outcome === 'interlock';
  const isConfettiHop = outcome === 'confetti_hop';

  const leftXKeyframes = isInterlock
    ? [-112, -11, -20, -5.5, -5.5, -5.5]
    : isConfettiHop
    ? [-112, -11, -22, -11, -16, -11, -13, -11]
    : [-112, -11, -22, -11, -12, -11];
  const rightXKeyframes = isInterlock
    ? [112, 11, 20, 5.5, 5.5, 5.5]
    : isConfettiHop
    ? [112, 11, 22, 11, 16, 11, 13, 11]
    : [112, 11, 22, 11, 12, 11];
  const ringYKeyframes = isConfettiHop
    ? [0, 0, -15, 0, -10, 0, -5, 0]
    : [0, 0, -6, 0, -2, 0];
  const ringTimes = isConfettiHop
    ? [0, 0.35, 0.46, 0.58, 0.7, 0.81, 0.91, 1]
    : [0, 0.35, 0.46, 0.62, 0.82, 1];

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 overflow-visible z-20"
    >
      {/* Subtle golden unlock border highlight */}
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: [0, 1, 0.85, 1], scale: 1 }}
        transition={{ duration: 1.5, delay: 0.84, ease: 'easeOut' }}
        className="absolute -inset-[2px] rounded-[13px] border border-amber-400/80 shadow-[0_0_18px_rgba(251,191,36,0.3)]"
      />

      {/* Rolling track right along the top rim of the password box */}
      <div className="absolute -top-8 left-1/2 -translate-x-1/2 w-full h-10 flex items-center justify-center overflow-visible">
        {/* Left Gold Wedding Ring rolling in from left edge */}
        <motion.svg
          viewBox="0 0 36 36"
          className="absolute w-7 h-7 overflow-visible drop-shadow-xs"
          initial={{ x: -112, y: 0, rotate: -420, opacity: 0, scale: 0.85 }}
          animate={{
            x: leftXKeyframes,
            y: ringYKeyframes,
            rotate: isConfettiHop
              ? [-420, 0, -18, 0, -10, 0, -5, 0]
              : [-420, 0, -18, 0, -4, 0],
            opacity: isConfettiHop
              ? [0, 1, 1, 1, 1, 1, 1, 1]
              : [0, 1, 1, 1, 1, 1],
            scale: isConfettiHop
              ? [0.85, 1.06, 0.96, 1.08, 0.98, 1.05, 0.99, 1]
              : [0.85, 1.06, 0.96, 1.08, 1.02, 1],
          }}
          transition={{
            duration: 2.45,
            times: ringTimes,
            ease: 'easeOut',
          }}
        >
          <defs>
            <linearGradient id="iupodGoldBand" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="48%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <circle
            cx="18"
            cy="19"
            r="10.5"
            fill="none"
            stroke="url(#iupodGoldBand)"
            strokeWidth="4.2"
          />
          <path
            d="M11 13.5 A9 9 0 0 1 20 10.5"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.85"
          />
        </motion.svg>

        {/* Right Platinum / Rose-Gold Diamond Ring rolling in from right edge */}
        <motion.svg
          viewBox="0 0 36 36"
          className="absolute w-7 h-7 overflow-visible drop-shadow-xs"
          initial={{ x: 112, y: 0, rotate: 420, opacity: 0, scale: 0.85 }}
          animate={{
            x: rightXKeyframes,
            y: ringYKeyframes,
            rotate: isConfettiHop
              ? [420, 0, 18, 0, 10, 0, 5, 0]
              : [420, 0, 18, 0, 4, 0],
            opacity: isConfettiHop
              ? [0, 1, 1, 1, 1, 1, 1, 1]
              : [0, 1, 1, 1, 1, 1],
            scale: isConfettiHop
              ? [0.85, 1.06, 0.96, 1.08, 0.98, 1.05, 0.99, 1]
              : [0.85, 1.06, 0.96, 1.08, 1.02, 1],
          }}
          transition={{
            duration: 2.45,
            times: ringTimes,
            ease: 'easeOut',
          }}
        >
          <defs>
            <linearGradient id="iupodRoseBand" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffe4e6" />
              <stop offset="50%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#be123c" />
            </linearGradient>
          </defs>
          <circle
            cx="18"
            cy="19"
            r="10.5"
            fill="none"
            stroke="url(#iupodRoseBand)"
            strokeWidth="4"
          />
          {/* Solitaire Diamond Crown */}
          <polygon
            points="18,2.5 23,7.5 18,12 13,7.5"
            fill="#e0f2fe"
            stroke="#0284c7"
            strokeWidth="1"
          />
          <polygon points="18,4 21,7.5 18,10 15,7.5" fill="#ffffff" opacity="0.9" />
        </motion.svg>

        {/* Outcome 1: Golden Interlock Halo & Star Gleam */}
        {outcome === 'interlock' && (
          <>
            <motion.div
              className="absolute w-16 h-16 rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(251,191,36,0.58) 0%, rgba(251,113,133,0.24) 52%, rgba(251,191,36,0) 76%)',
              }}
              initial={{ scale: 0.2, opacity: 0 }}
              animate={{ scale: [0.2, 1.5, 1.18, 1.4, 1.15], opacity: [0, 0.95, 0.65, 0.9, 0.55] }}
              transition={{ duration: 1.58, delay: 0.88, ease: 'easeOut' }}
            />
            <motion.div
              className="absolute w-14 h-14 rounded-full border border-amber-300/80"
              initial={{ scale: 0.35, opacity: 0 }}
              animate={{ scale: [0.35, 1.45, 1.7], opacity: [0, 0.85, 0] }}
              transition={{ duration: 1.15, delay: 1.15, ease: 'easeOut' }}
            />
            <motion.svg
              viewBox="0 0 28 28"
              className="absolute -top-2.5 w-6 h-6"
              initial={{ scale: 0, opacity: 0, rotate: -25 }}
              animate={{
                scale: [0, 1.4, 0.92, 1.25, 0.96, 1.1],
                opacity: [0, 1, 0.85, 1, 0.9, 0.95],
                rotate: [-25, 12, 22, 35],
              }}
              transition={{ duration: 1.52, delay: 0.94, ease: 'easeOut' }}
            >
              <path
                d="M14 1 L16.8 11.2 L27 14 L16.8 16.8 L14 27 L11.2 16.8 L1 14 L11.2 11.2 Z"
                fill="#fef08a"
                stroke="#f59e0b"
                strokeWidth="0.8"
              />
            </motion.svg>
            <motion.svg
              viewBox="0 0 20 20"
              className="absolute -top-5 -left-2 w-4 h-4"
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: [0, 1.15, 0.7, 1.05, 0], opacity: [0, 0.95, 0.7, 0.9, 0] }}
              transition={{ duration: 1.2, delay: 1.22, ease: 'easeOut' }}
            >
              <path d="M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z" fill="#fde68a" />
            </motion.svg>
            <motion.svg
              viewBox="0 0 20 20"
              className="absolute -top-4 left-6 w-3.5 h-3.5"
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: [0, 1.1, 0.75, 1, 0], opacity: [0, 0.9, 0.7, 0.85, 0] }}
              transition={{ duration: 1.15, delay: 1.38, ease: 'easeOut' }}
            >
              <path d="M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z" fill="#fecdd3" />
            </motion.svg>
          </>
        )}

        {/* Outcome 2: Floating Hearts Fountain */}
        {outcome === 'heart_burst' &&
          BURST_HEARTS.map((h) => (
            <motion.svg
              key={h.id}
              viewBox="0 0 24 24"
              className="absolute w-3.5 h-3.5"
              initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
              animate={{
                x: [0, h.dx * 0.55, h.dx],
                y: [0, h.dy * 0.62, h.dy],
                scale: [0, h.scale * 1.18, h.scale * 0.95, h.scale * 0.65],
                opacity: [0, 1, 0.92, 0],
              }}
              transition={{ duration: h.duration, delay: h.delay, ease: 'easeOut' }}
            >
              <path
                d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                fill={h.color}
              />
            </motion.svg>
          ))}

        {/* Outcome 3: Champagne Starlight Shockwave & Radial Sparks */}
        {outcome === 'spark_flash' && (
          <>
            <motion.div
              className="absolute w-14 h-14 rounded-full border-2 border-amber-400/90"
              initial={{ scale: 0.1, opacity: 0 }}
              animate={{ scale: [0.1, 1.65], opacity: [0, 0.95, 0] }}
              transition={{ duration: 0.95, delay: 0.86, ease: 'easeOut' }}
            />
            <motion.div
              className="absolute w-14 h-14 rounded-full border border-amber-300/80"
              initial={{ scale: 0.15, opacity: 0 }}
              animate={{ scale: [0.15, 1.9], opacity: [0, 0.8, 0] }}
              transition={{ duration: 1.05, delay: 1.22, ease: 'easeOut' }}
            />
            {SPARK_RAYS.map((ray) => {
              const rad = (ray.angle * Math.PI) / 180;
              const tx = Math.cos(rad) * ray.dist;
              const ty = Math.sin(rad) * ray.dist;
              return (
                <motion.div
                  key={ray.id}
                  className="absolute w-3 h-0.5 rounded-full bg-amber-400"
                  style={{ rotate: `${ray.angle}deg` }}
                  initial={{ x: 0, y: 0, scaleX: 0.2, opacity: 0 }}
                  animate={{
                    x: [0, tx * 0.72, tx],
                    y: [0, ty * 0.72, ty],
                    scaleX: [0.4, 1.45, 0.25],
                    opacity: [0, 1, 0],
                  }}
                  transition={{ duration: 0.96, delay: 0.88, ease: 'easeOut' }}
                />
              );
            })}
            {SPARK_TWINKLES.map((tw) => (
              <motion.svg
                key={tw.id}
                viewBox="0 0 20 20"
                className="absolute"
                style={{ width: tw.size, height: tw.size }}
                initial={{ x: tw.x, y: tw.y, scale: 0, opacity: 0, rotate: 0 }}
                animate={{
                  scale: [0, 1.2, 0.65, 1.05, 0],
                  opacity: [0, 1, 0.85, 0.9, 0],
                  rotate: [0, 45],
                }}
                transition={{ duration: 1.05, delay: tw.delay, ease: 'easeOut' }}
              >
                <path
                  d="M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z"
                  fill="#fef08a"
                  stroke="#f59e0b"
                  strokeWidth="0.7"
                />
              </motion.svg>
            ))}
          </>
        )}

        {/* Outcome 4: Festive Micro-Confetti Pop */}
        {outcome === 'confetti_hop' &&
          CONFETTI_FLECKS.map((fleck, idx) => (
            <motion.span
              key={fleck.id}
              className="absolute rounded-[2px]"
              style={{
                width: idx % 2 === 0 ? 6 : 4,
                height: idx % 2 === 0 ? 4 : 7,
                backgroundColor: fleck.color,
              }}
              initial={{ x: 0, y: 0, rotate: 0, scale: 0, opacity: 0 }}
              animate={{
                x: [0, fleck.dx * 0.65, fleck.dx],
                y: [0, fleck.dy, fleck.dy + 18],
                rotate: [0, fleck.rot * 0.65, fleck.rot],
                scale: [0, 1.18, 0.95, 0.65],
                opacity: [0, 1, 0.92, 0],
              }}
              transition={{ duration: 1.38, delay: fleck.delay, ease: 'easeOut' }}
            />
          ))}
      </div>
    </div>
  );
};

export const AuthPortal: React.FC<AuthPortalProps> = ({
  forceSandboxMode = false,
  onLaunchPhoneIntake,
  onLaunchProvincialApply,
  onVerifyCertificate,
  onOpenPublicDashboard,
  onBeginLogoCardTransition,
}) => {
  const {
    loading,
    dbError,
    hasSuperAdmin,
    superAdminRegistrationRequired,
    municipalities,
    users,
    todayBirthdays,
    isMunicipalityInSandbox,
    superAdminIconUrl,
    publicDashboardConfig,
    almanacVersion,
    registerSuperAdmin,
    loginByScopeAndPassword,
    refreshAll,
  } = useIUPOD();

  const prefersReduced = useReducedMotion();
  const { canInstall, isIosSafari, triggerInstall } = usePwaInstall();
  const [showIosInstallTip, setShowIosInstallTip] = useState(false);

  // Map-driven login prompt state
  const [activePrompt, setActivePrompt] = useState<PromptScopeMode>(null);
  const [selectedDistrictScope, setSelectedDistrictScope] = useState<string>('All Districts');
  const [selectedLgu, setSelectedLgu] = useState<IloiloMapLgu | null>(null);
  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    '1st Congressional District'
  );
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPass, setShowStaffPass] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [shakeNonce, setShakeNonce] = useState(0);
  const [loginBusy, setLoginBusy] = useState(false);

  // Ring collision (~2.55s) -> Soft radiant glow & slow fade-out (~1.45s)
  const [whirlpoolPhase, setWhirlpoolPhase] = useState<'idle' | 'blooming' | 'glowFade'>('idle');
  const [ringOutcome, setRingOutcome] = useState<RingCollisionOutcome>('interlock');
  const lastOutcomeIdxRef = useRef<number>(-1);
  const whirlpoolActive = whirlpoolPhase !== 'idle';
  const mapWrapRef = useRef<HTMLDivElement | null>(null);
  const passwordBoxRef = useRef<HTMLFormElement | null>(null);
  const saPassBoxRef = useRef<HTMLFormElement | null>(null);
  const saBackdropRef = useRef<HTMLDivElement | null>(null);
  const headerLogoRef = useRef<HTMLButtonElement | null>(null);
  const [logoHiddenForTransition, setLogoHiddenForTransition] = useState(false);

  // Super Admin Modal (opened by clicking the I-UPOD icon/title in header)
  const [saModalOpen, setSaModalOpen] = useState(false);
  const [saLoginPass, setSaLoginPass] = useState('');
  const [showSaLoginPass, setShowSaLoginPass] = useState(false);
  const [saShakeNonce, setSaShakeNonce] = useState(0);

  // First-run Super Admin Registration state
  const [saName, setSaName] = useState('');
  const [saEmail, setSaEmail] = useState('district2ppo@gmail.com');
  const [saDesignation, setSaDesignation] = useState('Provincial PMOC Super Admin');
  const [saPassword, setSaPassword] = useState('');
  const [showSaPass, setShowSaPass] = useState(false);
  const [saError, setSaError] = useState<string | null>(null);
  const [saBusy, setSaBusy] = useState(false);

  // Couple Independent Phone Intake Launcher (primary first column)
  const [coupleCode, setCoupleCode] = useState('');
  const [selectedParty, setSelectedParty] = useState<'gate' | 'groom' | 'bride'>('gate');
  const [savedRecentCouple, setSavedRecentCouple] = useState<SavedRecentCouple | null>(() =>
    loadSavedRecentCouple()
  );
  const [savedCoupleLiveChecked, setSavedCoupleLiveChecked] = useState(false);

  // Keep the saved-on-device couple card silently updated with live schedule & Part 2 status
  useEffect(() => {
    const code = savedRecentCouple?.code;
    if (!code) return;
    let active = true;

    const syncSavedCouplePreview = async () => {
      try {
        const bundle = await fetchIntakeBundleByCode(code);
        if (!active || !bundle.couple) return;
        const c = bundle.couple;
        const s = bundle.session;
        const currentSaved = loadSavedRecentCouple();
        const myParty =
          currentSaved && currentSaved.code === c.registrationNo
            ? currentSaved.lastParty
            : undefined;
        const groomP2 = Boolean(c.intake.part2GroomSubmittedAt);
        const brideP2 = Boolean(c.intake.part2BrideSubmittedAt);
        const bothP2 = groomP2 && brideP2;
        const myP2 =
          myParty === 'groom' ? groomP2 : myParty === 'bride' ? brideP2 : bothP2;
        const certIssued = Boolean(
          (c.orientationCertificate && !c.orientationCertificate.revokedAt) ||
            (c.counselingCertificate && !c.counselingCertificate.revokedAt)
        );
        const updatedEntry = {
          code: c.registrationNo,
          municipalityName: bundle.municipality?.name || currentSaved?.municipalityName,
          groomLabel: c.groomLabel,
          brideLabel: c.brideLabel,
          lastParty: myParty,
          myPart2Done: myP2,
          bothPart2Done: bothP2,
          hasSchedule: Boolean(s),
          scheduleDate: s?.date || '',
          scheduleTime: s ? `${s.startTime} – ${s.endTime}` : '',
          scheduleVenue: s?.venue || '',
          scheduleTrack: s?.track || '',
          certIssued,
        };
        saveRecentCouple(updatedEntry);
        const reloaded = loadSavedRecentCouple();
        if (active && reloaded) {
          setSavedRecentCouple(reloaded);
          setSavedCoupleLiveChecked(true);
        }
      } catch {
        // Silent background check — keep cached card intact if offline
      }
    };

    syncSavedCouplePreview();
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        syncSavedCouplePreview();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [savedRecentCouple?.code]);

  // Desktop Certificate Authenticity Verification Lookup (Civil Registrars & third parties)
  const [verifyCodeInput, setVerifyCodeInput] = useState('');

  // Mobile-native top segmented switcher (< lg) so phone visitors jump directly to Couples, Staff Map, or Verify
  const [mobilePortalView, setMobilePortalView] = useState<'couples' | 'staff_map' | 'verify'>(
    'couples'
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (whirlpoolActive) return;
      if (e.key === 'Escape') {
        if (saModalOpen) {
          setSaModalOpen(false);
        } else if (activePrompt) {
          setActivePrompt(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saModalOpen, activePrompt, whirlpoolActive]);

  // Match clicked map LGU to provisioned Municipality record + active encoders/assistants
  const matchedMunicipality = useMemo(() => {
    if (!selectedLgu) return null;
    const key = normalizeIloiloLguName(selectedLgu.name);
    return municipalities.find((m) => normalizeIloiloLguName(m.name) === key) || null;
  }, [selectedLgu, municipalities]);

  const muniStaffAccounts = useMemo(() => {
    if (!matchedMunicipality) return [];
    return users.filter(
      (u) =>
        u.status === 'Active' &&
        userCanSignInAtMunicipality(u, matchedMunicipality)
    );
  }, [matchedMunicipality, users]);

  const districtSupervisors = useMemo(() => {
    return users.filter(
      (u) =>
        u.status === 'Active' &&
        userCanSignInAtDistrict(u, selectedDistrict)
    );
  }, [users, selectedDistrict]);

  const provinceManagers = useMemo(() => {
    return users.filter(
      (u) => u.status === 'Active' && userCanSignInAtProvince(u)
    );
  }, [users]);

  const runWhirlpoolSuction = useCallback(async () => {
    const passEl = passwordBoxRef.current || saPassBoxRef.current;
    const backdropEl = saBackdropRef.current;

    if (prefersReduced || !passEl) {
      setWhirlpoolPhase('glowFade');
      if (passEl) {
        await passEl.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 240,
          fill: 'forwards',
        }).finished.catch(() => {});
      }
      return;
    }

    // Pick a fresh ring collision outcome different from the previous login
    const candidateIndices = RING_COLLISION_OUTCOMES.map((_, idx) => idx).filter(
      (idx) => idx !== lastOutcomeIdxRef.current
    );
    const chosenIdx =
      candidateIndices[Math.floor(Math.random() * candidateIndices.length)] ?? 0;
    lastOutcomeIdxRef.current = chosenIdx;
    setRingOutcome(RING_COLLISION_OUTCOMES[chosenIdx]);

    // Phase 1: Two wedding rings roll from opposite ends, bump at center, and play celebration (~2.2s)
    setWhirlpoolPhase('blooming');
    await new Promise<void>((resolve) => window.setTimeout(resolve, 2200));

    // Phase 2: Warm luminous glow followed by a silky GPU-only fade-out (~1.05s)
    setWhirlpoolPhase('glowFade');
    await new Promise<void>((resolve) =>
      window.requestAnimationFrame(() => resolve())
    );

    const glowFadeDuration = 1050;
    const animations: Animation[] = [];

    if (backdropEl) {
      backdropEl.style.willChange = 'opacity';
      animations.push(
        backdropEl.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 850,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        })
      );
    }

    passEl.style.transformOrigin = 'center center';
    passEl.style.willChange = 'transform, opacity';
    passEl.style.zIndex = '60';

    animations.push(
      passEl.animate(
        [
          {
            offset: 0,
            opacity: 1,
            transform: 'translate3d(0px, 0px, 0px) scale(1)',
          },
          {
            offset: 0.34,
            opacity: 1,
            transform: 'translate3d(0px, -2px, 0px) scale(1.036)',
          },
          {
            offset: 0.6,
            opacity: 0.82,
            transform: 'translate3d(0px, -1px, 0px) scale(1.02)',
          },
          {
            offset: 1,
            opacity: 0,
            transform: 'translate3d(0px, 0px, 0px) scale(0.99)',
          },
        ],
        {
          duration: glowFadeDuration,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        }
      )
    );

    await Promise.race([
      Promise.allSettled(animations.map((a) => a.finished)),
      new Promise<void>((resolve) => window.setTimeout(resolve, glowFadeDuration + 50)),
    ]);

    // Phase 3: Handoff upper-left logo to center-grow + 2s hold + return & sector card-flip transition
    if (onBeginLogoCardTransition) {
      const logoRect = headerLogoRef.current?.getBoundingClientRect();
      const originRect: LogoOriginRect = logoRect
        ? {
            left: logoRect.left,
            top: logoRect.top,
            width: logoRect.width,
            height: logoRect.height,
          }
        : { left: 24, top: 14, width: 180, height: 42 };
      setLogoHiddenForTransition(true);
      await onBeginLogoCardTransition(originRect);
    }
  }, [onBeginLogoCardTransition, prefersReduced]);

  const handleSelectDistrictFromMap = (dist: string) => {
    if (whirlpoolActive) return;
    setLoginError(null);
    setStaffPassword('');
    setSelectedLgu(null);
    setSelectedDistrictScope(dist);
    if (dist === 'All Districts') {
      setActivePrompt(null);
    } else {
      setSelectedDistrict(dist);
      setActivePrompt('district');
    }
  };

  const handleSelectLgu = (lgu: IloiloMapLgu) => {
    if (whirlpoolActive) return;
    setLoginError(null);
    setStaffPassword('');
    setSelectedDistrictScope(lgu.district);
    setSelectedDistrict(lgu.district);
    setSelectedLgu(lgu);
    setActivePrompt('municipality');
  };

  const handleBackToDistrict = () => {
    if (whirlpoolActive) return;
    setLoginError(null);
    setStaffPassword('');
    setSelectedLgu(null);
    setActivePrompt('district');
  };

  const handleActivateProvinceScope = () => {
    if (whirlpoolActive) return;
    setLoginError(null);
    setStaffPassword('');
    setSelectedLgu(null);
    setSelectedDistrictScope('All Districts');
    setActivePrompt('province');
  };

  // Pressing outside the map zooms out of municipality -> district -> whole province,
  // and at whole province opens the Province-Wide Manager login prompt.
  const handleOutsideMapPress = () => {
    if (whirlpoolActive) return;
    if (selectedLgu) {
      handleBackToDistrict();
      return;
    }
    if (selectedDistrictScope !== 'All Districts') {
      handleSelectDistrictFromMap('All Districts');
      return;
    }
    handleActivateProvinceScope();
  };

  const handleScopePasswordLogin = async (
    e: React.FormEvent,
    scopeType: 'province' | 'district' | 'municipality',
    scopeId: string
  ) => {
    e.preventDefault();
    if (loginBusy || whirlpoolActive) return;
    setLoginError(null);
    setLoginBusy(true);
    const res = await loginByScopeAndPassword({
      scopeType,
      scopeId,
      password: staffPassword,
      onSuccessBeforeEnter: runWhirlpoolSuction,
    });
    setLoginBusy(false);
    if (!res.success) {
      setLoginError(res.error || 'Incorrect password.');
      setShakeNonce((n) => n + 1);
    }
  };

  const handleRegisterSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaError(null);
    setSaBusy(true);
    const res = await registerSuperAdmin({
      name: saName,
      email: saEmail,
      designation: saDesignation,
      password: saPassword,
    });
    setSaBusy(false);
    if (!res.success) {
      setSaError(res.error || 'Could not register Super Admin.');
    } else {
      setSaModalOpen(false);
    }
  };

  const handleSuperAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saBusy || whirlpoolActive) return;
    setSaError(null);
    setSaBusy(true);
    const res = await loginByScopeAndPassword({
      scopeType: 'super_admin',
      scopeId: 'all',
      password: saLoginPass,
      onSuccessBeforeEnter: runWhirlpoolSuction,
    });
    setSaBusy(false);
    if (!res.success) {
      setSaError(res.error || 'Incorrect password.');
      setSaShakeNonce((n) => n + 1);
    } else {
      setSaLoginPass('');
      setSaModalOpen(false);
    }
  };

  const handleCouplePhoneLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!coupleCode.trim()) return;
    onLaunchPhoneIntake(
      coupleCode.trim().toUpperCase(),
      selectedParty === 'gate' ? null : selectedParty
    );
  };

  const handleManualCertVerify = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCodeInput.trim() || !onVerifyCertificate) return;
    onVerifyCertificate(verifyCodeInput.trim().toUpperCase());
  };

  const hasCustomSuperAdminIcon = isSafeImageUrl(superAdminIconUrl);

  const marqueeFacts = useMemo(
    () =>
      getFactsForDateAndMunicipality(new Date(), {
        municipalityName: selectedLgu?.name || null,
        mode: 'priority_all',
      }),
    [selectedLgu?.name, almanacVersion]
  );

  const marqueeHasMunicipalFocus = marqueeFacts.some((f) => f.isMunicipalPriority);
  const marqueeHasTodayBirthdays = todayBirthdays.length > 0;

  const applicantPhoneIntakeCard = (
    <section className="bg-white border-2 border-sky-200/90 rounded-2xl shadow-sm p-5">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-sky-700 shrink-0" />
            <span>Couples &amp; Applicant Portal</span>
          </h2>
          <span className="text-[10px] font-semibold uppercase tracking-wide text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-md">
            Start Here
          </span>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">
          Apply online for Pre-Marriage Orientation &amp; Counseling (PMOC), or enter your Couple Code to continue Part 1 / check your schedule.
        </p>
      </div>

      {/* Sandbox Notice when Training Link or Sandbox Municipalities are active */}
      {(() => {
        const sandboxMunis = municipalities.filter((m) => isMunicipalityInSandbox(m.id));
        const liveMunis = municipalities.filter((m) => !isMunicipalityInSandbox(m.id));
        const allInSandbox = municipalities.length === 0 || liveMunis.length === 0;
        const showBanner = forceSandboxMode || sandboxMunis.length > 0 || municipalities.length === 0;
        if (!showBanner) return null;
        return (
          <div
            role="alert"
            className="mt-3.5 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-1 text-xs"
          >
            <p className="font-bold flex items-center gap-1.5 text-amber-950">
              <FlaskConical className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {forceSandboxMode
                  ? 'Sandbox / Training Link Active — Not for Official Marriage License'
                  : allInSandbox
                  ? 'All Municipalities Are Currently in Sandbox / Training Mode'
                  : `Sandbox Training Active (${sandboxMunis.length} of ${municipalities.length} LGUs)`}
              </span>
            </p>
            <p className="text-[11px] leading-relaxed text-amber-900">
              {forceSandboxMode ? (
                <>
                  You opened a training sandbox link. Applications submitted here are for practice
                  only, will <strong>NOT</strong> carry over to Live, and are{' '}
                  <strong>NOT valid for Marriage License</strong>.
                </>
              ) : allInSandbox ? (
                <>
                  All current and newly onboarded municipalities are in Sandbox practice until each
                  Municipal Encoder requests Go-Live and receives Super Admin approval. Entries here
                  are for training only and are <strong>NOT valid for Marriage License</strong>.
                </>
              ) : (
                <>
                  Currently Live:{' '}
                  <strong>{liveMunis.map((m) => m.name).join(', ')}</strong>. All other
                  municipalities remain in Sandbox Training until approved for Live by Super Admin.
                </>
              )}
            </p>
          </div>
        );
      })()}

      {/* Auto-Saved Recent Couple Code 1-Tap Direct Schedule / Resume */}
      {savedRecentCouple && (() => {
        const directToSchedule = Boolean(
          savedRecentCouple.hasSchedule ||
            savedRecentCouple.bothPart2Done ||
            savedRecentCouple.myPart2Done ||
            savedRecentCouple.certIssued
        );
        return (
          <div className="mt-3.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                {directToSchedule ? (
                  <Calendar className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <BookmarkCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-[11px] font-bold text-emerald-950">
                      {directToSchedule ? 'Your Connected Application' : 'Saved Application on This Device'}
                    </p>
                    {savedCoupleLiveChecked && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-[9px] font-bold text-emerald-900">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Live
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-mono-tabular font-bold text-emerald-900 mt-0.5">
                    {savedRecentCouple.code}
                  </p>
                  {(savedRecentCouple.groomLabel || savedRecentCouple.brideLabel) && (
                    <p className="text-[11px] text-emerald-800 truncate">
                      {savedRecentCouple.groomLabel || 'Groom'} &amp;{' '}
                      {savedRecentCouple.brideLabel || 'Bride'}
                      {savedRecentCouple.municipalityName
                        ? ` · ${savedRecentCouple.municipalityName}`
                        : ''}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearSavedRecentCouple();
                  setSavedRecentCouple(null);
                  setSavedCoupleLiveChecked(false);
                }}
                title="Remove saved couple code from this device"
                className="p-1 text-emerald-700/70 hover:text-emerald-950 rounded-md hover:bg-emerald-100 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {savedRecentCouple.hasSchedule && savedRecentCouple.scheduleDate ? (
              <div className="p-2.5 rounded-lg bg-white border border-emerald-200/90 text-[11px] space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-emerald-900">
                    PMOC Schedule: {formatDateMmDdYyyy(savedRecentCouple.scheduleDate)}
                  </span>
                  {savedRecentCouple.certIssued && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded">
                      <Award className="w-3 h-3" />
                      Cert Ready
                    </span>
                  )}
                </div>
                {savedRecentCouple.scheduleTime && (
                  <p className="text-slate-700 font-mono-tabular">
                    {savedRecentCouple.scheduleTime}
                    {savedRecentCouple.scheduleVenue ? ` · ${savedRecentCouple.scheduleVenue}` : ''}
                  </p>
                )}
              </div>
            ) : directToSchedule ? (
              <div className="px-2.5 py-1.5 rounded-lg bg-white/90 border border-emerald-200/80 text-[11px] text-emerald-900 font-medium">
                {savedRecentCouple.bothPart2Done
                  ? 'Part 2 complete · Connected live for your PMOC schedule'
                  : 'Your Part 2 is sealed · Tap below for live schedule updates'}
              </div>
            ) : null}

            <button
              type="button"
              onClick={() =>
                onLaunchPhoneIntake(
                  savedRecentCouple.code,
                  savedRecentCouple.lastParty || null
                )
              }
              className="w-full py-2.5 px-3 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <span>
                {savedRecentCouple.hasSchedule
                  ? 'Open My Live PMOC Schedule'
                  : directToSchedule
                  ? 'Go Directly to Live Schedule & Status'
                  : 'Resume Saved Application'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })()}

      {/* Primary New Couple CTA */}
      {onLaunchProvincialApply && (
        <div className="mt-4 pb-3.5 border-b border-slate-200/80 space-y-1.5">
          <button
            type="button"
            onClick={onLaunchProvincialApply}
            className="w-full py-2.5 px-4 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg transition cursor-pointer flex items-center justify-center gap-2 shadow-2xs"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span>New Couple · Apply Online</span>
          </button>
          <p className="text-[11px] text-slate-500 text-center">
            First time applying? Register your couple profile to get a Couple Code.
          </p>
        </div>
      )}

      <form onSubmit={handleCouplePhoneLaunch} className="mt-3.5 space-y-2.5">
        <p className="text-[11px] font-semibold text-slate-700">
          Already have a Couple Code?
        </p>
        <input
          type="text"
          value={coupleCode}
          onChange={(e) => setCoupleCode(e.target.value)}
          placeholder="Couple Code (e.g., UPOD-PAV-A4K2)"
          className="w-full px-3 py-2.5 text-xs font-mono-tabular uppercase bg-slate-50/70 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-700"
        />

        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSelectedParty('gate')}
            className={`py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap shrink-0 ${
              selectedParty === 'gate'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ask Me
          </button>
          <button
            type="button"
            onClick={() => setSelectedParty('groom')}
            className={`py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap shrink-0 ${
              selectedParty === 'groom'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Groom
          </button>
          <button
            type="button"
            onClick={() => setSelectedParty('bride')}
            className={`py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap shrink-0 ${
              selectedParty === 'bride'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Bride
          </button>
        </div>

        <button
          type="submit"
          disabled={!coupleCode.trim()}
          className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition cursor-pointer disabled:opacity-40 whitespace-nowrap"
        >
          Open Application / Check Schedule
        </button>
      </form>
    </section>
  );

  const scopeTargetForPrompt = useMemo<{
    ready: boolean;
    scopeType?: 'province' | 'district' | 'municipality';
    scopeId?: string;
    notice?: string;
  }>(() => {
    if (!activePrompt) return { ready: false };
    if (activePrompt === 'district') {
      if (districtSupervisors.length === 0) {
        return { ready: false, notice: 'Not assigned yet' };
      }
      return { ready: true, scopeType: 'district', scopeId: selectedDistrict };
    }
    if (activePrompt === 'municipality' && selectedLgu) {
      if (!matchedMunicipality) {
        return { ready: false, notice: 'Not activated yet' };
      }
      if (muniStaffAccounts.length === 0) {
        return { ready: false, notice: 'No active account yet' };
      }
      return {
        ready: true,
        scopeType: 'municipality',
        scopeId: matchedMunicipality.id,
      };
    }
    if (provinceManagers.length === 0) {
      return { ready: false, notice: 'Not assigned yet' };
    }
    return { ready: true, scopeType: 'province', scopeId: 'all' };
  }, [
    activePrompt,
    districtSupervisors.length,
    selectedDistrict,
    selectedLgu,
    matchedMunicipality,
    muniStaffAccounts.length,
    provinceManagers.length,
  ]);

  const floatingPasswordOverlay = activePrompt ? (
    loading ? (
      <div className="bg-white/95 border border-slate-200 rounded-xl shadow-md px-3 py-2 flex items-center justify-center">
        <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
      </div>
    ) : !scopeTargetForPrompt.ready ? (
      <div className="bg-white/95 border border-amber-200 rounded-xl shadow-md px-3 py-2 text-xs text-amber-900">
        {scopeTargetForPrompt.notice}
      </div>
    ) : (
      <motion.form
        ref={passwordBoxRef}
        onSubmit={(e) =>
          handleScopePasswordLogin(
            e,
            scopeTargetForPrompt.scopeType!,
            scopeTargetForPrompt.scopeId!
          )
        }
        animate={
          shakeNonce > 0
            ? { x: [0, -7, 7, -5, 5, -2, 2, 0] }
            : { x: 0 }
        }
        transition={{ duration: 0.32, ease: 'easeOut' }}
        className={`relative overflow-visible bg-white/95 border rounded-xl shadow-lg px-3 py-1.5 flex items-center gap-1.5 w-[224px] sm:w-[248px] transition-colors ${
          whirlpoolActive
            ? 'border-emerald-500 ring-2 ring-emerald-400/30'
            : loginError
            ? 'border-rose-500 ring-2 ring-rose-500/20'
            : 'border-slate-300 focus-within:border-slate-900 focus-within:ring-2 focus-within:ring-slate-900/15'
        }`}
      >
        <PasswordBoxGlowAura active={whirlpoolPhase === 'glowFade' && !prefersReduced} />
        <PasswordBoxRingCollision
          active={whirlpoolActive && !prefersReduced}
          outcome={ringOutcome}
        />
        <input
          type={showStaffPass ? 'text' : 'password'}
          required
          autoFocus
          disabled={loginBusy || whirlpoolActive}
          value={staffPassword}
          onChange={(e) => {
            setStaffPassword(e.target.value);
            if (loginError) setLoginError(null);
          }}
          placeholder="Password"
          aria-label="Password"
          aria-invalid={Boolean(loginError)}
          title={loginError || undefined}
          className="w-full min-w-0 bg-transparent py-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none relative z-10"
        />
        <button
          type="button"
          disabled={loginBusy || whirlpoolActive}
          onClick={() => setShowStaffPass((prev) => !prev)}
          aria-label={showStaffPass ? 'Hide password' : 'Show password'}
          title={showStaffPass ? 'Hide password' : 'Show password'}
          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition shrink-0 cursor-pointer disabled:opacity-40 relative z-10"
        >
          {showStaffPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
        <button
          type="submit"
          disabled={loginBusy || whirlpoolActive}
          aria-label="Enter"
          className="p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition shrink-0 cursor-pointer disabled:opacity-40 relative z-10"
        >
          {loginBusy && !whirlpoolActive ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <CornerDownLeft className="w-4 h-4" />
          )}
        </button>
      </motion.form>
    )
  ) : null;

  return (
    <div
      onClick={handleOutsideMapPress}
      className="min-h-screen iupod-hablon-backdrop iupod-glass-portal flex flex-col overflow-x-clip"
    >
      {/* Subtle Iloilo Hablon Woven Top Ribbon */}
      <div aria-hidden="true" className="iupod-hablon-ribbon w-full shrink-0" />

      {/* Minimal Top Header: Icon and Title Only */}
      <header
        onClick={(e) => e.stopPropagation()}
        className="bg-white/95 border-b border-slate-200/90"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            ref={headerLogoRef}
            type="button"
            onClick={() => {
              if (whirlpoolActive) return;
              setSaError(null);
              setSaModalOpen(true);
            }}
            title="Super Admin Login"
            className="flex items-center gap-2.5 group cursor-pointer focus:outline-none whitespace-nowrap shrink-0"
            style={logoHiddenForTransition ? { opacity: 0 } : undefined}
          >
            {hasCustomSuperAdminIcon && (
              <img
                src={superAdminIconUrl}
                alt="I-UPOD Emblem"
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-lg object-contain border border-slate-200 bg-white p-0.5 group-hover:border-slate-400 transition shrink-0"
              />
            )}
            <IupodOfficialLogo
              variant="full"
              className="h-10 sm:h-11 w-auto group-hover:opacity-90 transition-opacity"
            />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {(canInstall || isIosSafari) && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (canInstall) {
                      void triggerInstall();
                    } else {
                      setShowIosInstallTip((v) => !v);
                    }
                  }}
                  className="px-3 sm:px-3.5 py-2 rounded-xl border border-sky-200 bg-sky-50/90 hover:bg-sky-100 text-sky-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition shadow-2xs shrink-0 whitespace-nowrap"
                  title="Install i-UPOD as a phone app"
                >
                  <Download className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                  <span>Install App</span>
                </button>
                {showIosInstallTip && isIosSafari && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 mt-2 w-64 p-3 rounded-xl bg-white border border-slate-200 shadow-xl text-[11px] text-slate-700 z-50 space-y-1"
                  >
                    <p className="font-bold text-slate-900">Install on iPhone / iPad</p>
                    <p>
                      Tap the Safari <strong>Share</strong> button at the bottom of your screen, then choose{' '}
                      <strong>Add to Home Screen</strong>.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowIosInstallTip(false)}
                      className="text-sky-700 font-semibold hover:underline cursor-pointer pt-0.5"
                    >
                      Got it
                    </button>
                  </div>
                )}
              </div>
            )}

            {publicDashboardConfig?.enabled &&
              publicDashboardConfig.showLoginButton &&
              onOpenPublicDashboard && (
                <button
                  type="button"
                  onClick={onOpenPublicDashboard}
                  className="px-3 sm:px-3.5 py-2 rounded-xl border border-teal-200 bg-teal-50/90 hover:bg-teal-100 text-teal-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition shadow-2xs shrink-0 whitespace-nowrap"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span>Public Statistics</span>
                </button>
              )}
          </div>
        </div>
      </header>

      {/* Main Two-Column Balanced Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-4">
        {dbError && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Database connection notice</p>
                <p className="mt-0.5">{dbError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => refreshAll()}
              className="px-3 py-1.5 text-xs font-semibold bg-white border border-rose-300 rounded-lg hover:bg-rose-100 shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Daily & Municipal Almanac Marquee (Public Facts + Today's Team Birthday Highlights) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`w-full rounded-xl border px-4 py-3 flex items-center gap-3.5 overflow-hidden shadow-2xs ${
            marqueeHasMunicipalFocus
              ? 'bg-amber-50/95 border-amber-300 text-amber-950'
              : marqueeHasTodayBirthdays
              ? 'bg-pink-50/95 border-pink-300 text-pink-950'
              : 'bg-white/95 border-slate-200/90 text-slate-800'
          }`}
        >
          <span
            className={`inline-flex items-center gap-2 text-xs font-bold whitespace-nowrap shrink-0 pr-3 border-r ${
              marqueeHasMunicipalFocus
                ? 'border-amber-300 text-amber-950'
                : marqueeHasTodayBirthdays
                ? 'border-pink-300 text-pink-900'
                : 'border-slate-200 text-slate-700'
            }`}
          >
            {marqueeHasTodayBirthdays && !marqueeHasMunicipalFocus ? (
              <Cake className="w-4 h-4 shrink-0 text-pink-600" />
            ) : (
              <Sparkles className="w-4 h-4 shrink-0 text-amber-600" />
            )}
            <span>
              {marqueeHasMunicipalFocus && selectedLgu
                ? selectedLgu.name.replace(/^City of /, '')
                : marqueeHasTodayBirthdays
                ? `Birthday Highlight · ${new Date().toLocaleDateString('en-PH', {
                    month: 'short',
                    day: 'numeric',
                  })}`
                : `Facts & News · ${new Date().toLocaleDateString('en-PH', {
                    month: 'short',
                    day: 'numeric',
                  })}`}
            </span>
          </span>

          <div className="iupod-marquee-wrap flex-1 min-w-0 overflow-hidden">
            <div className="iupod-marquee-track text-sm flex items-center gap-10">
              {[0, 1].map((dup) => (
                <div key={dup} className="flex items-center gap-10 shrink-0 pr-10">
                  {todayBirthdays.map((b) => (
                    <span
                      key={`${dup}-bday-${b.id}`}
                      className="inline-flex items-center gap-2 whitespace-nowrap text-pink-900"
                    >
                      <Cake className="w-4 h-4 shrink-0 text-pink-600" />
                      <strong className="font-bold">Happy Birthday, {b.name}!</strong>
                      <span className="text-pink-800">
                        ({b.roleLabel} · {b.scopeLabel}) — Greetings from the Iloilo PMOC team!
                      </span>
                    </span>
                  ))}
                  {marqueeFacts.map((item) => (
                    <span key={`${dup}-${item.id}`} className="inline-flex items-center gap-2 whitespace-nowrap">
                      <strong className="font-bold text-slate-900">{item.title}:</strong>
                      <span className="text-slate-700">{item.fact}</span>
                      <span className="text-xs text-slate-500">({item.source})</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Native Mobile Segmented Switcher (< lg only) */}
        <div
          role="tablist"
          aria-label="Choose portal view"
          className="lg:hidden grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white/90 border border-slate-200/90 shadow-xs"
        >
          {(
            [
              { id: 'couples' as const, label: 'Couples', Icon: Smartphone },
              { id: 'staff_map' as const, label: 'Staff Sign In', Icon: MapPin },
              ...(onVerifyCertificate
                ? [{ id: 'verify' as const, label: 'Verify Cert', Icon: ShieldCheck }]
                : []),
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = mobilePortalView === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMobilePortalView(id)}
                className={`min-h-[42px] px-2 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Two-Column Split: Applicant Portal First + Iloilo Staff Login Map */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* First Column (Top on Mobile, Left on Desktop): Applicant Portal + Verify Certificate */}
          <aside
            onClick={(e) => e.stopPropagation()}
            className={`lg:col-span-4 flex-col gap-4 min-w-0 ${
              mobilePortalView === 'staff_map' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className={mobilePortalView === 'verify' ? 'hidden lg:block' : 'block'}>
              {applicantPhoneIntakeCard}
            </div>

            {onVerifyCertificate && (
              <section
                className={`bg-white border border-slate-200/90 rounded-2xl shadow-xs p-5 ${
                  mobilePortalView === 'couples' ? 'hidden lg:block' : 'block'
                }`}
              >
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Verify PMOC Certificate</span>
                  </h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Check authenticity, validity period, and official signatories by Control Number or Verify Hash.
                  </p>
                </div>

                <form onSubmit={handleManualCertVerify} className="mt-3.5 space-y-2.5">
                  <input
                    type="text"
                    value={verifyCodeInput}
                    onChange={(e) => setVerifyCodeInput(e.target.value)}
                    placeholder="Control No. (e.g., CERT-PMO-PAV-2026-48219)"
                    aria-label="Certificate Control Number or Verification Hash"
                    className="w-full px-3 py-2.5 text-xs font-mono-tabular uppercase bg-slate-50/70 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                  <button
                    type="submit"
                    disabled={!verifyCodeInput.trim()}
                    className="w-full min-h-[44px] py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 text-xs font-semibold rounded-lg transition cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    Verify Authenticity
                  </button>
                </form>
              </section>
            )}
          </aside>

          {/* Second Column: Interactive Iloilo District Map (Staff & LGU Login) */}
          <div
            ref={mapWrapRef}
            className={`lg:col-span-8 relative min-w-0 ${
              mobilePortalView === 'staff_map' ? 'block' : 'hidden lg:block'
            }`}
          >
            <IloiloDistrictMap
              municipalities={municipalities}
              users={users}
              selectedLguPsgc={selectedLgu?.psgc || null}
              onSelectLgu={handleSelectLgu}
              onClearSelectedLgu={handleBackToDistrict}
              selectedDistrictScope={selectedDistrictScope}
              onSelectDistrictScope={handleSelectDistrictFromMap}
              onSelectProvinceScope={handleActivateProvinceScope}
              sizeVariant="login"
              twoStepMapMode={true}
              topLeftOverlay={floatingPasswordOverlay}
            />
          </div>
        </div>
      </main>

      {/* Super Admin Login / Registration Modal (Triggered by the I-UPOD Icon) */}
      {saModalOpen && (
        <div
          ref={saBackdropRef}
          onClick={(e) => {
            e.stopPropagation();
            if (!whirlpoolActive) setSaModalOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={superAdminRegistrationRequired ? 'Register Super Admin' : 'Super Admin Password'}
        >
          {superAdminRegistrationRequired ? (
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 sm:p-7 shadow-xl relative"
            >
              <button
                type="button"
                onClick={() => setSaModalOpen(false)}
                className="absolute right-4 top-4 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Close Super Admin dialog"
              >
                <X className="w-4 h-4" />
              </button>

              <form onSubmit={handleRegisterSuperAdmin} className="space-y-4">
                <div className="space-y-1 pr-6">
                  <div className="flex items-center gap-2 text-slate-900 font-bold text-lg">
                    <UserPlus className="w-5 h-5 text-sky-700" />
                    <h2>Register Super Admin</h2>
                  </div>
                  <p className="text-xs text-slate-500">
                    Claim the Provincial Super Admin account to activate municipalities and assign staff accounts.
                  </p>
                </div>

                {saError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{saError}</span>
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={saName}
                      onChange={(e) => setSaName(e.target.value)}
                      placeholder="e.g., Barry T. Basiya"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Super Admin Email
                    </label>
                    <input
                      type="email"
                      required
                      value={saEmail}
                      onChange={(e) => setSaEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Designation
                    </label>
                    <input
                      type="text"
                      required
                      value={saDesignation}
                      onChange={(e) => setSaDesignation(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Create Password (min. 6 characters)
                    </label>
                    <div className="relative">
                      <input
                        type={showSaPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={saPassword}
                        onChange={(e) => setSaPassword(e.target.value)}
                        placeholder="Enter password"
                        className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSaPass((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showSaPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saBusy}
                  className="w-full py-3 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {saBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  <span>{saBusy ? 'Registering...' : 'Register & Enter as Super Admin'}</span>
                </button>
              </form>
            </div>
          ) : (
            <motion.form
              ref={saPassBoxRef}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSuperAdminLogin}
              animate={
                saShakeNonce > 0
                  ? { x: [0, -7, 7, -5, 5, -2, 2, 0] }
                  : { x: 0 }
              }
              transition={{ duration: 0.32, ease: 'easeOut' }}
              className={`relative overflow-visible bg-white/95 backdrop-blur-xs border rounded-xl shadow-xl px-3.5 py-2 flex items-center gap-2 w-full max-w-[260px] transition-colors ${
                whirlpoolActive
                  ? 'border-emerald-500 ring-2 ring-emerald-400/30'
                  : saError
                  ? 'border-rose-500 ring-2 ring-rose-500/25'
                  : 'border-slate-300 focus-within:border-slate-900 focus-within:ring-2 focus-within:ring-slate-900/15'
              }`}
            >
              <PasswordBoxGlowAura active={whirlpoolPhase === 'glowFade' && !prefersReduced} />
              <PasswordBoxRingCollision
                active={whirlpoolActive && !prefersReduced}
                outcome={ringOutcome}
              />
              <input
                type={showSaLoginPass ? 'text' : 'password'}
                required
                autoFocus
                disabled={saBusy || whirlpoolActive}
                value={saLoginPass}
                onChange={(e) => {
                  setSaLoginPass(e.target.value);
                  if (saError) setSaError(null);
                }}
                placeholder="Password"
                aria-label="Password"
                aria-invalid={Boolean(saError)}
                title={saError || undefined}
                className="w-full min-w-0 bg-transparent py-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none relative z-10"
              />
              <button
                type="button"
                disabled={saBusy || whirlpoolActive}
                onClick={() => setShowSaLoginPass((prev) => !prev)}
                aria-label={showSaLoginPass ? 'Hide password' : 'Show password'}
                title={showSaLoginPass ? 'Hide password' : 'Show password'}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition shrink-0 cursor-pointer disabled:opacity-40 relative z-10"
              >
                {showSaLoginPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <button
                type="submit"
                disabled={saBusy || whirlpoolActive}
                aria-label="Enter"
                className="p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition shrink-0 cursor-pointer disabled:opacity-40 relative z-10"
              >
                {saBusy && !whirlpoolActive ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CornerDownLeft className="w-4 h-4" />
                )}
              </button>
            </motion.form>
          )}
        </div>
      )}
      {/* Subtle Iloilo Hablon Woven Bottom Trim */}
      <div aria-hidden="true" className="iupod-hablon-ribbon w-full shrink-0 mt-auto opacity-85" />
    </div>
  );
};
