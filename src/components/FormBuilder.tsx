import React, { useState, useEffect } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import {
  AddressFieldConfig,
  ConditionalAlertRule,
  ConditionalDisplayRule,
  FormQuestionField,
  FormStage,
  FormTemplate,
  GuidedChoiceOption,
  MatrixFieldConfig,
  QuestionAudience,
  QuestionCategory,
  QuestionType,
} from '../types';
import {
  DUAL_PARTY_STARTER_BLOCKS,
  PART2_OFFICE_STARTER_BLOCKS,
  WORLD_COUNTRIES_PH_FIRST,
} from '../data/iloiloPresets';
import { OCCUPATION_SECTORS } from '../data/occupationData';
import { DEFAULT_RELIGION_OPTIONS } from '../data/religionData';
import { ILOILO_CITY_DISTRICTS } from '../data/phAddressData';
import {
  createDefaultMatrixConfig,
  getFieldStage,
  getMatrixConfig,
  getOptionAudience,
  getSingleMatrixQuestionInfo,
  getVisibleOptionsForParty,
  hasExclusiveChoiceOptions,
} from '../utils/pmocUtils';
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
  Eye,
  Layers,
  BarChart3,
  Shield,
} from 'lucide-react';
import {
  isQuestionIncludedInDashboard,
  isSensitivePiiQuestion,
} from '../utils/dashboardPrivacyUtils';
import { FormReviewPreviewModal } from './FormReviewPreviewModal';
import { ReportGroupingEditor } from './ReportGroupingEditor';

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
  { value: 'address_ph_foreign', label: 'Address (PH / Foreign)', slash: '/address' },
  { value: 'occupation_sector', label: 'Occupation (2-Step)', slash: '/occupation' },
  { value: 'religion_group', label: 'Religion (Compilation)', slash: '/religion' },
  { value: 'date', label: 'Calendar Date', slash: '/date' },
  { value: 'phone_ph', label: 'PH Contact Number', slash: '/phone' },
  { value: 'number', label: 'Number', slash: '/number' },
  { value: 'scale_1_5', label: '1 to 5 Rating Scale', slash: '/scale' },
  { value: 'likert_matrix', label: 'Statement Rating Grid', slash: '/grid' },
];

const CATEGORIES: QuestionCategory[] = [
  'Basic Information',
  'Marriage & Relationship',
  'Family Planning',
  'Financial Readiness',
  'Health & Legal',
  'General',
];

function cloneGuidedDefaults(source: GuidedChoiceOption[]): GuidedChoiceOption[] {
  return source.map((item) => ({
    ...item,
    subOptions: item.subOptions ? [...item.subOptions] : undefined,
  }));
}

function createDefaultAddressConfig(): AddressFieldConfig {
  return {
    allowApplyingMunicipality: true,
    allowOtherIloiloMunicipalities: true,
    allowIloiloCity: true,
    iloiloCityDistricts: [...ILOILO_CITY_DISTRICTS],
    allowOtherPhProvinces: true,
    allowForeign: true,
    foreignPrompt: 'Step 2 · Foreign / Overseas Address',
    foreignPlaceholder: 'e.g., Toronto, Ontario, Canada or Tokyo, Japan',
  };
}

function createBlankField(
  type: QuestionType = 'text',
  stage: FormStage = 'part1_pre_intake'
): FormQuestionField {
  const needsOptions = type === 'radio' || type === 'checkbox' || type === 'select';
  const isAddress = type === 'address_ph_foreign';
  const isOccupation = type === 'occupation_sector';
  const isReligion = type === 'religion_group';
  const isPhonePh = type === 'phone_ph';
  const isMatrix = type === 'likert_matrix';
  return {
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: isAddress
      ? 'Current Residential Address'
      : isOccupation
      ? 'Occupation / Employment Sector'
      : isReligion
      ? 'Religion'
      : isPhonePh
      ? 'Contact Number'
      : isMatrix
      ? 'I feel loved when:'
      : '',
    type,
    category: isMatrix ? 'Marriage & Relationship' : 'Basic Information',
    stage: isAddress || isOccupation || isReligion || isPhonePh ? 'part1_pre_intake' : stage,
    required: true,
    audience: 'both',
    mustMatchPartner: false,
    options: needsOptions ? ['Option 1', 'Option 2'] : undefined,
    guidedOptions: isOccupation
      ? cloneGuidedDefaults(OCCUPATION_SECTORS)
      : isReligion
      ? cloneGuidedDefaults(DEFAULT_RELIGION_OPTIONS)
      : undefined,
    addressConfig: isAddress ? createDefaultAddressConfig() : undefined,
    matrixConfig: isMatrix ? createDefaultMatrixConfig() : undefined,
    placeholder: isPhonePh ? '0917-123-4567' : '',
    helperText: isAddress
      ? 'Select Philippines (Applying Municipality → Barangay, Other Iloilo LGU → Barangay, Iloilo City → District, or Other PH Province/Major City) or Foreign / Living Abroad.'
      : isOccupation
      ? 'Choose your employment category first, then specify your exact job title or work.'
      : isReligion
      ? 'Select your religion. Other Christian denominations not listed separately belong under Protestant; choose Other only for non-Christian faiths (Buddhism, Hinduism, Pagan, etc.).'
      : isPhonePh
      ? 'Enter your 11-digit Philippine mobile number (example: 0917-123-4567).'
      : isMatrix
      ? 'Rate each statement below and optionally add your reason.'
      : '',
    layoutWidth: 'full',
  };
}

