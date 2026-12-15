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
import {
  ShieldCheck,
  Smartphone,
  AlertCircle,
  Loader2,
  UserPlus,
  X,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  Eye,
  EyeOff,
  Sparkles,
} from 'lucide-react';

interface AuthPortalProps {
  onLaunchPhoneIntake: (code: string, party?: 'groom' | 'bride' | null) => void;
}

type PromptScopeMode = 'municipality' | 'district' | 'province' | null;

interface FlowerBloomSpec {
  id: string;
  posClass: string;
  size: number;
  petalColor: string;
  petalEdge: string;
  centerColor: string;
  delay: number;
  rotate: number;
  stemPath?: string;
  stemBoxClass?: string;
}

const PASSWORD_BOX_FLOWERS: FlowerBloomSpec[] = [
  {
    id: 'tl',
    posClass: '-top-3 -left-2.5',
    size: 22,
    petalColor: '#fb7185',
    petalEdge: '#e11d48',
    centerColor: '#fde047',
    delay: 0.08,
    rotate: -18,
    stemPath: 'M14 22 Q6 14 4 4',
    stemBoxClass: '-top-2.5 -left-2 w-5 h-6',
  },
  {
    id: 't1',
    posClass: '-top-3.5 left-[20%]',
    size: 20,
    petalColor: '#fef3c7',
    petalEdge: '#f59e0b',
    centerColor: '#fbbf24',
    delay: 0.36,
    rotate: 12,
    stemPath: 'M10 20 Q12 10 8 2',
    stemBoxClass: '-top-3 left-[21%] w-4 h-5',
  },
  {
    id: 't2',
    posClass: '-top-4 left-[48%]',
    size: 23,
    petalColor: '#f472b6',
    petalEdge: '#db2777',
    centerColor: '#fef08a',
    delay: 0.65,
    rotate: -8,
    stemPath: 'M8 22 Q11 11 9 2',
    stemBoxClass: '-top-3.5 left-[49%] w-4 h-6',
  },
  {
    id: 't3',
    posClass: '-top-3 right-[20%]',
    size: 19,
    petalColor: '#c084fc',
    petalEdge: '#9333ea',
    centerColor: '#fde047',
    delay: 0.95,
    rotate: 22,
    stemPath: 'M6 20 Q12 12 11 2',
    stemBoxClass: '-top-2.5 right-[21%] w-4 h-5',
  },
  {
    id: 'tr',
    posClass: '-top-3 -right-2.5',
    size: 22,
    petalColor: '#fbbf24',
    petalEdge: '#d97706',
    centerColor: '#78350f',
    delay: 1.24,
    rotate: 16,
    stemPath: 'M4 22 Q12 14 14 4',
    stemBoxClass: '-top-2.5 -right-2 w-5 h-6',
  },
  {
    id: 'r1',
    posClass: 'top-1/2 -translate-y-1/2 -right-3.5',
    size: 20,
    petalColor: '#60a5fa',
    petalEdge: '#2563eb',
    centerColor: '#fef08a',
    delay: 1.52,
    rotate: 35,
    stemPath: 'M2 10 Q10 6 18 9',
    stemBoxClass: 'top-1/2 -translate-y-1/2 -right-3 w-5 h-4',
  },
  {
    id: 'br',
    posClass: '-bottom-3 -right-2',
    size: 21,
    petalColor: '#f43f5e',
    petalEdge: '#be123c',
    centerColor: '#fde047',
    delay: 1.78,
    rotate: -28,
    stemPath: 'M4 2 Q10 10 14 16',
    stemBoxClass: '-bottom-2.5 -right-1.5 w-5 h-5',
  },
  {
    id: 'b2',
    posClass: '-bottom-3.5 left-[56%]',
    size: 19,
    petalColor: '#34d399',
    petalEdge: '#059669',
    centerColor: '#fef9c3',
    delay: 1.98,
    rotate: 14,
    stemPath: 'M8 2 Q12 10 9 17',
    stemBoxClass: '-bottom-3 left-[57%] w-4 h-5',
  },
  {
    id: 'b1',
    posClass: '-bottom-3.5 left-[24%]',
    size: 21,
    petalColor: '#fb7185',
    petalEdge: '#e11d48',
    centerColor: '#fef08a',
    delay: 2.12,
    rotate: -12,
    stemPath: 'M10 2 Q6 10 9 17',
    stemBoxClass: '-bottom-3 left-[25%] w-4 h-5',
  },
  {
    id: 'bl',
    posClass: '-bottom-2.5 -left-2.5',
    size: 20,
    petalColor: '#a78bfa',
    petalEdge: '#7c3aed',
    centerColor: '#fde047',
    delay: 2.22,
    rotate: 25,
    stemPath: 'M14 2 Q8 10 4 16',
    stemBoxClass: '-bottom-2 -left-2 w-5 h-5',
  },
];

