import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  RotateCcw,
} from 'lucide-react';
import { GuidedChoiceOption } from '../types';
import {
  StructuredOccupationMeta,
  formatStructuredOccupation,
  getOccupationSectorOption,
  isStructuredOccupationComplete,
  parseOccupationFromValue,
  resolveOccupationOptions,
} from '../data/occupationData';

interface StepByStepOccupationInputProps {
  value: string;
  meta?: StructuredOccupationMeta | null;
  customOptions?: GuidedChoiceOption[];
  onChange: (formattedValue: string, meta: StructuredOccupationMeta | null) => void;
}

export const StepByStepOccupationInput: React.FC<StepByStepOccupationInputProps> = ({
  value,
  meta,
  customOptions,
  onChange,
}) => {
  const options = useMemo(() => resolveOccupationOptions(customOptions), [customOptions]);
  const initialParsed = parseOccupationFromValue(value, meta, options);
  const [selectedSector, setSelectedSector] = useState<string>(initialParsed?.sector || '');
  const [specificWork, setSpecificWork] = useState<string>(initialParsed?.specificWork || '');
  const [isEditing, setIsEditing] = useState<boolean>(
    !isStructuredOccupationComplete(initialParsed, options)
  );

  // Sync if parent switches couple/party or loads saved answers without clobbering trailing spaces while typing
  useEffect(() => {
    const parsed = parseOccupationFromValue(value, meta, options);
    const nextSector = parsed?.sector || '';
    const nextSpecific = parsed?.specificWork || '';
    setSelectedSector(nextSector);
    setSpecificWork((prev) => (prev.trim() === nextSpecific ? prev : nextSpecific));
    if (!nextSector) {
      setIsEditing(true);
    }
  }, [value, meta, options]);

  const activeSectorOption = getOccupationSectorOption(selectedSector, options);
  const currentMeta: StructuredOccupationMeta | null = selectedSector
    ? {
        sector: selectedSector,
        specificWork: activeSectorOption?.requiresSpecific ? specificWork.trim() : undefined,
      }
    : null;
  const isComplete = isStructuredOccupationComplete(currentMeta, options);
  const formattedSummary = formatStructuredOccupation(currentMeta, options);

  const handleSelectSector = (sector: string) => {
    const opt = getOccupationSectorOption(sector, options);
    setSelectedSector(sector);
    if (!opt?.requiresSpecific) {
      setSpecificWork('');
      const nextMeta: StructuredOccupationMeta = { sector };
      onChange(formatStructuredOccupation(nextMeta, options), nextMeta);
      setIsEditing(false);
    } else {
      const nextText = sector === selectedSector ? specificWork : '';
      setSpecificWork(nextText);
      const nextMeta: StructuredOccupationMeta = {
        sector,
        specificWork: nextText.trim() || undefined,
      };
      onChange(formatStructuredOccupation(nextMeta, options), nextMeta);
      setIsEditing(true);
    }
  };

  const handlePickSubOption = (sub: string) => {
    if (!selectedSector) return;
    setSpecificWork(sub);
    const nextMeta: StructuredOccupationMeta = {
      sector: selectedSector,
      specificWork: sub.trim(),
    };
    onChange(formatStructuredOccupation(nextMeta, options), nextMeta);
    setIsEditing(false);
  };

  const handleSpecificWorkChange = (text: string) => {
    setSpecificWork(text);
    if (!selectedSector) return;
    const nextMeta: StructuredOccupationMeta = {
      sector: selectedSector,
      specificWork: text.trim() || undefined,
    };
    onChange(formatStructuredOccupation(nextMeta, options), nextMeta);
  };

  const handleBackToSectors = () => {
    setSelectedSector('');
    setSpecificWork('');
    onChange('', null);
    setIsEditing(true);
  };

  // Completed compact summary view
  if (isComplete && !isEditing && activeSectorOption) {
    return (
      <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                {activeSectorOption.value}
              </p>
              <p className="text-sm font-bold text-slate-900 break-words mt-0.5">
                {activeSectorOption.requiresSpecific ? specificWork.trim() : formattedSummary}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="min-h-[40px] text-xs font-semibold text-slate-700 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-slate-300 bg-white flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Change</span>
          </button>
        </div>
      </div>
    );
  }

  // Step 2: Specific job title / line of work for selected 2-step sector
  if (selectedSector && activeSectorOption?.requiresSpecific) {
    const canConfirm = Boolean(specificWork.trim());
    const presets = (activeSectorOption.subOptions || []).filter(Boolean);

    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-teal-800 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-md">
            <Briefcase className="w-3.5 h-3.5" />
            <span>{activeSectorOption.value}</span>
          </span>
          <button
            type="button"
            onClick={handleBackToSectors}
            className="min-h-[36px] px-2 text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>

        <label className="text-xs font-bold text-slate-800 block">
          {activeSectorOption.specificPrompt || `Specify your job title under ${activeSectorOption.value}`}
          <span className="text-rose-600 ml-1">*</span>
        </label>

        {presets.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {presets.map((sub) => {
              const active = specificWork.trim().toLowerCase() === sub.toLowerCase();
              return (
                <button
                  key={sub}
                  type="button"
                  onClick={() => handlePickSubOption(sub)}
                  className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {sub}
                </button>
              );
            })}
          </div>
        )}

        <div className="space-y-1.5">
          <input
            type="text"
            value={specificWork}
            onChange={(e) => handleSpecificWorkChange(e.target.value)}
            placeholder={activeSectorOption.specificPlaceholder || 'Enter your specific job title or work'}
            className="w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm border border-slate-300 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
            autoComplete="off"
          />
          {specificWork.trim() ? (
            <p className="text-xs text-slate-500">
              Saved as:{' '}
              <span className="font-semibold text-slate-800">
                {activeSectorOption.value} — {specificWork.trim()}
              </span>
            </p>
          ) : null}
        </div>

        {canConfirm && (
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className="w-full sm:w-auto sm:ml-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Confirm</span>
          </button>
        )}
      </div>
    );
  }

  // Step 1: Choose Employment Sector / Category
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
      <div className="flex items-start gap-2 rounded-lg bg-sky-50 border border-sky-200 px-3 py-2 text-xs text-sky-900">
        <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <span>Choose your employment category first, then enter your job title.</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {options.map((opt) => {
          const isSelected = selectedSector === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleSelectSector(opt.value)}
              className={`min-h-[52px] text-left p-3.5 rounded-xl border transition-all flex items-center justify-between gap-2.5 cursor-pointer active:scale-[0.99] ${
                isSelected
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white hover:border-slate-400 text-slate-900'
              }`}
            >
              <div className="min-w-0">
                <p
                  className={`text-sm font-bold leading-snug ${
                    isSelected ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {opt.value}
                </p>
                {opt.hint && (
                  <p
                    className={`text-xs leading-snug mt-0.5 ${
                      isSelected ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {opt.hint}
                  </p>
                )}
              </div>
              {opt.requiresSpecific ? (
                <ChevronRight
                  className={`w-4 h-4 shrink-0 ${
                    isSelected ? 'text-slate-200' : 'text-slate-400'
                  }`}
                />
              ) : (
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 ${
                    isSelected ? 'text-emerald-300' : 'text-slate-300'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
