import React, { useState, useEffect } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import {
  ConditionalAlertRule,
  ConditionalDisplayRule,
  FormQuestionField,
  FormStage,
  FormTemplate,
  QuestionAudience,
  QuestionCategory,
  QuestionType,
} from '../types';
import {
  DUAL_PARTY_STARTER_BLOCKS,
  PART2_OFFICE_STARTER_BLOCKS,
  WORLD_COUNTRIES_PH_FIRST,
} from '../data/iloiloPresets';
import { getFieldStage } from '../utils/pmocUtils';
import {
  Plus,
  Trash2,
  MoveUp,
  MoveDown,
  Copy,
  Check,
  Sparkles,
  GitBranch,
  AlertTriangle,
  Users,
  Save,
  Loader2,
  Columns2,
  Columns3,
  Square,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';

interface FormBuilderProps {
  onGoToCouples: () => void;
}

const QUESTION_TYPE_OPTIONS: Array<{ value: QuestionType; label: string; slash: string }> = [
  { value: 'text', label: 'Short Text', slash: '/text' },
  { value: 'textarea', label: 'Long Answer', slash: '/long' },
  { value: 'radio', label: 'Single Choice', slash: '/choice' },
  { value: 'checkbox', label: 'Multiple Checkboxes', slash: '/multi' },
  { value: 'select', label: 'Dropdown Menu', slash: '/dropdown' },
  { value: 'yes_no', label: 'Yes / No', slash: '/yesno' },
  { value: 'date_birthdate_auto_age', label: 'Birthdate (Auto-Age)', slash: '/birthdate' },
  { value: 'date', label: 'Calendar Date', slash: '/date' },
  { value: 'number', label: 'Number', slash: '/number' },
  { value: 'scale_1_5', label: '1 to 5 Rating Scale', slash: '/scale' },
];

const CATEGORIES: QuestionCategory[] = [
  'Basic Information',
  'Marriage & Relationship',
  'Family Planning',
  'Financial Readiness',
  'Health & Legal',
  'General',
];

function createBlankField(
  type: QuestionType = 'text',
  stage: FormStage = 'part1_pre_intake'
): FormQuestionField {
  const needsOptions = type === 'radio' || type === 'checkbox' || type === 'select';
  return {
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: '',
    type,
    category: 'Basic Information',
    stage,
    required: true,
    audience: 'both',
    mustMatchPartner: false,
    options: needsOptions ? ['Option 1', 'Option 2'] : undefined,
    placeholder: '',
    helperText: '',
    layoutWidth: 'full',
  };
}

export const FormBuilder: React.FC<FormBuilderProps> = ({ onGoToCouples }) => {
  const { activeForm, activeMunicipality, isSuperAdmin, saveFormTemplate } = useIUPOD();

  const [draft, setDraft] = useState<FormTemplate>(activeForm);
  const [stageFilter, setStageFilter] = useState<'all' | FormStage>('all');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);
  const [slashTargetId, setSlashTargetId] = useState<string | null>(null);
  const [expandedOptionsIds, setExpandedOptionsIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setDraft(activeForm);
    setDirty(false);
    setSaveNotice(null);
  }, [activeForm]);

  const updateDraft = (updater: (prev: FormTemplate) => FormTemplate) => {
    setDraft((prev) => updater(prev));
    setDirty(true);
    setSaveNotice(null);
  };

  if (!isSuperAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Only the Super Admin can access or edit questionnaire forms.
      </div>
    );
  }

  const handleSave = async () => {
    setSaving(true);
    setSaveNotice(null);
    const cleaned: FormTemplate = {
      ...draft,
      fields: draft.fields.map((f, idx) => {
        const stg = getFieldStage(f);
        return {
          ...f,
          stage: stg,
          label: f.label.trim() || `Untitled Question ${idx + 1}`,
          mustMatchPartner:
            stg === 'part1_pre_intake' && f.audience === 'both' ? f.mustMatchPartner : false,
        };
      }),
    };
    const res = await saveFormTemplate(cleaned);
    setSaving(false);
    if (res.success) {
      setDirty(false);
      setSaveNotice({ type: 'ok', text: 'Form saved to Supabase for Part 1 phone intake and Part 2 office exam.' });
    } else {
      setSaveNotice({ type: 'err', text: res.error || 'Failed to save form.' });
    }
  };

  const handleAddField = (type: QuestionType = 'text', preset?: Omit<FormQuestionField, 'id'>) => {
    const targetStage: FormStage =
      stageFilter === 'part2_office_exam' ? 'part2_office_exam' : 'part1_pre_intake';
    const newField: FormQuestionField = preset
      ? { ...preset, id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` }
      : createBlankField(type, targetStage);

    updateDraft((prev) => ({
      ...prev,
      fields: [...prev.fields, newField],
    }));
  };

  const handleInsertStarterSet = (which: 'part1' | 'part2') => {
    const source = which === 'part2' ? PART2_OFFICE_STARTER_BLOCKS : DUAL_PARTY_STARTER_BLOCKS;
    const added: FormQuestionField[] = source.map((b, i) => ({
      ...b,
      id: `q_${Date.now()}_${which}_${i}_${Math.random().toString(36).slice(2, 5)}`,
    }));
    updateDraft((prev) => ({
      ...prev,
      fields: [...prev.fields, ...added],
    }));
  };

  const updateField = (id: string, patch: Partial<FormQuestionField>) => {
    updateDraft((prev) => ({
      ...prev,
      fields: prev.fields.map((f) => {
        if (f.id !== id) return f;
        const merged = { ...f, ...patch };
        if (merged.audience !== 'both' || getFieldStage(merged) === 'part2_office_exam') {
          merged.mustMatchPartner = false;
        }
        return merged;
      }),
    }));
  };

  const handleTypeChange = (id: string, newType: QuestionType) => {
    const field = draft.fields.find((f) => f.id === id);
    if (!field) return;
    const needsOptions = newType === 'radio' || newType === 'checkbox' || newType === 'select';
    updateField(id, {
      type: newType,
      options: needsOptions
        ? field.options && field.options.length > 0
          ? field.options
          : ['Option 1', 'Option 2']
        : undefined,
    });
    setSlashTargetId(null);
  };

  const moveField = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= draft.fields.length) return;
    updateDraft((prev) => {
      const arr = [...prev.fields];
      const [item] = arr.splice(index, 1);
      arr.splice(nextIdx, 0, item);
      return { ...prev, fields: arr };
    });
  };

  const duplicateField = (index: number) => {
    const source = draft.fields[index];
    if (!source) return;
    const copy: FormQuestionField = {
      ...source,
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: source.label ? `${source.label} (Copy)` : '',
      options: source.options ? [...source.options] : undefined,
    };
    updateDraft((prev) => {
      const arr = [...prev.fields];
      arr.splice(index + 1, 0, copy);
      return { ...prev, fields: arr };
    });
  };

  const removeField = (id: string) => {
    updateDraft((prev) => ({
      ...prev,
      fields: prev.fields.filter((f) => f.id !== id),
    }));
  };

  const handleClearBlank = () => {
    updateDraft((prev) => ({
      ...prev,
      fields: [],
    }));
  };

  const part1Count = draft.fields.filter((f) => getFieldStage(f) === 'part1_pre_intake').length;
  const part2Count = draft.fields.filter((f) => getFieldStage(f) === 'part2_office_exam').length;
  const matchCount = draft.fields.filter(
    (f) => getFieldStage(f) === 'part1_pre_intake' && f.mustMatchPartner && f.audience === 'both'
  ).length;

  const displayedFields = draft.fields
    .map((f, originalIdx) => ({ field: f, originalIdx }))
    .filter(({ field }) =>
      stageFilter === 'all' ? true : getFieldStage(field) === stageFilter
    );

  return (
    <div className="space-y-6">
      {/* Workspace Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>
              {activeMunicipality
                ? `Municipality of ${activeMunicipality.name}`
                : isSuperAdmin
                ? 'Provincial Standard Template'
                : 'Intake Form'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{part1Count} Part 1 (Phone)</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-semibold text-sky-800">
              {part2Count} Part 2 (In-Office Exam)
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-semibold text-amber-700">
              {matchCount} match {matchCount === 1 ? 'rule' : 'rules'}
            </span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Two-Stage Bride & Groom Form Builder
          </h1>
          <p className="text-xs text-slate-500">
            Assign each question to <strong>Part 1 (Pre-Office Phone)</strong> or <strong>Part 2 (In-Office Blind Exam)</strong>. Part 2 is PIN-locked, shuffled per partner, and hidden from the couple after submission.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {draft.fields.length > 0 && (
            <button
              type="button"
              onClick={handleClearBlank}
              className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 rounded-lg transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Start Blank</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleInsertStarterSet('part1')}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>+ Part 1 Starters</span>
          </button>

          <button
            type="button"
            onClick={() => handleInsertStarterSet('part2')}
            className="px-3 py-2 text-xs font-semibold text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-700" />
            <span>+ Part 2 Office Starters</span>
          </button>

          <button
            type="button"
            onClick={onGoToCouples}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>QR &amp; PINs</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
              dirty
                ? 'bg-sky-700 hover:bg-sky-800 text-white'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Saving...' : dirty ? 'Save Form Changes' : 'Saved to Cloud'}</span>
          </button>
        </div>
      </div>

      {saveNotice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            saveNotice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {saveNotice.type === 'ok' ? (
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{saveNotice.text}</span>
        </div>
      )}

      {/* Stage Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
          <button
            type="button"
            onClick={() => setStageFilter('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap ${
              stageFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Questions ({draft.fields.length})
          </button>
          <button
            type="button"
            onClick={() => setStageFilter('part1_pre_intake')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap ${
              stageFilter === 'part1_pre_intake'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Part 1 · Phone Intake ({part1Count})
          </button>
          <button
            type="button"
            onClick={() => setStageFilter('part2_office_exam')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap ${
              stageFilter === 'part2_office_exam'
                ? 'bg-white text-sky-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Part 2 · In-Office Exam ({part2Count})
          </button>
        </div>

        <p className="text-xs text-slate-500">
          {stageFilter === 'part2_office_exam'
            ? 'Showing Part 2 only — shuffled per partner, requires office PIN, hidden from couples after submit.'
            : stageFilter === 'part1_pre_intake'
            ? 'Showing Part 1 only — pre-filled on phones before visiting the office.'
            : 'Up to 3 blocks can sit in the same row (1/3 width).'}
        </p>
      </div>

      {/* Document Canvas */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        {/* Editable Title & Description */}
        <div className="border-b border-slate-200 pb-6 space-y-2">
          <input
            type="text"
            value={draft.title}
            onChange={(e) => updateDraft((p) => ({ ...p, title: e.target.value }))}
            placeholder="Untitled Intake Questionnaire"
            className="w-full text-2xl font-bold text-slate-900 bg-transparent focus:outline-none focus:ring-0 placeholder:text-slate-300"
          />
          <textarea
            rows={2}
            value={draft.description}
            onChange={(e) => updateDraft((p) => ({ ...p, description: e.target.value }))}
            placeholder="Add brief instructions for Bride and Groom answering independently on their phones..."
            className="w-full text-sm text-slate-600 bg-transparent resize-none focus:outline-none focus:ring-0 placeholder:text-slate-300"
          />
        </div>

        {/* Empty State */}
        {displayedFields.length === 0 ? (
          <div className="py-12 px-6 border border-dashed border-slate-300 rounded-xl text-center space-y-4">
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="text-base font-bold text-slate-900">
                {stageFilter === 'part2_office_exam'
                  ? 'No Part 2 In-Office Questions Yet'
                  : 'Start Building Your Form'}
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                {stageFilter === 'part2_office_exam'
                  ? 'Part 2 questions stay locked until the couple arrives at your municipal office, are shuffled per partner, and stay hidden from the couple after submission.'
                  : 'Add questions one by one from scratch, or insert starter Part 1 and Part 2 blocks and customize them.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => handleAddField('text')}
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {stageFilter === 'part2_office_exam'
                    ? 'Add First Part 2 Question'
                    : 'Add First Question'}
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleInsertStarterSet(stageFilter === 'part2_office_exam' ? 'part2' : 'part1')
                }
                className="px-4 py-2.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>
                  {stageFilter === 'part2_office_exam'
                    ? 'Load Part 2 Office Exam Starters'
                    : 'Load Part 1 Starter Blocks'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          /* 6-Column Grid supporting 1/1 (col-span-6), 1/2 (col-span-3), and 1/3 (col-span-2) */
          <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
            {displayedFields.map(({ field, originalIdx: idx }) => {
              const spanClass =
                field.layoutWidth === 'third'
                  ? 'md:col-span-2'
                  : field.layoutWidth === 'half'
                  ? 'md:col-span-3'
                  : 'md:col-span-6';
              const fieldStage = getFieldStage(field);
              const isSlashOpen = slashTargetId === field.id;
              const isRulesOpen = expandedRuleId === field.id;
              const hasOptions =
                field.type === 'radio' || field.type === 'checkbox' || field.type === 'select';

              return (
                <div
                  key={field.id}
                  className={`${spanClass} border rounded-xl p-4 transition ${
                    fieldStage === 'part2_office_exam'
                      ? 'border-sky-300 bg-sky-50/25'
                      : field.mustMatchPartner && field.audience === 'both'
                      ? 'border-amber-300 bg-amber-50/20'
                      : 'border-slate-200 bg-slate-50/40'
                  }`}
                >
                  {/* Top Control Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200/80">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular text-xs font-bold text-slate-500">
                        Q{idx + 1}
                      </span>
                      <select
                        value={fieldStage}
                        onChange={(e) =>
                          updateField(field.id, { stage: e.target.value as FormStage })
                        }
                        className={`text-xs font-semibold rounded-md px-2 py-1 border focus:outline-none ${
                          fieldStage === 'part2_office_exam'
                            ? 'bg-sky-900 text-white border-sky-900'
                            : 'bg-white text-slate-800 border-slate-200'
                        }`}
                      >
                        <option value="part1_pre_intake">Part 1 · Phone Intake</option>
                        <option value="part2_office_exam">Part 2 · Office Exam (Blind)</option>
                      </select>
                      <select
                        value={field.type}
                        onChange={(e) => handleTypeChange(field.id, e.target.value as QuestionType)}
                        className="text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:ring-1 focus:ring-slate-900"
                      >
                        {QUESTION_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Width & Reorder Actions */}
                    <div className="flex items-center gap-1">
                      <div className="flex items-center border border-slate-200 bg-white rounded-md p-0.5 mr-1">
                        <button
                          type="button"
                          onClick={() => updateField(field.id, { layoutWidth: 'full' })}
                          title="Full Row (1/1)"
                          className={`p-1 rounded text-[10px] cursor-pointer ${
                            field.layoutWidth === 'full'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          <Square className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateField(field.id, { layoutWidth: 'half' })}
                          title="Half Row (1/2)"
                          className={`p-1 rounded text-[10px] cursor-pointer ${
                            field.layoutWidth === 'half'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          <Columns2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateField(field.id, { layoutWidth: 'third' })}
                          title="Third Row (1/3 - 3 blocks per row)"
                          className={`p-1 rounded text-[10px] cursor-pointer ${
                            field.layoutWidth === 'third'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          <Columns3 className="w-3 h-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => moveField(idx, -1)}
                        disabled={idx === 0}
                        title="Move Up"
                        className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                      >
                        <MoveUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveField(idx, 1)}
                        disabled={idx === draft.fields.length - 1}
                        title="Move Down"
                        className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                      >
                        <MoveDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateField(idx)}
                        title="Duplicate Question"
                        className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeField(field.id)}
                        title="Delete Question"
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Question Prompt Input (Supports `/` slash command) */}
                  <div className="relative space-y-2">
                    <input
                      type="text"
                      value={field.label}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateField(field.id, { label: val });
                        if (val === '/') {
                          setSlashTargetId(field.id);
                        } else if (isSlashOpen && !val.startsWith('/')) {
                          setSlashTargetId(null);
                        }
                      }}
                      placeholder="Type your question prompt (or type / to switch block type)..."
                      className="w-full text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />

                    {isSlashOpen && (
                      <div className="absolute left-0 top-11 z-20 w-64 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-0.5">
                        <div className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Choose Question Block
                        </div>
                        {QUESTION_TYPE_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              updateField(field.id, { label: '' });
                              handleTypeChange(field.id, opt.value);
                            }}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-slate-100 flex items-center justify-between cursor-pointer"
                          >
                            <span className="font-medium text-slate-800">{opt.label}</span>
                            <span className="font-mono-tabular text-[10px] text-slate-400">
                              {opt.slash}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    <input
                      type="text"
                      value={field.helperText || ''}
                      onChange={(e) => updateField(field.id, { helperText: e.target.value })}
                      placeholder="Optional helper note shown under question..."
                      className="w-full text-xs text-slate-500 bg-transparent border-b border-transparent focus:border-slate-300 px-1 py-0.5 focus:outline-none"
                    />
                  </div>

                  {/* Choice Options Editor (Enter adds, Backspace on empty removes) */}
                  {hasOptions && (() => {
                    const allOpts = field.options || [];
                    const isExpanded = Boolean(expandedOptionsIds[field.id]) || allOpts.length <= 10;
                    const visibleOpts = isExpanded ? allOpts : allOpts.slice(0, 6);

                    return (
                      <div className="mt-3 space-y-1.5 pl-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-500">
                            Answer choices ({allOpts.length} · press Enter to add)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateField(field.id, {
                                type: 'select',
                                options: [...WORLD_COUNTRIES_PH_FIRST],
                              })
                            }
                            className="text-[11px] font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
                          >
                            Load World Countries (Philippines 1st)
                          </button>
                        </div>

                        {visibleOpts.map((opt, optIdx) => (
                          <div key={optIdx} className="flex items-center gap-2">
                            <span className="text-xs text-slate-400 font-mono-tabular w-6">
                              {optIdx + 1}.
                            </span>
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) => {
                                const nextOpts = [...allOpts];
                                nextOpts[optIdx] = e.target.value;
                                updateField(field.id, { options: nextOpts });
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const nextOpts = [...allOpts];
                                  nextOpts.splice(optIdx + 1, 0, '');
                                  updateField(field.id, { options: nextOpts });
                                } else if (
                                  e.key === 'Backspace' &&
                                  opt === '' &&
                                  allOpts.length > 1
                                ) {
                                  e.preventDefault();
                                  const nextOpts = allOpts.filter((_, i) => i !== optIdx);
                                  updateField(field.id, { options: nextOpts });
                                }
                              }}
                              placeholder={`Choice ${optIdx + 1}`}
                              className="flex-1 text-xs bg-white border border-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-slate-900"
                            />
                            {allOpts.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextOpts = allOpts.filter((_, i) => i !== optIdx);
                                  updateField(field.id, { options: nextOpts });
                                }}
                                className="text-slate-400 hover:text-rose-600 text-xs px-1 cursor-pointer"
                                aria-label="Remove choice"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        ))}

                        <div className="flex flex-wrap items-center gap-4 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedOptionsIds((p) => ({ ...p, [field.id]: true }));
                              updateField(field.id, {
                                options: [...allOpts, `Option ${allOpts.length + 1}`],
                              });
                            }}
                            className="text-xs text-sky-700 hover:text-sky-900 font-medium cursor-pointer"
                          >
                            + Add choice
                          </button>

                          {allOpts.length > 10 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedOptionsIds((p) => ({ ...p, [field.id]: !p[field.id] }))
                              }
                              className="text-xs text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                            >
                              {isExpanded
                                ? 'Collapse choices list'
                                : `Show all ${allOpts.length} choices (+${allOpts.length - 6} more)`}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Dual-Party Matching, Audience & Logic Strip */}
                  <div className="mt-4 pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      {/* Who answers */}
                      <label className="flex items-center gap-1.5 text-slate-600">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        <select
                          value={field.audience}
                          onChange={(e) =>
                            updateField(field.id, { audience: e.target.value as QuestionAudience })
                          }
                          className="text-xs bg-white border border-slate-200 rounded px-2 py-1 text-slate-700"
                        >
                          <option value="both">Both Groom & Bride</option>
                          <option value="groom_only">Groom Only</option>
                          <option value="bride_only">Bride Only</option>
                        </select>
                      </label>

                      {/* Partner Match Toggle (Part 1) or Blind Counselor Note (Part 2) */}
                      {fieldStage === 'part2_office_exam' ? (
                        <span className="text-[11px] font-medium text-sky-800">
                          Blind to couple · Counselor compares privately
                        </span>
                      ) : (
                        field.audience === 'both' && (
                          <label className="flex items-center gap-1.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={field.mustMatchPartner}
                              onChange={(e) =>
                                updateField(field.id, { mustMatchPartner: e.target.checked })
                              }
                              className="accent-amber-600 w-3.5 h-3.5 rounded"
                            />
                            <span
                              className={`text-xs font-semibold ${
                                field.mustMatchPartner ? 'text-amber-800' : 'text-slate-600'
                              }`}
                            >
                              Must match partner
                            </span>
                          </label>
                        )
                      )}

                      {/* Required Toggle */}
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={field.required}
                          onChange={(e) => updateField(field.id, { required: e.target.checked })}
                          className="accent-slate-900 w-3.5 h-3.5 rounded"
                        />
                        <span className="text-xs text-slate-600">Required</span>
                      </label>

                      {(field.type === 'text' ||
                        field.type === 'textarea' ||
                        field.type === 'number' ||
                        field.type === 'date') && (
                        <label className="flex items-center gap-1.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(field.allowNotApplicable)}
                            onChange={(e) =>
                              updateField(field.id, {
                                allowNotApplicable: e.target.checked,
                                notApplicableLabel:
                                  field.notApplicableLabel || 'No middle name / Not applicable',
                              })
                            }
                            className="accent-sky-700 w-3.5 h-3.5 rounded"
                          />
                          <span className="text-xs text-slate-600">Add &quot;None / N/A&quot; box</span>
                        </label>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={field.category}
                        onChange={(e) =>
                          updateField(field.id, { category: e.target.value as QuestionCategory })
                        }
                        className="text-[11px] bg-white border border-slate-200 rounded px-2 py-1 text-slate-600"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => setExpandedRuleId(isRulesOpen ? null : field.id)}
                        className={`px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                          field.conditionalDisplay || (field.conditionalAlerts?.length || 0) > 0
                            ? 'border-sky-300 bg-sky-50 text-sky-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <GitBranch className="w-3 h-3" />
                        <span>Logic & Alerts</span>
                      </button>
                    </div>
                  </div>

                  {field.allowNotApplicable &&
                    (field.type === 'text' ||
                      field.type === 'textarea' ||
                      field.type === 'number' ||
                      field.type === 'date') && (
                      <div className="mt-2.5 flex flex-col sm:flex-row sm:items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs">
                        <span className="font-semibold text-slate-700 whitespace-nowrap">
                          &quot;None / N/A&quot; checkbox label:
                        </span>
                        <input
                          type="text"
                          value={field.notApplicableLabel || ''}
                          onChange={(e) =>
                            updateField(field.id, { notApplicableLabel: e.target.value })
                          }
                          placeholder="e.g., I have no middle name"
                          className="flex-1 text-xs border border-slate-200 rounded px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-slate-900"
                        />
                        <span className="text-[11px] text-slate-400">
                          Checking it satisfies &quot;Required&quot;
                        </span>
                      </div>
                    )}

                  {/* Expanded Conditional Display & Alert Rules */}
                  {isRulesOpen && (
                    <div className="mt-3 p-3 bg-white border border-slate-200 rounded-lg space-y-3 text-xs">
                      {/* Conditional Display */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">
                            Conditional Visibility
                          </span>
                          {field.conditionalDisplay && (
                            <button
                              type="button"
                              onClick={() => updateField(field.id, { conditionalDisplay: undefined })}
                              className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                            >
                              Clear rule
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select
                            value={field.conditionalDisplay?.dependsOnQuestionId || ''}
                            onChange={(e) => {
                              const depId = e.target.value;
                              if (!depId) {
                                updateField(field.id, { conditionalDisplay: undefined });
                              } else {
                                updateField(field.id, {
                                  conditionalDisplay: {
                                    dependsOnQuestionId: depId,
                                    operator: field.conditionalDisplay?.operator || 'equals',
                                    value: field.conditionalDisplay?.value || '',
                                  },
                                });
                              }
                            }}
                            className="border border-slate-200 rounded px-2 py-1.5 text-xs"
                          >
                            <option value="">Always show (no dependency)</option>
                            {draft.fields
                              .filter((other) => other.id !== field.id)
                              .map((other, oIdx) => (
                                <option key={other.id} value={other.id}>
                                  If Q{oIdx + 1}: {other.label || 'Untitled'}
                                </option>
                              ))}
                          </select>

                          {field.conditionalDisplay && (
                            <>
                              <select
                                value={field.conditionalDisplay.operator}
                                onChange={(e) =>
                                  updateField(field.id, {
                                    conditionalDisplay: {
                                      ...field.conditionalDisplay!,
                                      operator: e.target.value as ConditionalDisplayRule['operator'],
                                    },
                                  })
                                }
                                className="border border-slate-200 rounded px-2 py-1.5 text-xs"
                              >
                                <option value="equals">equals</option>
                                <option value="not_equals">does not equal</option>
                                <option value="contains">contains</option>
                                <option value="greater_than">is greater than</option>
                                <option value="less_than">is less than</option>
                              </select>
                              <input
                                type="text"
                                value={field.conditionalDisplay.value}
                                onChange={(e) =>
                                  updateField(field.id, {
                                    conditionalDisplay: {
                                      ...field.conditionalDisplay!,
                                      value: e.target.value,
                                    },
                                  })
                                }
                                placeholder="Expected value"
                                className="border border-slate-200 rounded px-2 py-1.5 text-xs"
                              />
                            </>
                          )}
                        </div>
                      </div>

                      {/* Conditional Alert Rules */}
                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">
                            Counselor Flag / Conditional Alert
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextRule: ConditionalAlertRule = {
                                id: `alert_${Date.now()}`,
                                operator: 'equals',
                                triggerValue: '',
                                severity: 'warning',
                                message: 'Needs counselor follow-up.',
                              };
                              updateField(field.id, {
                                conditionalAlerts: [...(field.conditionalAlerts || []), nextRule],
                              });
                            }}
                            className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                          >
                            + Add Alert Rule
                          </button>
                        </div>

                        {(field.conditionalAlerts || []).map((rule) => (
                          <div
                            key={rule.id}
                            className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center bg-slate-50 p-2 rounded border border-slate-200"
                          >
                            <select
                              value={rule.operator}
                              onChange={(e) =>
                                updateField(field.id, {
                                  conditionalAlerts: (field.conditionalAlerts || []).map((r) =>
                                    r.id === rule.id
                                      ? { ...r, operator: e.target.value as ConditionalAlertRule['operator'] }
                                      : r
                                  ),
                                })
                              }
                              className="sm:col-span-3 border border-slate-200 bg-white rounded px-2 py-1 text-xs"
                            >
                              <option value="equals">equals</option>
                              <option value="not_equals">not equals</option>
                              <option value="contains">contains</option>
                              <option value="less_than">&lt; (less than)</option>
                              <option value="greater_than">&gt; (greater than)</option>
                            </select>
                            <input
                              type="text"
                              value={rule.triggerValue}
                              onChange={(e) =>
                                updateField(field.id, {
                                  conditionalAlerts: (field.conditionalAlerts || []).map((r) =>
                                    r.id === rule.id ? { ...r, triggerValue: e.target.value } : r
                                  ),
                                })
                              }
                              placeholder="Value (e.g. 18 or No)"
                              className="sm:col-span-3 border border-slate-200 bg-white rounded px-2 py-1 text-xs"
                            />
                            <input
                              type="text"
                              value={rule.message}
                              onChange={(e) =>
                                updateField(field.id, {
                                  conditionalAlerts: (field.conditionalAlerts || []).map((r) =>
                                    r.id === rule.id ? { ...r, message: e.target.value } : r
                                  ),
                                })
                              }
                              placeholder="Alert note for counselor"
                              className="sm:col-span-5 border border-slate-200 bg-white rounded px-2 py-1 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateField(field.id, {
                                  conditionalAlerts: (field.conditionalAlerts || []).filter(
                                    (r) => r.id !== rule.id
                                  ),
                                })
                              }
                              className="sm:col-span-1 text-rose-600 text-xs font-bold cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Quick Block Add Footer */}
        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 mr-1">Add question block:</span>
          {QUESTION_TYPE_OPTIONS.slice(0, 8).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleAddField(opt.value)}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition cursor-pointer whitespace-nowrap"
            >
              + {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
