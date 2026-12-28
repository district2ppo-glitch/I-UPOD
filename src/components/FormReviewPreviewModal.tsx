import React, { useEffect, useMemo, useState } from 'react';
import { FormStage, FormTemplate, Municipality } from '../types';
import { getFieldStage } from '../utils/pmocUtils';
import { IntakePreviewConfig, MobilePhoneIntake } from './MobilePhoneIntake';
import {
  Building2,
  Eye,
  Globe,
  Monitor,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react';

interface FormReviewPreviewModalProps {
  open: boolean;
  onClose: () => void;
  draftForm: FormTemplate;
  municipalities: Municipality[];
  activeMunicipality: Municipality | null;
  initialStageFilter?: 'all' | FormStage;
}

type StageJump = 'start' | 'part1_groom' | 'part1_bride' | 'part2_groom' | 'part2_bride';

export const FormReviewPreviewModal: React.FC<FormReviewPreviewModalProps> = ({
  open,
  onClose,
  draftForm,
  municipalities,
  activeMunicipality,
  initialStageFilter = 'all',
}) => {
  const [scenario, setScenario] = useState<'online' | 'walkin'>('online');
  const [stageJump, setStageJump] = useState<StageJump>('start');
  const [viewport, setViewport] = useState<'phone' | 'desktop'>('phone');
  const [walkInMuniId, setWalkInMuniId] = useState<string>(
    activeMunicipality?.id || municipalities[0]?.id || ''
  );
  const [sessionNonce, setSessionNonce] = useState(0);

  const part2Count = useMemo(
    () => draftForm.fields.filter((f) => getFieldStage(f) === 'part2_office_exam').length,
    [draftForm.fields]
  );
  const hasPart2 = part2Count > 0;

  useEffect(() => {
    if (!open) return;
    if (initialStageFilter === 'part2_office_exam' && hasPart2) {
      setStageJump('part2_groom');
    } else if (initialStageFilter === 'part1_pre_intake') {
      setStageJump('part1_groom');
    } else {
      setStageJump('start');
    }
    setSessionNonce((n) => n + 1);
  }, [open, initialStageFilter, hasPart2]);

  const selectedWalkInMunicipality = useMemo(() => {
    if (activeMunicipality && municipalities.length <= 1) return activeMunicipality;
    return (
      municipalities.find((m) => m.id === walkInMuniId) ||
      activeMunicipality ||
      municipalities[0] ||
      null
    );
  }, [activeMunicipality, municipalities, walkInMuniId]);

  const previewConfig: IntakePreviewConfig = useMemo(
    () => ({
      scenario,
      draftForm,
      municipalities,
      defaultMunicipality: selectedWalkInMunicipality,
      initialStageJump: stageJump,
    }),
    [scenario, draftForm, municipalities, selectedWalkInMunicipality, stageJump]
  );

  if (!open) return null;

  const triggerRestart = (nextScenario?: 'online' | 'walkin', nextJump?: StageJump) => {
    if (nextScenario) setScenario(nextScenario);
    if (nextJump) setStageJump(nextJump);
    setSessionNonce((n) => n + 1);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Review and Test Form Sandbox"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[92vh] bg-slate-100 border border-slate-300 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Sandbox Header */}
        <div className="bg-white border-b border-slate-200 px-4 py-3 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
                <Eye className="w-4 h-4 text-sky-700" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  Form Review &amp; Interactive Test Window
                </h2>
                <p className="text-[11px] text-amber-800 font-semibold flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Sandbox preview — all answers, logic &amp; checks run live, but NO records are saved.</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* Viewport switcher */}
              <div className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewport('phone')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer transition ${
                    viewport === 'phone'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Phone</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewport('desktop')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer transition ${
                    viewport === 'desktop'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Kiosk / Wide</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSessionNonce((n) => n + 1)}
                title="Reset test session"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Review Window"
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scenario + Quick-Jump Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            {/* Online vs Walk-In Scenario */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => triggerRestart('online', 'start')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    scenario === 'online'
                      ? 'bg-sky-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Online Scenario</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerRestart('walkin', 'start')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    scenario === 'walkin'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Walk-In Scenario</span>
                </button>
              </div>

              {scenario === 'walkin' && municipalities.length > 1 && (
                <select
                  value={selectedWalkInMunicipality?.id || ''}
                  onChange={(e) => {
                    setWalkInMuniId(e.target.value);
                    setSessionNonce((n) => n + 1);
                  }}
                  aria-label="Test Walk-In Municipality"
                  className="text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                >
                  {municipalities.map((m) => (
                    <option key={m.id} value={m.id}>
                      Walk-In LGU: {m.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Quick-Jump Shortcuts */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-semibold text-slate-500 mr-0.5">Jump to:</span>
              <button
                type="button"
                onClick={() => triggerRestart(scenario, 'start')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer border transition ${
                  stageJump === 'start'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {scenario === 'online' ? '1. Pick LGU & Register' : '1. Walk-In Register'}
              </button>
              <button
                type="button"
                onClick={() => triggerRestart(scenario, 'part1_groom')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer border transition ${
                  stageJump === 'part1_groom'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Part 1 (Groom)
              </button>
              <button
                type="button"
                onClick={() => triggerRestart(scenario, 'part1_bride')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer border transition ${
                  stageJump === 'part1_bride'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Part 1 (Bride)
              </button>
              {hasPart2 ? (
                <>
                  <button
                    type="button"
                    onClick={() => triggerRestart(scenario, 'part2_groom')}
                    title="Open Part 2 directly as Groom — no code or PIN required"
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer border transition whitespace-nowrap ${
                      stageJump === 'part2_groom'
                        ? 'bg-sky-700 text-white border-sky-700'
                        : 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100'
                    }`}
                  >
                    Part 2 · Groom ({part2Count})
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerRestart(scenario, 'part2_bride')}
                    title="Open Part 2 directly as Bride — no code or PIN required"
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer border transition whitespace-nowrap ${
                      stageJump === 'part2_bride'
                        ? 'bg-sky-700 text-white border-sky-700'
                        : 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100'
                    }`}
                  >
                    Part 2 · Bride ({part2Count})
                  </button>
                </>
              ) : (
                <span className="text-[11px] text-slate-400 px-1.5">
                  Part 2: 0 questions yet
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Live Interactive Preview Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 flex justify-center items-start bg-slate-200/70">
          <div
            className={`w-full transition-all duration-200 bg-slate-50 shadow-xl overflow-y-auto ${
              viewport === 'phone'
                ? 'max-w-[412px] h-full rounded-[28px] border-[6px] border-slate-800'
                : 'max-w-4xl h-full rounded-2xl border border-slate-300'
            }`}
          >
            <MobilePhoneIntake
              key={`${sessionNonce}-${scenario}-${stageJump}-${selectedWalkInMunicipality?.id || 'none'}`}
              previewConfig={previewConfig}
              onExit={onClose}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