const PasswordBoxBlooms: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 overflow-visible z-20"
    >
      {/* Delicate creeping vine border accent */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.65, ease: 'easeOut' }}
        className="absolute -inset-[2px] rounded-[13px] border border-emerald-400/70"
      />

      {PASSWORD_BOX_FLOWERS.map((fl, idx) => (
        <React.Fragment key={fl.id}>
          {/* Sprouting stem & tiny leaf */}
          {fl.stemPath && fl.stemBoxClass && (
            <svg
              viewBox="0 0 20 24"
              className={`absolute overflow-visible ${fl.stemBoxClass}`}
            >
              <motion.path
                d={fl.stemPath}
                fill="none"
                stroke="#16a34a"
                strokeWidth="1.8"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{
                  duration: 0.48,
                  delay: Math.max(0, fl.delay - 0.08),
                  ease: 'easeOut',
                }}
              />
              <motion.ellipse
                cx={idx % 2 === 0 ? 7 : 12}
                cy={12}
                rx={3.2}
                ry={1.6}
                fill="#22c55e"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 0.95 }}
                transition={{
                  duration: 0.35,
                  delay: fl.delay + 0.08,
                  ease: 'backOut',
                }}
                style={{
                  transformOrigin: 'center',
                  transform: `rotate(${idx % 2 === 0 ? -32 : 32}deg)`,
                }}
              />
            </svg>
          )}

          {/* Unfurling 5-petal blossom */}
          <motion.svg
            viewBox="0 0 32 32"
            width={fl.size}
            height={fl.size}
            className={`absolute overflow-visible drop-shadow-xs ${fl.posClass}`}
            initial={{ scale: 0, opacity: 0, rotate: fl.rotate - 28 }}
            animate={{
              scale: [0, 1.18, 1, 1.05, 1],
              opacity: [0, 1, 1, 1, 1],
              rotate: [fl.rotate - 28, fl.rotate + 8, fl.rotate, fl.rotate + 4, fl.rotate],
            }}
            transition={{
              duration: 0.78,
              delay: fl.delay,
              ease: 'easeOut',
            }}
          >
            {[0, 72, 144, 216, 288].map((deg) => (
              <ellipse
                key={deg}
                cx="16"
                cy="8.5"
                rx="4.2"
                ry="6.6"
                fill={fl.petalColor}
                stroke={fl.petalEdge}
                strokeWidth="0.7"
                transform={`rotate(${deg} 16 16)`}
              />
            ))}
            <circle
              cx="16"
              cy="16"
              r="3.8"
              fill={fl.centerColor}
              stroke="#ca8a04"
              strokeWidth="0.7"
            />
          </motion.svg>
        </React.Fragment>
      ))}
    </div>
  );
};

