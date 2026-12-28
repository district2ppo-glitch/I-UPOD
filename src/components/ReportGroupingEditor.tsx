import React from 'react';
import {
  FormQuestionField,
  ReportCategoryGroupRule,
  ReportGroupingConfig,
  ReportGroupingMode,
  ReportNumericBracketRule,
} from '../types';
import { OCCUPATION_SECTORS } from '../data/occupationData';
import { DEFAULT_RELIGION_OPTIONS } from '../data/religionData';
import {
  getAddressScopePreset,
  getAgeBracketsPreset,
  getDateQuarterPreset,
  getDefaultReportGroupingForField,
  getIncomeBracketsPreset,
  getOccupationEmploymentPreset,
  getReligionBroadPreset,
  getScaleGroupingPreset,
} from '../utils/reportGrouping';
import { Layers, MoveDown, MoveUp, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';

interface ReportGroupingEditorProps {
  field: FormQuestionField;
  onChange: (next: ReportGroupingConfig | undefined) => void;
}

function getFieldAvailableChoices(field: FormQuestionField): string[] {
  if (field.type === 'occupation_sector') {
    const opts = field.guidedOptions?.length ? field.guidedOptions : OCCUPATION_SECTORS;
    return opts.map((o) => o.value).filter(Boolean);
  }
  if (field.type === 'religion_group') {
    const opts = field.guidedOptions?.length ? field.guidedOptions : DEFAULT_RELIGION_OPTIONS;
    return opts.map((o) => o.value).filter(Boolean);
  }
  if (field.type === 'yes_no') return ['Yes', 'No'];
  if (field.type === 'scale_1_5') return ['1', '2', '3', '4', '5'];
  return (field.options || []).map((o) => o.trim()).filter(Boolean);
}

function getPresetButtonLabel(field: FormQuestionField): string {
  const lower = (field.label || '').toLowerCase();
  if (field.type === 'occupation_sector') return 'Enable Employed / Student / Unemployed Preset';
  if (field.type === 'religion_group') return 'Enable Broad Faith Summary Preset';
  if (field.type === 'date_birthdate_auto_age') return 'Enable Demographic Age Brackets (18–19, 20–24, ...)';
  if (field.type === 'scale_1_5') return 'Enable Low / Neutral / High Score Preset';
  if (field.type === 'address_ph_foreign') return 'Enable Local vs. Outside Resident Preset';
  if (field.type === 'date') return 'Enable Quarterly (Q1–Q4) Grouping';
  if (
    field.type === 'number' &&
    (lower.includes('income') ||
      lower.includes('salary') ||
      lower.includes('earn') ||
      lower.includes('wage') ||
      lower.includes('peso'))
  ) {
    return 'Enable Income Brackets Preset (with "No Income")';
  }
  if (field.type === 'number') return 'Enable Custom Number Brackets';
  return 'Enable Category Grouping';
}

export const ReportGroupingEditor: React.FC<ReportGroupingEditorProps> = ({
  field,
  onChange,
}) => {
  const cfg = field.reportGrouping;
  const availableChoices = getFieldAvailableChoices(field);

  const patchCfg = (partial: Partial<ReportGroupingConfig>) => {
    const base = cfg || getDefaultReportGroupingForField(field);
    onChange({
      ...base,
      ...partial,
      enabled: partial.enabled !== undefined ? partial.enabled : true,
    });
  };

  if (!cfg || !cfg.enabled) {
    return (
      <div className="mt-3 p-3 bg-teal-50/40 border border-teal-200 rounded-lg space-y-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-teal-900 font-semibold">
            <Layers className="w-3.5 h-3.5 text-teal-700" />
            <span>Report Grouping &amp; Summary Brackets</span>
          </div>
          <button
            type="button"
            onClick={() => onChange(getDefaultReportGroupingForField(field))}
            className="px-2.5 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
          >
            <Sparkles className="w-3 h-3" />
            <span>{getPresetButtonLabel(field)}</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-600 leading-relaxed">
          Keep collecting exact answers on the form, and automatically roll them up into official report categories or number brackets on the Dashboard &amp; CSV exports.
        </p>
      </div>
    );
  }

  const handleModeChange = (nextMode: ReportGroupingMode) => {
    if (nextMode === 'numeric_brackets') {
      const existing = cfg.numericBrackets?.length
        ? cfg.numericBrackets
        : field.type === 'date_birthdate_auto_age'
        ? getAgeBracketsPreset().numericBrackets
        : field.type === 'scale_1_5'
        ? getScaleGroupingPreset().numericBrackets
        : getIncomeBracketsPreset().numericBrackets;
      patchCfg({ mode: nextMode, numericBrackets: existing });
    } else if (nextMode === 'category_map') {
      const existing = cfg.categoryGroups?.length
        ? cfg.categoryGroups
        : field.type === 'occupation_sector'
        ? getOccupationEmploymentPreset().categoryGroups
        : field.type === 'religion_group'
        ? getReligionBroadPreset().categoryGroups
        : [
            {
              id: `grp_${Date.now()}_1`,
              label: 'Group 1',
              matchValues: availableChoices.slice(0, 1),
            },
          ];
      patchCfg({ mode: nextMode, categoryGroups: existing });
    } else if (nextMode === 'address_scope') {
      const preset = getAddressScopePreset();
      patchCfg({
        mode: nextMode,
        localResidentLabel: cfg.localResidentLabel || preset.localResidentLabel,
        otherIloiloLabel: cfg.otherIloiloLabel || preset.otherIloiloLabel,
        otherPhLabel: cfg.otherPhLabel || preset.otherPhLabel,
        foreignLabel: cfg.foreignLabel || preset.foreignLabel,
      });
    } else {
      patchCfg({ mode: nextMode });
    }
  };

  // --- Category Map helpers ---
  const categoryGroups = cfg.categoryGroups || [];
  const updateGroup = (idx: number, patch: Partial<ReportCategoryGroupRule>) => {
    const next = categoryGroups.map((g, i) => (i === idx ? { ...g, ...patch } : g));
    patchCfg({ categoryGroups: next });
  };
  const moveGroup = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= categoryGroups.length) return;
    const next = [...categoryGroups];
    [next[idx], next[target]] = [next[target], next[idx]];
    patchCfg({ categoryGroups: next });
  };
  const removeGroup = (idx: number) => {
    patchCfg({ categoryGroups: categoryGroups.filter((_, i) => i !== idx) });
  };
  const addGroup = () => {
    patchCfg({
      categoryGroups: [
        ...categoryGroups,
        {
          id: `grp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          label: '',
          matchValues: [],
        },
      ],
    });
  };

  const toggleChoiceInGroup = (groupIdx: number, choice: string) => {
    const lowerChoice = choice.toLowerCase();
    const targetGroup = categoryGroups[groupIdx];
    const alreadyInTarget = (targetGroup.matchValues || []).some(
      (v) => v.trim().toLowerCase() === lowerChoice
    );

    const next = categoryGroups.map((g, idx) => {
      const cleaned = (g.matchValues || []).filter(
        (v) => v.trim().toLowerCase() !== lowerChoice
      );
      if (idx === groupIdx) {
        return {
          ...g,
          matchValues: alreadyInTarget ? cleaned : [...cleaned, choice],
        };
      }
      // Remove from other groups so each choice maps cleanly to one report bucket
      return { ...g, matchValues: cleaned };
    });
    patchCfg({ categoryGroups: next });
  };

  // --- Numeric Bracket helpers ---
  const numericBrackets = cfg.numericBrackets || [];
  const updateBracket = (idx: number, patch: Partial<ReportNumericBracketRule>) => {
    const next = numericBrackets.map((b, i) => (i === idx ? { ...b, ...patch } : b));
    patchCfg({ numericBrackets: next });
  };
  const moveBracket = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= numericBrackets.length) return;
    const next = [...numericBrackets];
    [next[idx], next[target]] = [next[target], next[idx]];
    patchCfg({ numericBrackets: next });
  };
  const removeBracket = (idx: number) => {
    patchCfg({ numericBrackets: numericBrackets.filter((_, i) => i !== idx) });
  };
  const addBracket = () => {
    patchCfg({
      numericBrackets: [
        ...numericBrackets,
        {
          id: `brk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          label: '',
          min: null,
          max: null,
        },
      ],
    });
  };

  const availableChoicesLower = new Set(availableChoices.map((c) => c.toLowerCase()));

  return (
    <div className="mt-3 p-3 bg-white border border-teal-200 rounded-lg space-y-3 text-xs">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
        <div className="flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-teal-700" />
          <span className="font-semibold text-slate-900">Report Grouping Rules</span>
          <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-semibold">
            Active on Dashboard &amp; CSV
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={cfg.mode}
            onChange={(e) => handleModeChange(e.target.value as ReportGroupingMode)}
            aria-label="Report grouping mode"
            className="text-[11px] font-medium border border-slate-200 rounded px-2 py-1 bg-slate-50 text-slate-800"
          >
            <option value="category_map">Category Mapping (Group Choices)</option>
            <option value="numeric_brackets">Number / Age Brackets (Min–Max)</option>
            {field.type === 'address_ph_foreign' && (
              <option value="address_scope">Address Scope (Local vs Outside)</option>
            )}
            {field.type === 'date' && (
              <option value="date_quarter">Quarterly Dates (Q1–Q4)</option>
            )}
          </select>

          <button
            type="button"
            onClick={() => onChange(getDefaultReportGroupingForField(field))}
            title="Reset to smart preset for this question"
            className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Preset</span>
          </button>

          <button
            type="button"
            onClick={() => onChange(undefined)}
            className="px-2 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
          >
            Remove Rule
          </button>
        </div>
      </div>

      {/* Quick Presets Bar for Number / Occupation / Religion */}
      {(field.type === 'number' ||
        field.type === 'date_birthdate_auto_age' ||
        field.type === 'occupation_sector' ||
        field.type === 'religion_group' ||
        field.type === 'scale_1_5') && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500">Quick templates:</span>
          {field.type === 'occupation_sector' && (
            <button
              type="button"
              onClick={() => onChange(getOccupationEmploymentPreset())}
              className="px-2 py-0.5 rounded border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 text-[11px] font-medium cursor-pointer"
            >
              Employed / Student / Unemployed
            </button>
          )}
          {field.type === 'religion_group' && (
            <button
              type="button"
              onClick={() => onChange(getReligionBroadPreset())}
              className="px-2 py-0.5 rounded border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 text-[11px] font-medium cursor-pointer"
            >
              Catholic / Other Christian / Islam / Other
            </button>
          )}
          {field.type === 'number' && (
            <button
              type="button"
              onClick={() => onChange(getIncomeBracketsPreset())}
              className="px-2 py-0.5 rounded border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 text-[11px] font-medium cursor-pointer"
            >
              Monthly Income Brackets (₱)
            </button>
          )}
          {(field.type === 'number' || field.type === 'date_birthdate_auto_age') && (
            <button
              type="button"
              onClick={() => onChange(getAgeBracketsPreset())}
              className="px-2 py-0.5 rounded border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 text-[11px] font-medium cursor-pointer"
            >
              Demographic Age Brackets (18–19, 20–24...)
            </button>
          )}
          {field.type === 'scale_1_5' && (
            <button
              type="button"
              onClick={() => onChange(getScaleGroupingPreset())}
              className="px-2 py-0.5 rounded border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 text-[11px] font-medium cursor-pointer"
            >
              Low (1–2) / Neutral (3) / High (4–5)
            </button>
          )}
        </div>
      )}

      {/* MODE 1: CATEGORY MAPPING */}
      {cfg.mode === 'category_map' && (
        <div className="space-y-2.5">
          {categoryGroups.map((grp, gIdx) => {
            const grpLower = new Set(
              (grp.matchValues || []).map((v) => v.trim().toLowerCase())
            );
            const extraCustomValues = (grp.matchValues || []).filter(
              (v) => !availableChoicesLower.has(v.trim().toLowerCase())
            );

            return (
              <div
                key={grp.id}
                className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                    Report Group #{gIdx + 1}:
                  </span>
                  <input
                    type="text"
                    value={grp.label}
                    onChange={(e) => updateGroup(gIdx, { label: e.target.value })}
                    placeholder="e.g., Currently Employed, Student, Unemployed"
                    className="flex-1 px-2.5 py-1 text-xs font-semibold border border-slate-200 rounded bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-700"
                  />
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveGroup(gIdx, -1)}
                      disabled={gIdx === 0}
                      title="Move up"
                      className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                    >
                      <MoveUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveGroup(gIdx, 1)}
                      disabled={gIdx === categoryGroups.length - 1}
                      title="Move down"
                      className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                    >
                      <MoveDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeGroup(gIdx)}
                      title="Delete group"
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Clickable choices from this question */}
                {availableChoices.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-medium text-slate-500">
                      Click answers that belong in &quot;{grp.label || `Group #${gIdx + 1}`}&quot;:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {availableChoices.map((choice) => {
                        const isSelectedHere = grpLower.has(choice.toLowerCase());
                        const otherOwner = !isSelectedHere
                          ? categoryGroups.find(
                              (other, oIdx) =>
                                oIdx !== gIdx &&
                                (other.matchValues || []).some(
                                  (v) => v.trim().toLowerCase() === choice.toLowerCase()
                                )
                            )
                          : undefined;

                        return (
                          <button
                            key={choice}
                            type="button"
                            onClick={() => toggleChoiceInGroup(gIdx, choice)}
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-medium transition cursor-pointer ${
                              isSelectedHere
                                ? 'border-teal-700 bg-teal-700 text-white font-semibold'
                                : otherOwner
                                ? 'border-slate-200 bg-slate-100 text-slate-400 hover:bg-slate-200 hover:text-slate-700'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {choice}
                            {otherOwner && (
                              <span className="ml-1 text-[10px] opacity-75">
                                ({otherOwner.label || 'other'})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Extra custom match values (e.g. None, Housewife, Unemployed) */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                  <span className="text-[10px] font-medium text-slate-500 whitespace-nowrap">
                    {availableChoices.length > 0
                      ? 'Extra keywords (optional, comma-separated):'
                      : 'Matching answers (comma-separated):'}
                  </span>
                  <input
                    type="text"
                    value={
                      availableChoices.length > 0
                        ? extraCustomValues.join(', ')
                        : (grp.matchValues || []).join(', ')
                    }
                    onChange={(e) => {
                      const typed = e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean);
                      if (availableChoices.length > 0) {
                        const chipValues = (grp.matchValues || []).filter((v) =>
                          availableChoicesLower.has(v.trim().toLowerCase())
                        );
                        updateGroup(gIdx, {
                          matchValues: Array.from(new Set([...chipValues, ...typed])),
                        });
                      } else {
                        updateGroup(gIdx, { matchValues: typed });
                      }
                    }}
                    placeholder="e.g., Housewife, None, Unemployed"
                    className="flex-1 px-2 py-1 text-[11px] border border-slate-200 rounded bg-white text-slate-700"
                  />
                </div>
              </div>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={addGroup}
              className="px-2.5 py-1 rounded border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add Report Group</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-600 block">
                Unmapped answers label (blank = keep original):
              </span>
              <input
                type="text"
                value={cfg.unmatchedLabel || ''}
                onChange={(e) => patchCfg({ unmatchedLabel: e.target.value })}
                placeholder="Leave blank or e.g., Others"
                className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-600 block">
                Count blank / skipped answers as (optional):
              </span>
              <input
                type="text"
                value={cfg.blankLabel || ''}
                onChange={(e) => patchCfg({ blankLabel: e.target.value })}
                placeholder="Leave blank to exclude skipped"
                className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
              />
            </label>
          </div>
        </div>
      )}

      {/* MODE 2: NUMERIC / AGE BRACKETS */}
      {cfg.mode === 'numeric_brackets' && (
        <div className="space-y-2.5">
          <div className="space-y-1.5">
            <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              <span className="col-span-5">Bracket Label</span>
              <span className="col-span-3">Min (inclusive)</span>
              <span className="col-span-3">Max (inclusive)</span>
              <span className="col-span-1 text-right">Order</span>
            </div>

            {numericBrackets.map((brk, bIdx) => (
              <div
                key={brk.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center bg-slate-50/70 p-2 rounded-lg border border-slate-200"
              >
                <input
                  type="text"
                  value={brk.label}
                  onChange={(e) => updateBracket(bIdx, { label: e.target.value })}
                  placeholder="e.g., Under ₱5,000"
                  className="sm:col-span-5 px-2.5 py-1 text-xs font-semibold border border-slate-200 rounded bg-white text-slate-900"
                />
                <input
                  type="number"
                  value={brk.min === null || brk.min === undefined ? '' : brk.min}
                  onChange={(e) =>
                    updateBracket(bIdx, {
                      min: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  placeholder="Min (any)"
                  className="sm:col-span-3 px-2 py-1 text-xs font-mono-tabular border border-slate-200 rounded bg-white"
                />
                <input
                  type="number"
                  value={brk.max === null || brk.max === undefined ? '' : brk.max}
                  onChange={(e) =>
                    updateBracket(bIdx, {
                      max: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  placeholder="Max (no limit)"
                  className="sm:col-span-3 px-2 py-1 text-xs font-mono-tabular border border-slate-200 rounded bg-white"
                />
                <div className="sm:col-span-1 flex items-center justify-end gap-0.5">
                  <button
                    type="button"
                    onClick={() => moveBracket(bIdx, -1)}
                    disabled={bIdx === 0}
                    title="Move up"
                    className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                  >
                    <MoveUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveBracket(bIdx, 1)}
                    disabled={bIdx === numericBrackets.length - 1}
                    title="Move down"
                    className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                  >
                    <MoveDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBracket(bIdx)}
                    title="Delete bracket"
                    className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addBracket}
            className="px-2.5 py-1 rounded border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Add Bracket</span>
          </button>

          <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-200 space-y-1.5">
            <label className="flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="text-[11px] font-semibold text-amber-950 whitespace-nowrap">
                Count blank / skipped answers as:
              </span>
              <input
                type="text"
                value={cfg.blankLabel || ''}
                onChange={(e) => patchCfg({ blankLabel: e.target.value })}
                placeholder="e.g., No Income (leave empty to skip blanks)"
                className="flex-1 px-2.5 py-1 text-xs border border-amber-300 rounded bg-white text-slate-900"
              />
            </label>
            <p className="text-[11px] text-amber-900/80 leading-relaxed">
              Tip: If this question is conditionally hidden for Unemployed, Housekeeper, or Student applicants, entering <strong>No Income</strong> here ensures those submitted applicants are automatically counted in your <strong>No Income</strong> bracket so totals add up to 100%.
            </p>
          </div>
        </div>
      )}

      {/* MODE 3: ADDRESS SCOPE */}
      {cfg.mode === 'address_scope' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600 block">
              Same Municipality Label
            </span>
            <input
              type="text"
              value={cfg.localResidentLabel || ''}
              onChange={(e) => patchCfg({ localResidentLabel: e.target.value })}
              placeholder="Local Resident"
              className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600 block">
              Other Iloilo Town / City Label
            </span>
            <input
              type="text"
              value={cfg.otherIloiloLabel || ''}
              onChange={(e) => patchCfg({ otherIloiloLabel: e.target.value })}
              placeholder="Other Iloilo Municipality / City"
              className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600 block">
              Other PH Province Label
            </span>
            <input
              type="text"
              value={cfg.otherPhLabel || ''}
              onChange={(e) => patchCfg({ otherPhLabel: e.target.value })}
              placeholder="Other PH Province / City"
              className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600 block">
              Foreign / Abroad Label
            </span>
            <input
              type="text"
              value={cfg.foreignLabel || ''}
              onChange={(e) => patchCfg({ foreignLabel: e.target.value })}
              placeholder="Abroad / Foreign"
              className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
            />
          </label>
        </div>
      )}

      {/* MODE 4: QUARTERLY DATES */}
      {cfg.mode === 'date_quarter' && (
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
          Dates will be compiled into quarterly totals (<strong>Q1</strong> Jan–Mar,{' '}
          <strong>Q2</strong> Apr–Jun, <strong>Q3</strong> Jul–Sep, <strong>Q4</strong> Oct–Dec)
          in Report Summary mode and CSV exports.
        </div>
      )}
    </div>
  );
};
