import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HeartHandshake,
  Info,
  RotateCcw,
} from 'lucide-react';
import { GuidedChoiceOption } from '../types';
import {
  StructuredReligionMeta,
  findReligionOption,
  formatStructuredReligion,
  isStructuredReligionComplete,
  parseReligionFromValue,
  resolveReligionOptions,
} from '../data/religionData';

interface StepByStepReligionInputProps {
  value: string;
  meta?: StructuredReligionMeta | null;
  customOptions?: GuidedChoiceOption[];
  onChange: (formattedValue: string, meta: StructuredReligionMeta | null) => void;
}

export const StepByStepReligionInput: React.FC<StepByStepReligionInputProps> = ({
  value,
  meta,
  customOptions,
  onChange,
}) => {
  const options = useMemo(() => resolveReligionOptions(customOptions), [customOptions]);
  const initialParsed = parseReligionFromValue(value, meta, options);

  const [selectedGroup, setSelectedGroup] = useState<string>(initialParsed?.group || '');
  const [specificReligion, setSpecificReligion] = useState<string>(
    initialParsed?.specificReligion || ''
  );
  const [isEditing, setIsEditing] = useState<boolean>(
    !isStructuredReligionComplete(initialParsed, options)
  );

  useEffect(() => {
    const parsed = parseReligionFromValue(value, meta, options);
    const nextGroup = parsed?.group || '';
    const nextSpecific = parsed?.specificReligion || '';
    setSelectedGroup(nextGroup);
    setSpecificReligion((prev) => (prev.trim() === nextSpecific ? prev : nextSpecific));
    if (!nextGroup) {
      setIsEditing(true);
    }
  }, [value, meta, options]);

  const activeOption = findReligionOption(selectedGroup, options);
  const currentMeta: StructuredReligionMeta | null = selectedGroup
    ? {
        group: selectedGroup,
        specificReligion: activeOption?.requiresSpecific ? specificReligion.trim() : undefined,
      }
    : null;
  const isComplete = isStructuredReligionComplete(currentMeta, options);
  const formattedSummary = formatStructuredReligion(currentMeta, options);

  const handleSelectGroup = (groupValue: string) => {
    const opt = findReligionOption(groupValue, options);
    setSelectedGroup(groupValue);
    if (!opt?.requiresSpecific) {
      setSpecificReligion('');
      const nextMeta: StructuredReligionMeta = { group: groupValue };
      onChange(formatStructuredReligion(nextMeta, options), nextMeta);
      setIsEditing(false);
    } else {
      const nextText = groupValue === selectedGroup ? specificReligion : '';
      setSpecificReligion(nextText);
      const nextMeta: StructuredReligionMeta = {
        group: groupValue,
        specificReligion: nextText.trim() || undefined,
      };
      onChange(formatStructuredReligion(nextMeta, options), nextMeta);
      setIsEditing(true);
    }
  };

  const handlePickSubOption = (sub: string) => {
    if (!selectedGroup) return;
    setSpecificReligion(sub);
    const nextMeta: StructuredReligionMeta = {
      group: selectedGroup,
      specificReligion: sub.trim(),
    };
    onChange(formatStructuredReligion(nextMeta, options), nextMeta);
    setIsEditing(false);
  };

  const handleSpecificChange = (text: string) => {
    setSpecificReligion(text);
    if (!selectedGroup) return;
    const nextMeta: StructuredReligionMeta = {
      group: selectedGroup,
      specificReligion: text.trim() || undefined,
    };
    onChange(formatStructuredReligion(nextMeta, options), nextMeta);
  };

  const handleBackToGroups = () => {
    setSelectedGroup('');
    setSpecificReligion('');
    onChange('', null);
    setIsEditing(true);
  };

  // Completed compact summary view
  if (isComplete && !isEditing && activeOption) {
    return (
      <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                {activeOption.value}
              </p>
              <p className="text-sm font-bold text-slate-900 break-words mt-0.5">
                {activeOption.requiresSpecific ? specificReligion.trim() : formattedSummary}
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

  // Step 2: Sub-choices & custom box for Protestant / Other (or custom 2-step religion)
  if (selectedGroup && activeOption?.requiresSpecific) {
    const canConfirm = Boolean(specificReligion.trim());
    const presets = (activeOption.subOptions || []).filter(Boolean);

    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-indigo-800 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-md">
            <HeartHandshake className="w-3.5 h-3.5" />
            <span>{activeOption.value}</span>
          </span>
          <button
            type="button"
            onClick={handleBackToGroups}
            className="min-h-[36px] px-2 text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>

        <label className="text-xs font-bold text-slate-800 block">
          {activeOption.specificPrompt || `Specify your denomination / faith under ${activeOption.value}`}
          <span className="text-rose-600 ml-1">*</span>
        </label>

        {presets.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {presets.map((sub) => {
              const active = specificReligion.trim().toLowerCase() === sub.toLowerCase();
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
            value={specificReligion}
            onChange={(e) => handleSpecificChange(e.target.value)}
            placeholder={
              activeOption.specificPlaceholder || 'Or type your specific denomination / faith...'
            }
            className="w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm border border-slate-300 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
            autoComplete="off"
          />
          {specificReligion.trim() ? (
            <p className="text-xs text-slate-500">
              Saved as:{' '}
              <span className="font-semibold text-slate-800">
                {activeOption.value} — {specificReligion.trim()}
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

  // Step 1: Choose Religion Group
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
      <div className="flex items-start gap-2 rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-2 text-xs text-indigo-950">
        <Info className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
        <span>
          Other Christian groups (Baptist, Adventist, UCCP, etc.) go under <strong>Protestant</strong>.
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {options.map((opt) => {
          const isSelected = selectedGroup === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleSelectGroup(opt.value)}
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