export const AuthPortal: React.FC<AuthPortalProps> = ({ onLaunchPhoneIntake }) => {
  const {
    loading,
    dbError,
    hasSuperAdmin,
    municipalities,
    users,
    superAdminIconUrl,
    registerSuperAdmin,
    loginByScopeAndPassword,
    refreshAll,
  } = useIUPOD();

  const prefersReduced = useReducedMotion();

  // Map-driven login prompt state
  const [activePrompt, setActivePrompt] = useState<PromptScopeMode>(null);
  const [selectedDistrictScope, setSelectedDistrictScope] = useState<string>('All Districts');
  const [selectedLgu, setSelectedLgu] = useState<IloiloMapLgu | null>(null);
  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    '1st Congressional District'
  );
  const [staffPassword, setStaffPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [shakeNonce, setShakeNonce] = useState(0);
  const [loginBusy, setLoginBusy] = useState(false);

  // Bloom (3s) -> Whirlpool suction into municipality transition state & refs
  const [whirlpoolPhase, setWhirlpoolPhase] = useState<'idle' | 'blooming' | 'suction'>('idle');
  const [vortexTargetPos, setVortexTargetPos] = useState<{ leftPct: number; topPct: number }>({
    leftPct: 50,
    topPct: 42,
  });
  const whirlpoolActive = whirlpoolPhase !== 'idle';
  const mapWrapRef = useRef<HTMLDivElement | null>(null);
  const passwordBoxRef = useRef<HTMLFormElement | null>(null);
  const saPassBoxRef = useRef<HTMLFormElement | null>(null);
  const saBackdropRef = useRef<HTMLDivElement | null>(null);

  // Super Admin Modal (opened by clicking the I-UPOD icon/title in header)
  const [saModalOpen, setSaModalOpen] = useState(false);
  const [saLoginPass, setSaLoginPass] = useState('');
  const [saShakeNonce, setSaShakeNonce] = useState(0);

  // First-run Super Admin Registration state
  const [saName, setSaName] = useState('');
  const [saEmail, setSaEmail] = useState('district2ppo@gmail.com');
  const [saDesignation, setSaDesignation] = useState('Provincial PMOC Super Admin');
  const [saPassword, setSaPassword] = useState('');
  const [showSaPass, setShowSaPass] = useState(false);
  const [saError, setSaError] = useState<string | null>(null);
  const [saBusy, setSaBusy] = useState(false);

  // Couple Independent Phone Intake Launcher (embedded bottom-right on map)
  const [coupleCode, setCoupleCode] = useState('');
  const [selectedParty, setSelectedParty] = useState<'gate' | 'groom' | 'bride'>('gate');
  const [phoneIntakeCollapsed, setPhoneIntakeCollapsed] = useState(false);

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
        (u.role === 'municipal_encoder' || u.role === 'municipal_assistant') &&
        u.municipalityId === matchedMunicipality.id &&
        u.status === 'Active'
    );
  }, [matchedMunicipality, users]);

  const districtSupervisors = useMemo(() => {
    return users.filter(
      (u) =>
        u.role === 'district_supervisor' &&
        u.municipalityId === selectedDistrict &&
        u.status === 'Active'
    );
  }, [users, selectedDistrict]);

  const provinceManagers = useMemo(() => {
    return users.filter(
      (u) => u.role === 'province_manager' && u.status === 'Active'
    );
  }, [users]);

  const runWhirlpoolSuction = useCallback(async () => {
    const mapEl = mapWrapRef.current;
    const passEl = passwordBoxRef.current || saPassBoxRef.current;
    const backdropEl = saBackdropRef.current;

    if (prefersReduced || !mapEl || !passEl) {
      setWhirlpoolPhase('suction');
      if (passEl) {
        await passEl.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 180,
          fill: 'forwards',
        }).finished.catch(() => {});
      }
      return;
    }

    // Determine exact target municipality on the map (or map center for district/province/SA)
    const mapRect = mapEl.getBoundingClientRect();
    let vortexX = mapRect.left + mapRect.width * 0.5;
    let vortexY = mapRect.top + mapRect.height * 0.42;

    if (selectedLgu) {
      const targetGroup = document.querySelector(`[data-lgu-psgc="${selectedLgu.psgc}"]`);
      if (targetGroup) {
        const lguRect = targetGroup.getBoundingClientRect();
        if (lguRect.width > 0 && lguRect.height > 0) {
          vortexX = lguRect.left + lguRect.width / 2;
          vortexY = lguRect.top + lguRect.height / 2;
        }
      }
    }

    setVortexTargetPos({
      leftPct: Math.max(8, Math.min(92, ((vortexX - mapRect.left) / Math.max(1, mapRect.width)) * 100)),
      topPct: Math.max(8, Math.min(84, ((vortexY - mapRect.top) / Math.max(1, mapRect.height)) * 100)),
    });

    // Phase 1: 3-second small flower bloom growing around the password box
    setWhirlpoolPhase('blooming');
    await new Promise<void>((resolve) => window.setTimeout(resolve, 3000));

    // Phase 2: Box together with all bloomed flowers spirals into the target municipality
    setWhirlpoolPhase('suction');
    await new Promise<void>((resolve) =>
      window.requestAnimationFrame(() => resolve())
    );

    const suctionDuration = 1250;
    const animations: Animation[] = [];

    if (backdropEl) {
      animations.push(
        backdropEl.animate(
          [
            { backgroundColor: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(4px)' },
            { backgroundColor: 'rgba(15, 23, 42, 0)', backdropFilter: 'blur(0px)' },
          ],
          { duration: 340, fill: 'forwards' }
        )
      );
    }

    const boxRect = passEl.getBoundingClientRect();
    const boxCenterX = boxRect.left + boxRect.width / 2;
    const boxCenterY = boxRect.top + boxRect.height / 2;
    const rx = boxCenterX - vortexX;
    const ry = boxCenterY - vortexY;
    const r0 = Math.hypot(rx, ry);
    const theta0 = Math.atan2(ry, rx);

    const STEPS = 44;
    const TOTAL_TURNS = 2.75;
    const spiralFrames: Keyframe[] = [];

    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const pull = Math.pow(t, 1.3);
      const centerLift = r0 < 100 ? 95 * Math.sin(Math.PI * Math.min(1, t * 2.1)) * (1 - t) : 0;
      const radius = r0 * (1 - pull) + centerLift;
      const angle = theta0 + Math.PI * 2 * TOTAL_TURNS * Math.pow(t, 1.15);

      const targetX = vortexX + radius * Math.cos(angle);
      const targetY = vortexY + radius * Math.sin(angle);
      const dx = targetX - boxCenterX;
      const dy = targetY - boxCenterY;

      const scale = Math.max(0.02, 1 - 0.98 * Math.pow(t, 1.35));
      const spinDeg = t * 990;
      const opacity = t < 0.84 ? 1 : Math.max(0, 1 - (t - 0.84) / 0.16);

      spiralFrames.push({
        offset: t,
        opacity,
        transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px) rotate(${spinDeg.toFixed(1)}deg) scale(${scale.toFixed(3)})`,
      });
    }

    passEl.style.zIndex = '60';
    animations.push(
      passEl.animate(spiralFrames, {
        duration: suctionDuration,
        easing: 'linear',
        fill: 'forwards',
      })
    );

    await Promise.race([
      Promise.allSettled(animations.map((a) => a.finished)),
      new Promise<void>((resolve) => window.setTimeout(resolve, suctionDuration + 60)),
    ]);
  }, [prefersReduced, selectedLgu]);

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

  const hasCustomSuperAdminIcon = isSafeImageUrl(superAdminIconUrl);

  const marqueeFacts = useMemo(
    () =>
      getFactsForDateAndMunicipality(new Date(), {
        municipalityName: selectedLgu?.name || null,
        mode: 'exclusive',
      }),
    [selectedLgu?.name]
  );

  const marqueeHasMunicipalFocus = marqueeFacts.some((f) => f.isMunicipalPriority);

  const applicantPhoneIntakeOverlay = (
    <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl shadow-sm p-3.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 whitespace-nowrap">
          <Smartphone className="w-3.5 h-3.5 text-sky-700 shrink-0" />
          <span>Applicant Phone Intake</span>
        </h3>
        <button
          type="button"
          onClick={() => setPhoneIntakeCollapsed((prev) => !prev)}
          aria-label={
            phoneIntakeCollapsed
              ? 'Expand Applicant Phone Intake'
              : 'Minimize Applicant Phone Intake'
          }
          className="p-1 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition cursor-pointer shrink-0"
        >
          {phoneIntakeCollapsed ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {!phoneIntakeCollapsed && (
        <form onSubmit={handleCouplePhoneLaunch} className="mt-2.5 space-y-2">
          <input
            type="text"
            value={coupleCode}
            onChange={(e) => setCoupleCode(e.target.value)}
            placeholder="Couple Code (e.g., UPOD-PAV-A4K2)"
            className="w-full px-2.5 py-2 text-xs font-mono-tabular uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-700"
          />

          <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSelectedParty('gate')}
              className={`py-1.5 text-[11px] font-semibold rounded-md transition cursor-pointer whitespace-nowrap shrink-0 ${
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
              className={`py-1.5 text-[11px] font-semibold rounded-md transition cursor-pointer whitespace-nowrap shrink-0 ${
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
              className={`py-1.5 text-[11px] font-semibold rounded-md transition cursor-pointer whitespace-nowrap shrink-0 ${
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
            className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            Open Mobile Questionnaire
          </button>
        </form>
      )}
    </div>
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
      <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl shadow-md px-3 py-2 flex items-center justify-center">
        <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
      </div>
    ) : !scopeTargetForPrompt.ready ? (
      <div className="bg-white/95 backdrop-blur-xs border border-amber-200 rounded-xl shadow-md px-3 py-2 text-xs text-amber-900">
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
        className={`relative overflow-visible bg-white/95 backdrop-blur-xs border rounded-xl shadow-lg px-3 py-1.5 flex items-center gap-1.5 w-[224px] sm:w-[248px] transition-colors ${
          whirlpoolActive
            ? 'border-emerald-500 ring-2 ring-emerald-400/30'
            : loginError
            ? 'border-rose-500 ring-2 ring-rose-500/20'
            : 'border-slate-300 focus-within:border-slate-900 focus-within:ring-2 focus-within:ring-slate-900/15'
        }`}
      >
        <PasswordBoxBlooms active={whirlpoolActive && !prefersReduced} />
        <input
          type="password"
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
      className="min-h-screen bg-slate-50 flex flex-col overflow-x-clip"
    >
      {/* Minimal Top Header: Icon and Title Only */}
      <header
        onClick={(e) => e.stopPropagation()}
        className="bg-white border-b border-slate-200"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center">
          <button
            type="button"
            onClick={() => {
              if (whirlpoolActive) return;
              setSaError(null);
              setSaModalOpen(true);
            }}
            title="Super Admin Login"
            className="flex items-center gap-2.5 group cursor-pointer focus:outline-none whitespace-nowrap shrink-0"
          >
            {hasCustomSuperAdminIcon ? (
              <img
                src={superAdminIconUrl}
                alt="I-UPOD Super Admin"
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-lg object-contain border border-slate-200 bg-white p-0.5 group-hover:border-slate-400 transition"
              />
            ) : (
              <span className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-slate-900 group-hover:bg-sky-900 text-white text-sm font-extrabold tracking-tight transition">
                I-UPOD
              </span>
            )}
            <div className="text-left">
              <span className="block text-sm font-bold text-slate-900 leading-tight group-hover:text-sky-800 transition">
                i-UPOD
              </span>
              <span className="block text-[11px] text-slate-500 leading-tight">
                Iloilo Unified PMOC Online Database
              </span>
            </div>
          </button>
        </div>
      </header>

      {/* Main Map-Only Workspace */}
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

        {/* Daily & Municipal Almanac Marquee */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`w-full lg:w-3/4 mx-auto rounded-xl border px-3 py-2 flex items-center gap-3 overflow-hidden shadow-2xs ${
            marqueeHasMunicipalFocus
              ? 'bg-amber-50/90 border-amber-300 text-amber-950'
              : 'bg-white/90 border-slate-200 text-slate-800'
          }`}
        >
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 px-2 py-0.5 rounded-md border ${
              marqueeHasMunicipalFocus
                ? 'bg-amber-100 border-amber-300 text-amber-950'
                : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>
              {marqueeHasMunicipalFocus && selectedLgu
                ? selectedLgu.name.replace(/^City of /, '')
                : new Date().toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}
            </span>
          </span>

          <div className="iupod-marquee-wrap flex-1 min-w-0 overflow-hidden">
            <div className="iupod-marquee-track text-xs flex items-center gap-8">
              {[0, 1].map((dup) => (
                <div key={dup} className="flex items-center gap-8 shrink-0 pr-8">
                  {marqueeFacts.map((item) => (
                    <span key={`${dup}-${item.id}`} className="inline-flex items-center gap-2 whitespace-nowrap">
                      <strong className="font-bold">{item.title}:</strong>
                      <span className="text-slate-600">{item.fact}</span>
                      <span className="text-[11px] text-slate-400">({item.source})</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div ref={mapWrapRef} className="w-full lg:w-3/4 mx-auto relative">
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
            bottomRightOverlay={applicantPhoneIntakeOverlay}
          />

          {/* Whirlpool Vortex Target Centered Directly Over Selected Municipality */}
          {whirlpoolPhase === 'suction' && !prefersReduced && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-40 overflow-hidden rounded-2xl"
            >
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${vortexTargetPos.leftPct}%`,
                  top: `${vortexTargetPos.topPct}%`,
                }}
              >
                <motion.svg
                  viewBox="0 0 240 240"
                  className="w-[210px] h-[210px] sm:w-[250px] sm:h-[250px]"
                  initial={{ opacity: 0, scale: 1.25, rotate: 0 }}
                  animate={{
                    opacity: [0, 0.9, 0.85, 0],
                    scale: [1.25, 0.88, 0.32, 0.04],
                    rotate: -900,
                  }}
                  transition={{ duration: 1.25, ease: 'linear' }}
                >
                <defs>
                  <radialGradient id="iupodWhirlpoolGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#0f172a" stopOpacity="0.48" />
                    <stop offset="42%" stopColor="#0284c7" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <circle cx="120" cy="120" r="112" fill="url(#iupodWhirlpoolGlow)" />
                <circle
                  cx="120"
                  cy="120"
                  r="102"
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="2.5"
                  strokeDasharray="34 18 14 18"
                  strokeLinecap="round"
                  opacity="0.7"
                />
                <circle
                  cx="120"
                  cy="120"
                  r="74"
                  fill="none"
                  stroke="#1d4ed8"
                  strokeWidth="2.5"
                  strokeDasharray="24 14 10 14"
                  strokeLinecap="round"
                  opacity="0.8"
                />
                <circle
                  cx="120"
                  cy="120"
                  r="48"
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth="2.5"
                  strokeDasharray="18 10"
                  strokeLinecap="round"
                  opacity="0.85"
                />
                <circle
                  cx="120"
                  cy="120"
                  r="24"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.5"
                  strokeDasharray="10 8"
                  strokeLinecap="round"
                  opacity="0.95"
                />
                </motion.svg>
              </div>
            </div>
          )}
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
          aria-label={!hasSuperAdmin ? 'Register Super Admin' : 'Super Admin Password'}
        >
          {!hasSuperAdmin ? (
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
              <PasswordBoxBlooms active={whirlpoolActive && !prefersReduced} />
              <input
                type="password"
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
    </div>
  );
};