export const FormBuilder: React.FC<FormBuilderProps> = ({ onGoToCouples }) => {
  const { activeForm, activeMunicipality, municipalities, isSuperAdmin, saveFormTemplate } =
    useIUPOD();

  const [draft, setDraft] = useState<FormTemplate>(activeForm);
  const [stageFilter, setStageFilter] = useState<'all' | FormStage>('all');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);
  const [expandedReportGroupId, setExpandedReportGroupId] = useState<string | null>(null);
  const [expandedConfigId, setExpandedConfigId] = useState<string | null>(null);
  const [slashTargetId, setSlashTargetId] = useState<string | null>(null);
  const [expandedOptionsIds, setExpandedOptionsIds] = useState<Record<string, boolean>>({});
  const [reviewModalOpen, setReviewModalOpen] = useState(false);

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
          required: Boolean(f.required),
          includeInDashboard: isSensitivePiiQuestion(f)
            ? false
            : isQuestionIncludedInDashboard(f),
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
      guidedOptions:
        newType === 'occupation_sector'
          ? field.type === 'occupation_sector' && field.guidedOptions?.length
            ? field.guidedOptions
            : cloneGuidedDefaults(OCCUPATION_SECTORS)
          : newType === 'religion_group'
          ? field.type === 'religion_group' && field.guidedOptions?.length
            ? field.guidedOptions
            : cloneGuidedDefaults(DEFAULT_RELIGION_OPTIONS)
          : undefined,
      addressConfig:
        newType === 'address_ph_foreign'
          ? field.addressConfig || createDefaultAddressConfig()
          : undefined,
      matrixConfig:
        newType === 'likert_matrix'
          ? field.matrixConfig || createDefaultMatrixConfig()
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
      matrixConfig: source.matrixConfig
        ? {
            ...source.matrixConfig,
            statements: [...source.matrixConfig.statements],
            scaleOptions: [...source.matrixConfig.scaleOptions],
          }
        : undefined,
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
            onClick={() => setReviewModalOpen(true)}
            className="px-3.5 py-2 text-xs font-semibold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5 text-teal-700" />
            <span>Review Form</span>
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
        <div className="flex flex-wrap items-center gap-2">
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
          {(() => {
            const p1Eligible = draft.fields.filter(
              (f) => getFieldStage(f) === 'part1_pre_intake' && !isSensitivePiiQuestion(f)
            );
            const p2Eligible = draft.fields.filter(
              (f) => getFieldStage(f) === 'part2_office_exam' && !isSensitivePiiQuestion(f)
            );
            const p1Dash = p1Eligible.filter((f) => isQuestionIncludedInDashboard(f)).length;
            const p2Dash = p2Eligible.filter((f) => isQuestionIncludedInDashboard(f)).length;

            const setStageDashboardAll = (stage: FormStage, value: boolean) => {
              updateDraft((prev) => ({
                ...prev,
                fields: prev.fields.map((f) => {
                  if (getFieldStage(f) !== stage || isSensitivePiiQuestion(f)) return f;
                  return { ...f, includeInDashboard: value };
                }),
              }));
            };

            return (
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  title="Non-PII Part 1 & Part 2 questions checked for Staff & Public Dashboards"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-[11px] font-semibold text-teal-900"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span>
                    Public &amp; Staff Dashboard: Part 1 ({p1Dash}/{p1Eligible.length}) · Part 2 ({p2Dash}/{p2Eligible.length})
                  </span>
                </span>
                {stageFilter !== 'part2_office_exam' && p1Eligible.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setStageDashboardAll('part1_pre_intake', p1Dash < p1Eligible.length)
                    }
                    className="px-2 py-1 rounded-md border border-teal-200 bg-white hover:bg-teal-50 text-[11px] font-semibold text-teal-800 cursor-pointer"
                  >
                    {p1Dash < p1Eligible.length ? 'Check All Part 1' : 'Uncheck Part 1'}
                  </button>
                )}
                {stageFilter !== 'part1_pre_intake' && p2Eligible.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setStageDashboardAll('part2_office_exam', p2Dash < p2Eligible.length)
                    }
                    className="px-2 py-1 rounded-md border border-sky-200 bg-white hover:bg-sky-50 text-[11px] font-semibold text-sky-800 cursor-pointer"
                  >
                    {p2Dash < p2Eligible.length ? 'Check All Part 2' : 'Uncheck Part 2'}
                  </button>
                )}
              </div>
            );
          })()}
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

                    {(field.type === 'text' ||
                      field.type === 'textarea' ||
                      field.type === 'number' ||
                      field.type === 'phone_ph') && (
                      <input
                        type="text"
                        value={field.placeholder || ''}
                        onChange={(e) => updateField(field.id, { placeholder: e.target.value })}
                        placeholder={
                          field.type === 'phone_ph'
                            ? '0917-123-4567'
                            : 'Optional input placeholder example (e.g. Type answer here...)'
                        }
                        className="w-full text-[11px] text-slate-500 bg-transparent border-b border-transparent focus:border-slate-300 px-1 py-0.5 focus:outline-none"
                      />
                    )}
                  </div>

                  {/* Philippine Mobile Format Validation Info */}
                  {field.type === 'phone_ph' && (
                    <div className="mt-3 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-900 space-y-1">
                      <p className="font-bold">
                        Strict Philippine Mobile Number Validation (09XX-XXX-XXXX)
                      </p>
                      <p className="text-emerald-800">
                        Accepts exactly 11 digits with a valid NTC Philippine mobile prefix (Globe/TM, Smart/TNT/Sun, DITO). Rejects wrong prefixes, fewer than 11 digits, or more than 11 digits.
                      </p>
                    </div>
                  )}

                  {/* Statement Rating Grid (Likert Matrix + Optional Per-Statement Reason) */}
                  {field.type === 'likert_matrix' && (() => {
                    const mCfg: MatrixFieldConfig = getMatrixConfig(field);
                    const setMatrixCfg = (patch: Partial<MatrixFieldConfig>) =>
                      updateField(field.id, {
                        matrixConfig: {
                          ...mCfg,
                          ...patch,
                        },
                      });

                    return (
                      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                        {/* Rating Scale Choices */}
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-700">
                              Rating choices for every statement (comma-separated)
                            </span>
                            <div className="flex items-center gap-2 text-[11px]">
                              <button
                                type="button"
                                onClick={() =>
                                  setMatrixCfg({
                                    scaleOptions: ['Agree', 'Neutral', 'Disagree'],
                                  })
                                }
                                className="font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
                              >
                                3-Point (Agree / Neutral / Disagree)
                              </button>
                              <span className="text-slate-300">·</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setMatrixCfg({
                                    scaleOptions: [
                                      'Strongly Agree',
                                      'Agree',
                                      'Neutral',
                                      'Disagree',
                                      'Strongly Disagree',
                                    ],
                                  })
                                }
                                className="font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
                              >
                                5-Point Scale
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            value={mCfg.scaleOptions.join(', ')}
                            onChange={(e) => {
                              const parsed = e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean);
                              setMatrixCfg({
                                scaleOptions:
                                  parsed.length > 0 ? parsed : ['Agree', 'Neutral', 'Disagree'],
                              });
                            }}
                            placeholder="Agree, Neutral, Disagree"
                            className="w-full text-xs bg-white border border-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                        </div>

                        {/* Statements List */}
                        <div className="space-y-1.5 pt-2 border-t border-slate-200">
                          {(() => {
                            const singleInfo = getSingleMatrixQuestionInfo(field);
                            return (
                              <>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-slate-700">
                                    Statements under this prompt ({mCfg.statements.length} · press Enter to add)
                                  </span>
                                  {singleInfo.isSingleStatement && (
                                    <span className="text-[11px] font-semibold text-teal-700">
                                      1 statement · forms 1 unified question
                                    </span>
                                  )}
                                </div>
                                {mCfg.statements.map((stmt, sIdx) => (
                                  <div key={sIdx} className="flex items-center gap-2">
                                    <span className="text-xs text-slate-400 font-mono-tabular w-6 shrink-0">
                                      {sIdx + 1}.
                                    </span>
                                    <input
                                      type="text"
                                      value={stmt}
                                      onChange={(e) => {
                                        const nextStmts = [...mCfg.statements];
                                        nextStmts[sIdx] = e.target.value;
                                        setMatrixCfg({ statements: nextStmts });
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          const nextStmts = [...mCfg.statements];
                                          nextStmts.splice(sIdx + 1, 0, '');
                                          setMatrixCfg({ statements: nextStmts });
                                        } else if (
                                          e.key === 'Backspace' &&
                                          stmt === '' &&
                                          mCfg.statements.length > 1
                                        ) {
                                          e.preventDefault();
                                          setMatrixCfg({
                                            statements: mCfg.statements.filter((_, i) => i !== sIdx),
                                          });
                                        }
                                      }}
                                      placeholder={`Statement ${sIdx + 1} (e.g. We do things together)`}
                                      className="flex-1 text-xs bg-white border border-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-slate-900"
                                    />
                                    {mCfg.statements.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setMatrixCfg({
                                            statements: mCfg.statements.filter((_, i) => i !== sIdx),
                                          })
                                        }
                                        className="text-slate-400 hover:text-rose-600 text-xs px-1 cursor-pointer shrink-0"
                                        aria-label="Remove statement"
                                      >
                                        ×
                                      </button>
                                    )}
                                  </div>
                                ))}
                                {singleInfo.isSingleStatement && singleInfo.combinedLabel && (
                                  <p className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-md px-2.5 py-1.5 leading-snug">
                                    <span className="font-semibold text-slate-500 mr-1">
                                      Shown as 1 question:
                                    </span>
                                    <span className="font-semibold text-slate-900">
                                      {singleInfo.combinedLabel}
                                    </span>
                                  </p>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMatrixCfg({
                                      statements: [...mCfg.statements, ''],
                                    })
                                  }
                                  className="text-xs text-sky-700 hover:text-sky-900 font-medium cursor-pointer pt-0.5"
                                >
                                  + Add statement
                                </button>
                              </>
                            );
                          })()}
                        </div>

                        {/* Reason Field Controls */}
                        <div className="pt-2 border-t border-slate-200 space-y-2">
                          <div className="flex flex-wrap items-center gap-4">
                            <label className="flex items-center gap-1.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={mCfg.allowReason}
                                onChange={(e) =>
                                  setMatrixCfg({
                                    allowReason: e.target.checked,
                                    requireReason: e.target.checked ? mCfg.requireReason : false,
                                  })
                                }
                                className="accent-slate-900 w-3.5 h-3.5 rounded"
                              />
                              <span className="text-xs font-semibold text-slate-700">
                                Allow stating reason after each answer
                              </span>
                            </label>

                            {mCfg.allowReason && (
                              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={Boolean(mCfg.requireReason)}
                                  onChange={(e) =>
                                    setMatrixCfg({
                                      requireReason: e.target.checked,
                                      reasonPlaceholder:
                                        e.target.checked
                                          ? 'Please state your reason...'
                                          : 'State your reason (optional)...',
                                    })
                                  }
                                  className="accent-amber-600 w-3.5 h-3.5 rounded"
                                />
                                <span className="text-xs font-medium text-slate-600">
                                  Require reason (mandatory)
                                </span>
                              </label>
                            )}
                          </div>

                          {mCfg.allowReason && (
                            <input
                              type="text"
                              value={mCfg.reasonPlaceholder || ''}
                              onChange={(e) =>
                                setMatrixCfg({ reasonPlaceholder: e.target.value })
                              }
                              placeholder="Reason box placeholder (e.g. State your reason (optional)...)"
                              className="w-full text-[11px] bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-1 focus:ring-slate-900"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Editable Step-by-Step Address Configuration */}
                  {field.type === 'address_ph_foreign' && (() => {
                    const addrCfg: AddressFieldConfig = {
                      ...createDefaultAddressConfig(),
                      ...(field.addressConfig || {}),
                    };
                    const isCfgOpen = expandedConfigId === field.id;
                    const districtsList =
                      addrCfg.iloiloCityDistricts && addrCfg.iloiloCityDistricts.length > 0
                        ? addrCfg.iloiloCityDistricts
                        : [...ILOILO_CITY_DISTRICTS];

                    return (
                      <div className="mt-3 p-3 rounded-xl bg-sky-50/70 border border-sky-200 text-[11px] text-sky-950 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-bold">
                            Step-by-Step Address Selector (Built-in PSGC Data · Editable)
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedConfigId(isCfgOpen ? null : field.id)
                              }
                              className="px-2.5 py-1 rounded-md bg-white border border-sky-300 text-sky-900 font-semibold hover:bg-sky-100 cursor-pointer"
                            >
                              {isCfgOpen ? 'Hide Settings' : 'Edit Address Options'}
                            </button>
                            {isCfgOpen && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateField(field.id, {
                                    addressConfig: createDefaultAddressConfig(),
                                  })
                                }
                                className="text-sky-700 hover:underline font-semibold cursor-pointer"
                              >
                                Reset Defaults
                              </button>
                            )}
                          </div>
                        </div>

                        {!isCfgOpen ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sky-900">
                            <div>
                              <strong>Applying LGU:</strong>{' '}
                              {addrCfg.allowApplyingMunicipality !== false ? 'Pinned 1st → Barangays' : 'Hidden'}
                            </div>
                            <div>
                              <strong>Other Iloilo LGUs:</strong>{' '}
                              {addrCfg.allowOtherIloiloMunicipalities !== false ? '43 LGUs → Barangays' : 'Hidden'}
                            </div>
                            <div>
                              <strong>Iloilo City:</strong>{' '}
                              {addrCfg.allowIloiloCity !== false
                                ? `${districtsList.length} Districts`
                                : 'Hidden'}
                            </div>
                            <div>
                              <strong>Other PH / Foreign:</strong>{' '}
                              {addrCfg.allowOtherPhProvinces !== false ? 'PH Provinces' : 'No Other PH'} ·{' '}
                              {addrCfg.allowForeign !== false ? 'Foreign Box On' : 'Foreign Hidden'}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2.5 pt-2 border-t border-sky-200 bg-white/80 rounded-lg p-3">
                            <p className="font-semibold text-slate-800">
                              Enable or disable address branches:
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={addrCfg.allowApplyingMunicipality !== false}
                                  onChange={(e) =>
                                    updateField(field.id, {
                                      addressConfig: {
                                        ...addrCfg,
                                        allowApplyingMunicipality: e.target.checked,
                                      },
                                    })
                                  }
                                  className="accent-sky-700"
                                />
                                <span>Pin Applying Municipality 1st (with Barangays)</span>
                              </label>
                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={addrCfg.allowOtherIloiloMunicipalities !== false}
                                  onChange={(e) =>
                                    updateField(field.id, {
                                      addressConfig: {
                                        ...addrCfg,
                                        allowOtherIloiloMunicipalities: e.target.checked,
                                      },
                                    })
                                  }
                                  className="accent-sky-700"
                                />
                                <span>Allow Other Iloilo Municipalities + Barangays</span>
                              </label>
                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={addrCfg.allowIloiloCity !== false}
                                  onChange={(e) =>
                                    updateField(field.id, {
                                      addressConfig: {
                                        ...addrCfg,
                                        allowIloiloCity: e.target.checked,
                                      },
                                    })
                                  }
                                  className="accent-sky-700"
                                />
                                <span>Allow Iloilo City (District Picker)</span>
                              </label>
                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={addrCfg.allowOtherPhProvinces !== false}
                                  onChange={(e) =>
                                    updateField(field.id, {
                                      addressConfig: {
                                        ...addrCfg,
                                        allowOtherPhProvinces: e.target.checked,
                                      },
                                    })
                                  }
                                  className="accent-sky-700"
                                />
                                <span>Allow Other PH Provinces &amp; Major Cities</span>
                              </label>
                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={addrCfg.allowForeign !== false}
                                  onChange={(e) =>
                                    updateField(field.id, {
                                      addressConfig: {
                                        ...addrCfg,
                                        allowForeign: e.target.checked,
                                      },
                                    })
                                  }
                                  className="accent-sky-700"
                                />
                                <span>Allow Foreign / Living Abroad Short Answer</span>
                              </label>
                            </div>

                            {addrCfg.allowIloiloCity !== false && (
                              <div className="space-y-1">
                                <label className="block font-semibold text-slate-700">
                                  Iloilo City Districts (comma-separated):
                                </label>
                                <input
                                  type="text"
                                  value={districtsList.join(', ')}
                                  onChange={(e) =>
                                    updateField(field.id, {
                                      addressConfig: {
                                        ...addrCfg,
                                        iloiloCityDistricts: e.target.value
                                          .split(',')
                                          .map((s) => s.trim())
                                          .filter(Boolean),
                                      },
                                    })
                                  }
                                  className="w-full text-xs bg-white border border-slate-300 rounded px-2.5 py-1.5"
                                />
                              </div>
                            )}

                            {addrCfg.allowForeign !== false && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className="space-y-1">
                                  <label className="block font-semibold text-slate-700">
                                    Foreign Step Prompt:
                                  </label>
                                  <input
                                    type="text"
                                    value={addrCfg.foreignPrompt || ''}
                                    onChange={(e) =>
                                      updateField(field.id, {
                                        addressConfig: {
                                          ...addrCfg,
                                          foreignPrompt: e.target.value,
                                        },
                                      })
                                    }
                                    className="w-full text-xs bg-white border border-slate-300 rounded px-2.5 py-1.5"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="block font-semibold text-slate-700">
                                    Foreign Input Placeholder:
                                  </label>
                                  <input
                                    type="text"
                                    value={addrCfg.foreignPlaceholder || ''}
                                    onChange={(e) =>
                                      updateField(field.id, {
                                        addressConfig: {
                                          ...addrCfg,
                                          foreignPlaceholder: e.target.value,
                                        },
                                      })
                                    }
                                    className="w-full text-xs bg-white border border-slate-300 rounded px-2.5 py-1.5"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Editable Guided Compilation Panel (Occupation 2-Step & Religion Compilation) */}
                  {(field.type === 'occupation_sector' || field.type === 'religion_group') && (() => {
                    const isReligion = field.type === 'religion_group';
                    const defaultList = isReligion ? DEFAULT_RELIGION_OPTIONS : OCCUPATION_SECTORS;
                    const activeItems: GuidedChoiceOption[] =
                      field.guidedOptions && field.guidedOptions.length > 0
                        ? field.guidedOptions
                        : cloneGuidedDefaults(defaultList);
                    const isCfgOpen = expandedConfigId === field.id;

                    const setGuidedList = (nextList: GuidedChoiceOption[]) => {
                      updateField(field.id, { guidedOptions: nextList });
                    };

                    const twoStepLabels = activeItems
                      .filter((i) => i.requiresSpecific)
                      .map((i) => i.value);
                    const oneStepLabels = activeItems
                      .filter((i) => !i.requiresSpecific)
                      .map((i) => i.value);

                    return (
                      <div
                        className={`mt-3 p-3 rounded-xl border text-[11px] space-y-2.5 ${
                          isReligion
                            ? 'bg-indigo-50/70 border-indigo-200 text-indigo-950'
                            : 'bg-teal-50/70 border-teal-200 text-teal-950'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-bold">
                            {isReligion
                              ? `Religion Compilation (${activeItems.length} Groups · Editable)`
                              : `Guided 2-Step Occupation (${activeItems.length} Categories · Editable)`}
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedConfigId(isCfgOpen ? null : field.id)
                              }
                              className={`px-2.5 py-1 rounded-md bg-white border font-semibold cursor-pointer ${
                                isReligion
                                  ? 'border-indigo-300 text-indigo-900 hover:bg-indigo-100'
                                  : 'border-teal-300 text-teal-900 hover:bg-teal-100'
                              }`}
                            >
                              {isCfgOpen ? 'Done Editing' : 'Edit Choices & Follow-ups'}
                            </button>
                            {isCfgOpen && (
                              <button
                                type="button"
                                onClick={() => setGuidedList(cloneGuidedDefaults(defaultList))}
                                className="hover:underline font-semibold cursor-pointer"
                              >
                                Reset Defaults
                              </button>
                            )}
                          </div>
                        </div>

                        {!isCfgOpen ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            <div>
                              <strong>2-Step (asks specific detail):</strong>{' '}
                              {twoStepLabels.length > 0 ? twoStepLabels.join(', ') : 'None'}
                            </div>
                            <div>
                              <strong>1-Step (completes immediately):</strong>{' '}
                              {oneStepLabels.length > 0 ? oneStepLabels.join(', ') : 'None'}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2 pt-2 border-t border-slate-200/80">
                            {activeItems.map((item, itemIdx) => (
                              <div
                                key={`${field.id}_g_${itemIdx}`}
                                className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2 text-slate-800"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono-tabular text-[11px] font-bold text-slate-400 w-5">
                                    {itemIdx + 1}.
                                  </span>
                                  <input
                                    type="text"
                                    value={item.value}
                                    onChange={(e) => {
                                      const next = [...activeItems];
                                      next[itemIdx] = { ...item, value: e.target.value };
                                      setGuidedList(next);
                                    }}
                                    placeholder="Choice label"
                                    className="flex-1 min-w-[140px] text-xs font-semibold border border-slate-300 rounded px-2 py-1"
                                  />
                                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer px-1.5">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(item.requiresSpecific)}
                                      onChange={(e) => {
                                        const next = [...activeItems];
                                        next[itemIdx] = {
                                          ...item,
                                          requiresSpecific: e.target.checked,
                                          specificPrompt:
                                            item.specificPrompt ||
                                            `Specify details under ${item.value || 'this choice'}`,
                                        };
                                        setGuidedList(next);
                                      }}
                                      className="accent-slate-900"
                                    />
                                    <span>Ask Step 2 detail</span>
                                  </label>
                                  <div className="flex items-center gap-0.5 ml-auto">
                                    <button
                                      type="button"
                                      disabled={itemIdx === 0}
                                      onClick={() => {
                                        const next = [...activeItems];
                                        const [moved] = next.splice(itemIdx, 1);
                                        next.splice(itemIdx - 1, 0, moved);
                                        setGuidedList(next);
                                      }}
                                      className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                                      title="Move up"
                                    >
                                      <MoveUp className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={itemIdx === activeItems.length - 1}
                                      onClick={() => {
                                        const next = [...activeItems];
                                        const [moved] = next.splice(itemIdx, 1);
                                        next.splice(itemIdx + 1, 0, moved);
                                        setGuidedList(next);
                                      }}
                                      className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                                      title="Move down"
                                    >
                                      <MoveDown className="w-3 h-3" />
                                    </button>
                                    {activeItems.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setGuidedList(
                                            activeItems.filter((_, i) => i !== itemIdx)
                                          )
                                        }
                                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                        title="Remove choice"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <input
                                  type="text"
                                  value={item.hint || ''}
                                  onChange={(e) => {
                                    const next = [...activeItems];
                                    next[itemIdx] = { ...item, hint: e.target.value };
                                    setGuidedList(next);
                                  }}
                                  placeholder="Helper examples shown under this choice (e.g., Baptist, Adventist, Methodist...)"
                                  className="w-full text-[11px] border border-slate-200 rounded px-2 py-1 text-slate-600"
                                />

                                {item.requiresSpecific && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 border-t border-slate-100">
                                    <input
                                      type="text"
                                      value={item.specificPrompt || ''}
                                      onChange={(e) => {
                                        const next = [...activeItems];
                                        next[itemIdx] = {
                                          ...item,
                                          specificPrompt: e.target.value,
                                        };
                                        setGuidedList(next);
                                      }}
                                      placeholder="Step 2 prompt question"
                                      className="text-[11px] border border-slate-200 rounded px-2 py-1"
                                    />
                                    <input
                                      type="text"
                                      value={item.specificPlaceholder || ''}
                                      onChange={(e) => {
                                        const next = [...activeItems];
                                        next[itemIdx] = {
                                          ...item,
                                          specificPlaceholder: e.target.value,
                                        };
                                        setGuidedList(next);
                                      }}
                                      placeholder="Step 2 input placeholder"
                                      className="text-[11px] border border-slate-200 rounded px-2 py-1"
                                    />
                                    <input
                                      type="text"
                                      value={(item.subOptions || []).join(', ')}
                                      onChange={(e) => {
                                        const parsed = e.target.value
                                          .split(',')
                                          .map((s) => s.trim())
                                          .filter(Boolean);
                                        const next = [...activeItems];
                                        next[itemIdx] = {
                                          ...item,
                                          subOptions: parsed.length > 0 ? parsed : undefined,
                                        };
                                        setGuidedList(next);
                                      }}
                                      placeholder="Optional Step 2 quick-pick chips (comma-separated, e.g., Buddhism, Hinduism, Pagan)"
                                      className="sm:col-span-2 text-[11px] border border-slate-200 rounded px-2 py-1"
                                    />
                                  </div>
                                )}
                              </div>
                            ))}

                            <button
                              type="button"
                              onClick={() =>
                                setGuidedList([
                                  ...activeItems,
                                  {
                                    value: `New Category ${activeItems.length + 1}`,
                                    hint: '',
                                    requiresSpecific: false,
                                  },
                                ])
                              }
                              className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add Category</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Choice Options Editor (Enter adds, Backspace on empty removes) */}
                  {hasOptions && (() => {
                    const allOpts = field.options || [];
                    const isExpanded = Boolean(expandedOptionsIds[field.id]) || allOpts.length <= 10;
                    const visibleOpts = isExpanded ? allOpts : allOpts.slice(0, 6);
                    const canSetChoiceAudience = field.audience === 'both';
                    const fieldHasExclusiveChoices = hasExclusiveChoiceOptions(field);
                    const nonEmptyCount = allOpts.filter((o) => o.trim()).length;
                    const groomVisibleCount = canSetChoiceAudience
                      ? getVisibleOptionsForParty(field, 'groom').filter((o) => o.trim()).length
                      : nonEmptyCount;
                    const brideVisibleCount = canSetChoiceAudience
                      ? getVisibleOptionsForParty(field, 'bride').filter((o) => o.trim()).length
                      : nonEmptyCount;

                    const handleRenameOption = (optIdx: number, nextLabel: string) => {
                      const prevLabel = allOpts[optIdx];
                      const nextOpts = [...allOpts];
                      nextOpts[optIdx] = nextLabel;

                      const patch: Partial<FormQuestionField> = { options: nextOpts };
                      const stillHasPrev = nextOpts.some((o, i) => i !== optIdx && o === prevLabel);

                      if (field.optionAudienceMap && prevLabel && prevLabel !== nextLabel) {
                        const prevAud = field.optionAudienceMap[prevLabel];
                        if (prevAud) {
                          const nextAudMap = { ...field.optionAudienceMap };
                          if (!stillHasPrev) {
                            delete nextAudMap[prevLabel];
                          }
                          if (nextLabel.trim() && prevAud !== 'both') {
                            nextAudMap[nextLabel] = prevAud;
                          }
                          patch.optionAudienceMap =
                            Object.keys(nextAudMap).length > 0 ? nextAudMap : undefined;
                        }
                      }

                      if (field.optionMunicipalityMap && prevLabel && prevLabel !== nextLabel) {
                        const prevMuni = field.optionMunicipalityMap[prevLabel];
                        if (prevMuni) {
                          const nextMuniMap = { ...field.optionMunicipalityMap };
                          if (!stillHasPrev) {
                            delete nextMuniMap[prevLabel];
                          }
                          if (nextLabel.trim()) {
                            nextMuniMap[nextLabel] = prevMuni;
                          }
                          patch.optionMunicipalityMap =
                            Object.keys(nextMuniMap).length > 0 ? nextMuniMap : undefined;
                        }
                      }

                      updateField(field.id, patch);
                    };

                    const handleRemoveOption = (optIdx: number) => {
                      const removedLabel = allOpts[optIdx];
                      const nextOpts = allOpts.filter((_, i) => i !== optIdx);
                      const patch: Partial<FormQuestionField> = { options: nextOpts };

                      if (
                        field.optionAudienceMap &&
                        removedLabel &&
                        !nextOpts.includes(removedLabel)
                      ) {
                        const nextAudMap = { ...field.optionAudienceMap };
                        delete nextAudMap[removedLabel];
                        patch.optionAudienceMap =
                          Object.keys(nextAudMap).length > 0 ? nextAudMap : undefined;
                      }

                      if (
                        field.optionMunicipalityMap &&
                        removedLabel &&
                        !nextOpts.includes(removedLabel)
                      ) {
                        const nextMuniMap = { ...field.optionMunicipalityMap };
                        delete nextMuniMap[removedLabel];
                        patch.optionMunicipalityMap =
                          Object.keys(nextMuniMap).length > 0 ? nextMuniMap : undefined;
                      }

                      updateField(field.id, patch);
                    };

                    const handleSetOptionAudience = (
                      optLabel: string,
                      nextAud: QuestionAudience
                    ) => {
                      if (!optLabel.trim()) return;
                      const nextAudMap: Record<string, QuestionAudience> = {
                        ...(field.optionAudienceMap || {}),
                      };
                      if (nextAud === 'both') {
                        delete nextAudMap[optLabel];
                      } else {
                        nextAudMap[optLabel] = nextAud;
                      }
                      const cleanedMap =
                        Object.keys(nextAudMap).length > 0 ? nextAudMap : undefined;
                      const nextHasExclusive = hasExclusiveChoiceOptions({
                        ...field,
                        optionAudienceMap: cleanedMap,
                      });
                      updateField(field.id, {
                        optionAudienceMap: cleanedMap,
                        ...(nextHasExclusive && field.mustMatchPartner
                          ? { mustMatchPartner: false }
                          : {}),
                      });
                    };

                    return (
                      <div className="mt-3 space-y-1.5 pl-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-500">
                            Answer choices ({allOpts.length} · press Enter to add
                            {canSetChoiceAudience
                              ? ' · set Both, Groom, or Bride per choice'
                              : field.audience === 'groom_only'
                              ? ' · all choices shown to Groom only'
                              : ' · all choices shown to Bride only'}
                            )
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateField(field.id, {
                                type: 'select',
                                options: [...WORLD_COUNTRIES_PH_FIRST],
                                optionAudienceMap: undefined,
                              })
                            }
                            className="text-[11px] font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
                          >
                            Load World Countries (Philippines 1st)
                          </button>
                        </div>

                        {visibleOpts.map((opt, optIdx) => {
                          const optAud = getOptionAudience(field, opt);
                          const hasLabel = opt.trim().length > 0;
                          return (
                            <div
                              key={optIdx}
                              className="flex flex-wrap sm:flex-nowrap items-center gap-2"
                            >
                              <span className="text-xs text-slate-400 font-mono-tabular w-6 shrink-0">
                                {optIdx + 1}.
                              </span>
                              <input
                                type="text"
                                value={opt}
                                onChange={(e) => handleRenameOption(optIdx, e.target.value)}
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
                                    handleRemoveOption(optIdx);
                                  }
                                }}
                                placeholder={`Choice ${optIdx + 1}`}
                                className="flex-1 min-w-[140px] text-xs bg-white border border-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-slate-900"
                              />
                              {canSetChoiceAudience && (
                                <div
                                  role="group"
                                  aria-label={`Visibility for choice ${optIdx + 1}`}
                                  className={`inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 shrink-0 ${
                                    hasLabel ? '' : 'opacity-50'
                                  }`}
                                >
                                  {(
                                    [
                                      { value: 'both', label: 'Both', activeCls: 'bg-slate-900 text-white' },
                                      { value: 'groom_only', label: 'Groom', activeCls: 'bg-blue-600 text-white' },
                                      { value: 'bride_only', label: 'Bride', activeCls: 'bg-rose-600 text-white' },
                                    ] as Array<{
                                      value: QuestionAudience;
                                      label: string;
                                      activeCls: string;
                                    }>
                                  ).map((seg) => {
                                    const isSelected = optAud === seg.value;
                                    return (
                                      <button
                                        key={seg.value}
                                        type="button"
                                        disabled={!hasLabel}
                                        title={
                                          hasLabel
                                            ? seg.value === 'both'
                                              ? 'Visible to both Groom and Bride'
                                              : seg.value === 'groom_only'
                                              ? 'Visible to Groom only'
                                              : 'Visible to Bride only'
                                            : 'Enter choice text first'
                                        }
                                        onClick={() => handleSetOptionAudience(opt, seg.value)}
                                        className={`px-2 py-0.5 text-[11px] font-semibold rounded-[4px] transition-colors whitespace-nowrap shrink-0 ${
                                          hasLabel ? 'cursor-pointer' : 'cursor-not-allowed'
                                        } ${
                                          isSelected
                                            ? seg.activeCls
                                            : 'text-slate-500 hover:text-slate-900'
                                        }`}
                                      >
                                        {seg.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                              {allOpts.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveOption(optIdx)}
                                  className="text-slate-400 hover:text-rose-600 text-xs px-1 cursor-pointer shrink-0"
                                  aria-label="Remove choice"
                                >
                                  ×
                                </button>
                              )}
                            </div>
                          );
                        })}

                        {canSetChoiceAudience &&
                          nonEmptyCount > 0 &&
                          (groomVisibleCount === 0 || brideVisibleCount === 0) && (
                            <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-900">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                              <span>
                                <strong>
                                  {groomVisibleCount === 0 && brideVisibleCount === 0
                                    ? 'Neither partner'
                                    : groomVisibleCount === 0
                                    ? 'Groom'
                                    : 'Bride'}
                                </strong>{' '}
                                currently has 0 visible choices on this question. Add at least one{' '}
                                <strong>Both</strong> or partner-specific choice, or change the
                                question audience.
                              </span>
                            </div>
                          )}

                        {canSetChoiceAudience && fieldHasExclusiveChoices && (
                          <p className="text-[11px] text-slate-500 pt-0.5">
                            Visible counts: Groom sees{' '}
                            <span className="font-mono-tabular font-semibold text-blue-700">
                              {groomVisibleCount}
                            </span>{' '}
                            · Bride sees{' '}
                            <span className="font-mono-tabular font-semibold text-rose-700">
                              {brideVisibleCount}
                            </span>
                          </p>
                        )}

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
                          onChange={(e) => {
                            const nextAudience = e.target.value as QuestionAudience;
                            const nextHasExclusive = hasExclusiveChoiceOptions({
                              ...field,
                              audience: nextAudience,
                            });
                            updateField(field.id, {
                              audience: nextAudience,
                              ...(nextAudience !== 'both' || nextHasExclusive
                                ? { mustMatchPartner: false }
                                : {}),
                            });
                          }}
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
                        field.audience === 'both' && (() => {
                          const hasExclusive = hasExclusiveChoiceOptions(field);
                          if (hasExclusive) {
                            return (
                              <div className="flex flex-wrap items-center gap-2">
                                <label
                                  className="flex items-center gap-1.5 opacity-55 cursor-not-allowed select-none"
                                  title="Disabled while this question contains Groom-only or Bride-only choices"
                                >
                                  <input
                                    type="checkbox"
                                    checked={false}
                                    disabled
                                    onChange={() => {}}
                                    className="accent-amber-600 w-3.5 h-3.5 rounded"
                                  />
                                  <span className="text-xs font-semibold text-slate-500">
                                    Must match partner
                                  </span>
                                </label>
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5">
                                  <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                                  <span>Disabled: Groom/Bride exclusive choices exist</span>
                                </span>
                              </div>
                            );
                          }
                          return (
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
                          );
                        })()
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

                      {/* Include in Dashboard Toggle (with automatic PII protection) */}
                      {(() => {
                        const piiLocked = isSensitivePiiQuestion(field);
                        const dashChecked = !piiLocked && isQuestionIncludedInDashboard(field);
                        if (piiLocked) {
                          return (
                            <span
                              title="Personal info (Name, Birthdate, Contact, Facebook, Email, free-text address) is automatically blocked from Staff & Public Dashboards. Structured Address questions (Barangay/Municipality & Province/Country) are safely allowed."
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800 select-none"
                            >
                              <Shield className="w-3 h-3 shrink-0" />
                              <span>Private PII (Hidden from Dashboard)</span>
                            </span>
                          );
                        }
                        return (
                          <label
                            title="When checked, aggregate statistics for this Part 1 or Part 2 question appear on both Staff and Public Dashboards."
                            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-md border cursor-pointer select-none transition ${
                              dashChecked
                                ? 'bg-teal-50 border-teal-200 text-teal-900'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={dashChecked}
                              onChange={(e) =>
                                updateField(field.id, { includeInDashboard: e.target.checked })
                              }
                              className="accent-teal-700 w-3.5 h-3.5 rounded"
                            />
                            <BarChart3 className="w-3 h-3 shrink-0 text-teal-700" />
                            <span className="text-xs font-semibold">Public &amp; Staff Dashboard</span>
                          </label>
                        );
                      })()}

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
                                  field.notApplicableLabel || 'Not Applicable',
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
                        onClick={() =>
                          setExpandedReportGroupId(
                            expandedReportGroupId === field.id ? null : field.id
                          )
                        }
                        className={`px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                          field.reportGrouping?.enabled
                            ? 'border-teal-300 bg-teal-50 text-teal-800 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Layers className="w-3 h-3" />
                        <span>
                          {field.reportGrouping?.enabled ? 'Report Grouping · On' : 'Report Grouping'}
                        </span>
                      </button>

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
                                <option value="in">is any of (multiple)</option>
                                <option value="not_in">is none of / except (multiple)</option>
                                <option value="contains">contains</option>
                                <option value="not_contains">does not contain</option>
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
                                placeholder={
                                  field.conditionalDisplay.operator === 'in' ||
                                  field.conditionalDisplay.operator === 'not_in'
                                    ? 'Comma-separated (e.g. None, Housekeeper, Student)'
                                    : 'Expected value'
                                }
                                className="border border-slate-200 rounded px-2 py-1.5 text-xs"
                              />
                            </>
                          )}
                        </div>

                        {field.conditionalDisplay &&
                          (() => {
                            const depField = draft.fields.find(
                              (other) => other.id === field.conditionalDisplay?.dependsOnQuestionId
                            );
                            const op = field.conditionalDisplay.operator;
                            const isMultiOp = op === 'in' || op === 'not_in';
                            const isSingleChoiceOp = op === 'equals' || op === 'not_equals';
                            if (!depField || (!isMultiOp && !isSingleChoiceOp)) return null;

                            const depChoices: string[] =
                              depField.type === 'occupation_sector'
                                ? (depField.guidedOptions?.length
                                    ? depField.guidedOptions
                                    : OCCUPATION_SECTORS
                                  ).map((o) => o.value)
                                : depField.type === 'religion_group'
                                ? (depField.guidedOptions?.length
                                    ? depField.guidedOptions
                                    : DEFAULT_RELIGION_OPTIONS
                                  ).map((o) => o.value)
                                : depField.type === 'yes_no'
                                ? ['Yes', 'No']
                                : depField.type === 'scale_1_5'
                                ? ['1', '2', '3', '4', '5']
                                : (depField.options || []).filter(Boolean);

                            if (depChoices.length === 0) return null;

                            const currentList = String(field.conditionalDisplay.value || '')
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean);
                            const currentLower = new Set(currentList.map((s) => s.toLowerCase()));

                            const handleToggleChoice = (choice: string) => {
                              if (!isMultiOp) {
                                updateField(field.id, {
                                  conditionalDisplay: {
                                    ...field.conditionalDisplay!,
                                    value: choice,
                                  },
                                });
                                return;
                              }
                              const exists = currentLower.has(choice.toLowerCase());
                              const nextList = exists
                                ? currentList.filter(
                                    (item) => item.toLowerCase() !== choice.toLowerCase()
                                  )
                                : [...currentList, choice];
                              updateField(field.id, {
                                conditionalDisplay: {
                                  ...field.conditionalDisplay!,
                                  value: nextList.join(', '),
                                },
                              });
                            };

                            return (
                              <div className="pt-1 space-y-1.5">
                                <p className="text-[11px] text-slate-500">
                                  {op === 'not_in'
                                    ? 'Click choices to EXCLUDE (this question appears for all other answers):'
                                    : op === 'in'
                                    ? 'Click choices to INCLUDE (this question appears if any selected choice is picked):'
                                    : 'Quick-pick from parent question choices:'}
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {depChoices.map((choice) => {
                                    const active = isMultiOp
                                      ? currentLower.has(choice.toLowerCase())
                                      : String(field.conditionalDisplay?.value || '')
                                          .trim()
                                          .toLowerCase() === choice.toLowerCase();
                                    const choiceAud =
                                      depField.audience === 'both'
                                        ? getOptionAudience(depField, choice)
                                        : 'both';
                                    const audSuffix =
                                      choiceAud === 'groom_only'
                                        ? ' · Groom'
                                        : choiceAud === 'bride_only'
                                        ? ' · Bride'
                                        : '';
                                    return (
                                      <button
                                        key={choice}
                                        type="button"
                                        onClick={() => handleToggleChoice(choice)}
                                        className={`px-2 py-0.5 rounded-md border text-[11px] font-medium transition cursor-pointer ${
                                          active
                                            ? op === 'not_in' || op === 'not_equals'
                                              ? 'border-rose-300 bg-rose-50 text-rose-800 font-semibold'
                                              : 'border-slate-900 bg-slate-900 text-white font-semibold'
                                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                                        }`}
                                      >
                                        {active && (op === 'not_in' || op === 'not_equals')
                                          ? `✕ ${choice}${audSuffix}`
                                          : `${choice}${audSuffix}`}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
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
                              <option value="in">is any of (list)</option>
                              <option value="not_in">is none of (list)</option>
                              <option value="contains">contains</option>
                              <option value="not_contains">not contains</option>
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
                              placeholder="Value (e.g. 18 or None, Student)"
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

                  {/* Expanded Report Grouping Rules */}
                  {expandedReportGroupId === field.id && (
                    <ReportGroupingEditor
                      field={field}
                      onChange={(nextGrouping) =>
                        updateField(field.id, { reportGrouping: nextGrouping })
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Quick Block Add Footer */}
        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 mr-1">Add question block:</span>
          {QUESTION_TYPE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleAddField(opt.value)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition cursor-pointer whitespace-nowrap ${
                opt.value === 'address_ph_foreign'
                  ? 'text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 font-semibold'
                  : opt.value === 'occupation_sector'
                  ? 'text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 font-semibold'
                  : opt.value === 'religion_group'
                  ? 'text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 font-semibold'
                  : opt.value === 'phone_ph'
                  ? 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 font-semibold'
                  : opt.value === 'likert_matrix'
                  ? 'text-violet-900 bg-violet-50 hover:bg-violet-100 border border-violet-200 font-semibold'
                  : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
              }`}
            >
              + {opt.label}
            </button>
          ))}
        </div>
      </div>

      <FormReviewPreviewModal
        open={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        draftForm={draft}
        municipalities={municipalities}
        activeMunicipality={activeMunicipality}
        initialStageFilter={stageFilter}
      />
    </div>
  );
};
