import React, { useEffect, useMemo, useState } from 'react';
import {
  CoupleRecord,
  FormQuestionField,
  FormTemplate,
  QuestionAudience,
  QuestionCategory,
} from '../types';
import {
  evaluatePartnerDiscrepancies,
  calculateAge,
  getMatrixConfig,
  getOptionAudience,
  getSingleMatrixQuestionInfo,
  hasExclusiveChoiceOptions,
  isChoiceAudienceSupportedType,
  isMatrixAnswerObject,
  parseMatrixAnswerValue,
} from '../utils/pmocUtils';
import { isQuestionIncludedInDashboard } from '../utils/dashboardPrivacyUtils';
import {
  StructuredAddressMeta,
  getAddressAnalyticsLabels,
} from '../data/phAddressData';
import {
  StructuredOccupationMeta,
  getOccupationAnalyticsLabels,
} from '../data/occupationData';
import {
  StructuredReligionMeta,
  getReligionAnalyticsLabels,
} from '../data/religionData';
import {
  getBlankBucketOrderIndex,
  hasPartnerParticipatedInStage,
  resolveReportGroupedBucket,
} from '../utils/reportGrouping';
import {
  PUNCHY_PALETTE,
  RATING_SCALE_COLORS,
  PunchyDonutChart,
  PunchyHorizontalBarChart,
  PunchyVerticalBarChart,
} from './DashboardCharts';
import {
  BarChart2,
  Briefcase,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Filter,
  GitCompare,
  HeartHandshake,
  Layers,
  MapPin,
  PieChart,
} from 'lucide-react';

interface QuestionAnswerAnalyticsCardProps {
  couples: CoupleRecord[];
  forms: FormTemplate[];
  activeForm: FormTemplate;
  scopeLabel: string;
  activeMunicipalityName?: string | null;
}

interface OptionStat {
  option: string;
  groomCount: number;
  brideCount: number;
  totalCount: number;
  pct: number;
  sortKey?: number;
  audience?: QuestionAudience;
}

interface MatrixStatementStat {
  statement: string;
  totalCount: number;
  groomCount: number;
  brideCount: number;
  ratings: Array<{
    label: string;
    groomCount: number;
    brideCount: number;
    totalCount: number;
    pct: number;
    color: string;
  }>;
  reasons: Array<{
    who: 'Groom' | 'Bride';
    rating: string;
    reason: string;
  }>;
}

interface QuestionSummary {
  field: FormQuestionField;
  totalResponses: number;
  groomResponses: number;
  brideResponses: number;
  optionStats: OptionStat[];
  matrixStatementStats?: MatrixStatementStat[];
  barangayOptionStats?: OptionStat[];
  specificWorkOptionStats?: OptionStat[];
  religionSpecificOptionStats?: OptionStat[];
  reportGroupedOptionStats?: OptionStat[];
  groupedGroomResponses?: number;
  groupedBrideResponses?: number;
  groupedTotalResponses?: number;
  totalAvailableOptions: number;
  truncatedTopCount?: number;
  numericAvg?: number;
  numericMin?: number;
  numericMax?: number;
  matchedCouples: number;
  resolvedCouples: number;
  conflictCouples: number;
  sampleTexts: string[];
}

const CATEGORIES: Array<'All' | QuestionCategory> = [
  'All',
  'Marriage & Relationship',
  'Family Planning',
  'Financial Readiness',
  'Basic Information',
  'Health & Legal',
  'General',
];

function getMatrixScaleColor(label: string, idx: number): string {
  const lower = label.trim().toLowerCase();
  if (lower === 'strongly agree') return '#059669';
  if (lower === 'agree') return '#10B981';
  if (lower === 'neutral' || lower === 'undecided') return '#64748B';
  if (lower === 'disagree') return '#F97316';
  if (lower === 'strongly disagree') return '#E11D48';
  return PUNCHY_PALETTE[idx % PUNCHY_PALETTE.length];
}

function extractRawAnswerValues(val: unknown): string[] {
  if (val === undefined || val === null) return [];
  if (Array.isArray(val)) {
    return val.map((v) => String(v).trim()).filter(Boolean);
  }
  if (isMatrixAnswerObject(val)) {
    const parsed = parseMatrixAnswerValue(val);
    return Object.entries(parsed)
      .filter(([, entry]) => Boolean(entry.rating?.trim()))
      .map(([stmt, entry]) => `${stmt}: ${entry.rating.trim()}`);
  }
  const str = String(val).trim();
  if (!str) return [];
  return [str];
}

function getDefaultChartMode(
  field: FormQuestionField,
  optionCount: number
): 'donut' | 'vertical_bar' | 'horizontal_bar' {
  if (field.type === 'scale_1_5' || field.type === 'number' || field.type === 'date') {
    return 'vertical_bar';
  }
  if (hasExclusiveChoiceOptions(field)) {
    return 'horizontal_bar';
  }
  if (field.type === 'checkbox' || field.type === 'text' || field.type === 'textarea') {
    return 'horizontal_bar';
  }
  if (
    (field.type === 'yes_no' ||
      field.type === 'radio' ||
      field.type === 'select' ||
      field.type === 'date_birthdate_auto_age') &&
    optionCount >= 2 &&
    optionCount <= 5
  ) {
    return 'donut';
  }
  return 'horizontal_bar';
}

function buildNumericBuckets(
  entries: Array<{ value: number; who: 'groom' | 'bride' }>
): OptionStat[] {
  if (entries.length === 0) return [];

  const distinct = new Map<number, { groom: number; bride: number }>();
  for (const e of entries) {
    const prev = distinct.get(e.value) || { groom: 0, bride: 0 };
    prev[e.who] += 1;
    distinct.set(e.value, prev);
  }

  const totalHits = entries.length;

  // If <= 8 distinct numbers, chart each chosen number directly
  if (distinct.size <= 8) {
    return Array.from(distinct.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([num, c]) => {
        const total = c.groom + c.bride;
        return {
          option: String(num),
          groomCount: c.groom,
          brideCount: c.bride,
          totalCount: total,
          pct: Math.round((total / totalHits) * 100),
          sortKey: num,
        };
      });
  }

  // Otherwise group into up to 5 clean, non-empty range bins
  const nums = entries.map((e) => e.value);
  const minVal = Math.min(...nums);
  const maxVal = Math.max(...nums);
  const span = Math.max(1, maxVal - minVal);
  const binCount = 5;
  const rawStep = span / binCount;
  const step = Math.max(1, Math.ceil(rawStep));

  const bins = new Map<number, { label: string; groom: number; bride: number; sortKey: number }>();
  for (const e of entries) {
    const idx = Math.min(binCount - 1, Math.floor((e.value - minVal) / step));
    const low = minVal + idx * step;
    const high = idx === binCount - 1 ? maxVal : low + step - 1;
    const label = low === high ? String(low) : `${low}–${high}`;
    const prev = bins.get(idx) || { label, groom: 0, bride: 0, sortKey: low };
    prev[e.who] += 1;
    bins.set(idx, prev);
  }

  return Array.from(bins.values())
    .filter((b) => b.groom + b.bride > 0)
    .sort((a, b) => a.sortKey - b.sortKey)
    .map((b) => {
      const total = b.groom + b.bride;
      return {
        option: b.label,
        groomCount: b.groom,
        brideCount: b.bride,
        totalCount: total,
        pct: Math.round((total / totalHits) * 100),
        sortKey: b.sortKey,
      };
    });
}

export const QuestionAnswerAnalyticsCard: React.FC<QuestionAnswerAnalyticsCardProps> = ({
  couples,
  forms,
  activeForm,
  scopeLabel,
  activeMunicipalityName = null,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'All' | QuestionCategory>('All');
  const [selectedStage, setSelectedStage] = useState<
    'all' | 'part1_pre_intake' | 'part2_office_exam'
  >('all');
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>('all');
  const [onlyAnsweredQuestions, setOnlyAnsweredQuestions] = useState<boolean>(true);
  const [chartOverrides, setChartOverrides] = useState<Record<string, 'donut' | 'horizontal_bar'>>(
    {}
  );
  const [addressViewOverrides, setAddressViewOverrides] = useState<
    Record<string, 'municipality' | 'barangay'>
  >({});
  const [occupationViewOverrides, setOccupationViewOverrides] = useState<
    Record<string, 'sector' | 'specific'>
  >({});
  const [religionViewOverrides, setReligionViewOverrides] = useState<
    Record<string, 'group' | 'specific'>
  >({});
  const [globalReportMode, setGlobalReportMode] = useState<'summary' | 'detailed'>('summary');
  const [reportViewOverrides, setReportViewOverrides] = useState<
    Record<string, 'summary' | 'detailed'>
  >({});
  const [expandedMatrixReasons, setExpandedMatrixReasons] = useState<Record<string, boolean>>({});
  const [part2LayoutOrder, setPart2LayoutOrder] = useState<'balanced' | 'form'>('balanced');

  // Build fast set of question IDs that actually have recorded answers among scoped couples
  const answeredFieldIds = useMemo(() => {
    const ids = new Set<string>();
    for (const cp of couples) {
      for (const bag of [
        cp.intake.groomAnswers,
        cp.intake.brideAnswers,
        cp.intake.part2GroomAnswers,
        cp.intake.part2BrideAnswers,
      ]) {
        if (!bag) continue;
        for (const [k, v] of Object.entries(bag)) {
          if (k.startsWith('__')) continue;
          if (extractRawAnswerValues(v).length > 0) {
            ids.add(k);
          }
        }
      }
    }
    return ids;
  }, [couples]);

  // Show all Part 1 & Part 2 questions explicitly enabled via Form Builder's "Include in Dashboard"
  // checkbox (protected PII fields are always excluded automatically).
  const allQuestions = useMemo(() => {
    const map = new Map<string, FormQuestionField>();
    for (const f of activeForm.fields) {
      if (!isQuestionIncludedInDashboard(f)) continue;
      map.set(f.id, f);
    }
    for (const tmpl of forms) {
      if (tmpl.id === activeForm.id) continue;
      for (const f of tmpl.fields) {
        if (!isQuestionIncludedInDashboard(f)) continue;
        if (!map.has(f.id) && answeredFieldIds.has(f.id)) {
          map.set(f.id, f);
        }
      }
    }
    return Array.from(map.values());
  }, [activeForm, forms, answeredFieldIds]);

  // Reset focused question dropdown if the question was removed after a Form Builder update
  useEffect(() => {
    if (
      selectedQuestionId !== 'all' &&
      !allQuestions.some((q) => q.id === selectedQuestionId)
    ) {
      setSelectedQuestionId('all');
    }
  }, [allQuestions, selectedQuestionId]);

  // Compute live statistics per question strictly from answers that were actually chosen
  const summaries: QuestionSummary[] = useMemo(() => {
    return allQuestions.map((field) => {
      const stage = field.stage || 'part1_pre_intake';
      const counts = new Map<string, { label: string; groom: number; bride: number; sortKey?: number }>();
      const brgyCounts = new Map<string, { label: string; groom: number; bride: number }>();
      const specificWorkCounts = new Map<string, { label: string; groom: number; bride: number }>();
      const religionSpecificCounts = new Map<
        string,
        { label: string; groom: number; bride: number }
      >();
      const reportGroupedCounts = new Map<
        string,
        { label: string; groom: number; bride: number; sortKey: number }
      >();
      const numericEntries: Array<{ value: number; who: 'groom' | 'bride' }> = [];
      const numericValues: number[] = [];
      const rawTextLengths: number[] = [];
      const sampleTexts: string[] = [];

      let groomResponses = 0;
      let brideResponses = 0;
      let groupedGroomResponses = 0;
      let groupedBrideResponses = 0;
      let matchedCouples = 0;
      let resolvedCouples = 0;
      let conflictCouples = 0;

      const groupingCfg = field.reportGrouping?.enabled ? field.reportGrouping : undefined;
      const blankBucketLabel = groupingCfg?.blankLabel?.trim() || '';
      const blankBucketOrder = groupingCfg ? getBlankBucketOrderIndex(groupingCfg) : -1;

      const isMatrixField = field.type === 'likert_matrix';
      const matrixCfg = isMatrixField ? getMatrixConfig(field) : null;
      const matrixTallies = new Map<
        string,
        {
          statement: string;
          groomCount: number;
          brideCount: number;
          ratings: Map<string, { label: string; groom: number; bride: number }>;
          reasons: Array<{ who: 'Groom' | 'Bride'; rating: string; reason: string }>;
        }
      >();
      if (matrixCfg) {
        for (const stmt of matrixCfg.statements.map((s) => s.trim()).filter(Boolean)) {
          const ratingMap = new Map<string, { label: string; groom: number; bride: number }>();
          for (const opt of matrixCfg.scaleOptions) {
            ratingMap.set(opt.toLowerCase(), { label: opt, groom: 0, bride: 0 });
          }
          matrixTallies.set(stmt.toLowerCase(), {
            statement: stmt,
            groomCount: 0,
            brideCount: 0,
            ratings: ratingMap,
            reasons: [],
          });
        }
      }

      for (const cp of couples) {
        const gBag =
          stage === 'part2_office_exam'
            ? cp.intake.part2GroomAnswers || {}
            : cp.intake.groomAnswers || {};
        const bBag =
          stage === 'part2_office_exam'
            ? cp.intake.part2BrideAnswers || {}
            : cp.intake.brideAnswers || {};

        if (isMatrixField && matrixCfg) {
          const recordMatrixPartner = (rawObj: unknown, who: 'groom' | 'bride') => {
            const parsed = parseMatrixAnswerValue(rawObj);
            const entries = Object.entries(parsed).filter(([, e]) => Boolean(e.rating?.trim()));
            if (entries.length === 0) return;
            if (who === 'groom') groomResponses++;
            else brideResponses++;

            for (const [stmtRaw, entry] of entries) {
              const stmt = stmtRaw.trim();
              if (!stmt) continue;
              const stmtKey = stmt.toLowerCase();
              let bucket = matrixTallies.get(stmtKey);
              if (!bucket) {
                const ratingMap = new Map<string, { label: string; groom: number; bride: number }>();
                for (const opt of matrixCfg.scaleOptions) {
                  ratingMap.set(opt.toLowerCase(), { label: opt, groom: 0, bride: 0 });
                }
                bucket = {
                  statement: stmt,
                  groomCount: 0,
                  brideCount: 0,
                  ratings: ratingMap,
                  reasons: [],
                };
                matrixTallies.set(stmtKey, bucket);
              }
              if (who === 'groom') bucket.groomCount += 1;
              else bucket.brideCount += 1;

              const ratingLabel = entry.rating.trim();
              const ratingKey = ratingLabel.toLowerCase();
              const rEntry = bucket.ratings.get(ratingKey) || {
                label: ratingLabel,
                groom: 0,
                bride: 0,
              };
              rEntry[who] += 1;
              bucket.ratings.set(ratingKey, rEntry);

              if (entry.reason && entry.reason.trim()) {
                bucket.reasons.push({
                  who: who === 'groom' ? 'Groom' : 'Bride',
                  rating: ratingLabel,
                  reason: entry.reason.trim(),
                });
              }
            }
          };

          recordMatrixPartner(gBag[field.id], 'groom');
          recordMatrixPartner(bBag[field.id], 'bride');
          continue;
        }

        const gVals = extractRawAnswerValues(gBag[field.id]);
        const bVals = extractRawAnswerValues(bBag[field.id]);

        if (gVals.length > 0) groomResponses++;
        if (bVals.length > 0) brideResponses++;

        if (groupingCfg) {
          const recordGrouped = (
            vals: string[],
            who: 'groom' | 'bride',
            bag: Record<string, any>
          ) => {
            const audienceAllows =
              field.audience === 'both' ||
              (who === 'groom' && field.audience === 'groom_only') ||
              (who === 'bride' && field.audience === 'bride_only');

            if (vals.length > 0) {
              if (who === 'groom') groupedGroomResponses++;
              else groupedBrideResponses++;
              for (const v of vals) {
                const bucket = resolveReportGroupedBucket(v, field, bag, activeMunicipalityName);
                if (!bucket) continue;
                const key = bucket.label.toLowerCase();
                const prev = reportGroupedCounts.get(key) || {
                  label: bucket.label,
                  groom: 0,
                  bride: 0,
                  sortKey: bucket.orderIndex,
                };
                prev[who] += 1;
                prev.sortKey = Math.min(prev.sortKey, bucket.orderIndex);
                reportGroupedCounts.set(key, prev);
              }
            } else if (
              blankBucketLabel &&
              audienceAllows &&
              hasPartnerParticipatedInStage(cp, who, stage)
            ) {
              if (who === 'groom') groupedGroomResponses++;
              else groupedBrideResponses++;
              const key = blankBucketLabel.toLowerCase();
              const prev = reportGroupedCounts.get(key) || {
                label: blankBucketLabel,
                groom: 0,
                bride: 0,
                sortKey: blankBucketOrder,
              };
              prev[who] += 1;
              reportGroupedCounts.set(key, prev);
            }
          };

          recordGrouped(gVals, 'groom', gBag);
          recordGrouped(bVals, 'bride', bBag);
        }

        const recordValues = (
          vals: string[],
          who: 'groom' | 'bride',
          bag: Record<string, any>
        ) => {
          for (const v of vals) {
            if (field.type === 'address_ph_foreign') {
              const savedMeta =
                bag.__addressMeta && typeof bag.__addressMeta === 'object'
                  ? (bag.__addressMeta[field.id] as StructuredAddressMeta | undefined)
                  : undefined;
              const { municipalityLabel, barangayLabel } = getAddressAnalyticsLabels(
                v,
                savedMeta,
                activeMunicipalityName
              );

              const mKey = municipalityLabel.toLowerCase();
              const prevM = counts.get(mKey) || { label: municipalityLabel, groom: 0, bride: 0 };
              prevM[who] += 1;
              counts.set(mKey, prevM);

              const bKey = barangayLabel.toLowerCase();
              const prevB = brgyCounts.get(bKey) || { label: barangayLabel, groom: 0, bride: 0 };
              prevB[who] += 1;
              brgyCounts.set(bKey, prevB);
            } else if (field.type === 'occupation_sector') {
              const savedOccMeta =
                bag.__occupationMeta && typeof bag.__occupationMeta === 'object'
                  ? (bag.__occupationMeta[field.id] as StructuredOccupationMeta | undefined)
                  : undefined;
              const { sectorLabel, specificWorkLabel } = getOccupationAnalyticsLabels(
                v,
                savedOccMeta,
                field.guidedOptions
              );

              const sKey = sectorLabel.toLowerCase();
              const prevS = counts.get(sKey) || { label: sectorLabel, groom: 0, bride: 0 };
              prevS[who] += 1;
              counts.set(sKey, prevS);

              const wKey = specificWorkLabel.toLowerCase();
              const prevW = specificWorkCounts.get(wKey) || {
                label: specificWorkLabel,
                groom: 0,
                bride: 0,
              };
              prevW[who] += 1;
              specificWorkCounts.set(wKey, prevW);
            } else if (field.type === 'religion_group') {
              const savedRelMeta =
                bag.__religionMeta && typeof bag.__religionMeta === 'object'
                  ? (bag.__religionMeta[field.id] as StructuredReligionMeta | undefined)
                  : undefined;
              const { groupLabel, specificLabel } = getReligionAnalyticsLabels(
                v,
                savedRelMeta,
                field.guidedOptions
              );

              const rKey = groupLabel.toLowerCase();
              const prevR = counts.get(rKey) || { label: groupLabel, groom: 0, bride: 0 };
              prevR[who] += 1;
              counts.set(rKey, prevR);

              const srKey = specificLabel.toLowerCase();
              const prevSr = religionSpecificCounts.get(srKey) || {
                label: specificLabel,
                groom: 0,
                bride: 0,
              };
              prevSr[who] += 1;
              religionSpecificCounts.set(srKey, prevSr);
            } else if (field.type === 'date_birthdate_auto_age') {
              const age = calculateAge(v);
              if (age !== null) {
                numericValues.push(age);
                const bracket =
                  age < 18
                    ? 'Under 18'
                    : age <= 20
                    ? '18–20 (Art. 14 Consent)'
                    : age <= 25
                    ? '21–25 (Art. 15 Advice)'
                    : '26+ (Standard)';
                const prev = counts.get(bracket) || { label: bracket, groom: 0, bride: 0 };
                prev[who] += 1;
                counts.set(bracket, prev);
              }
            } else if (field.type === 'date') {
              const parsed = new Date(v);
              if (!Number.isNaN(parsed.getTime())) {
                const monthKey = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(
                  2,
                  '0'
                )}`;
                const label = parsed.toLocaleDateString('en-US', {
                  month: 'short',
                  year: '2-digit',
                });
                const sortKey = parsed.getFullYear() * 100 + (parsed.getMonth() + 1);
                const prev = counts.get(monthKey) || { label, groom: 0, bride: 0, sortKey };
                prev[who] += 1;
                counts.set(monthKey, prev);
              }
            } else if (field.type === 'number' || field.type === 'scale_1_5') {
              const parsed = Number(v);
              if (Number.isFinite(parsed)) {
                numericValues.push(parsed);
                numericEntries.push({ value: parsed, who });
              }
              if (field.type === 'scale_1_5') {
                const prev = counts.get(v) || { label: v, groom: 0, bride: 0, sortKey: Number(v) };
                prev[who] += 1;
                counts.set(v, prev);
              }
            } else if (
              field.type === 'radio' ||
              field.type === 'select' ||
              field.type === 'yes_no' ||
              field.type === 'checkbox'
            ) {
              const prev = counts.get(v) || { label: v, groom: 0, bride: 0 };
              prev[who] += 1;
              counts.set(v, prev);
            } else {
              // text / textarea: track short categorical answers for graphing, and keep sample excerpts
              rawTextLengths.push(v.length);
              if (sampleTexts.length < 4 && !sampleTexts.includes(v)) {
                sampleTexts.push(v);
              }
              const normKey = v.toLowerCase().replace(/\s+/g, ' ');
              const prev = counts.get(normKey) || { label: v, groom: 0, bride: 0 };
              prev[who] += 1;
              counts.set(normKey, prev);
            }
          }
        };

        recordValues(gVals, 'groom', gBag);
        recordValues(bVals, 'bride', bBag);

        // Partner agreement summary for match-enforced Part 1 questions
        if (
          stage === 'part1_pre_intake' &&
          field.mustMatchPartner &&
          gVals.length > 0 &&
          bVals.length > 0
        ) {
          if (cp.intake.resolutions?.[field.id]) {
            resolvedCouples++;
          } else {
            const evalRes = evaluatePartnerDiscrepancies([field], cp.intake);
            if (evalRes.unresolvedCount > 0) {
              conflictCouples++;
            } else {
              matchedCouples++;
            }
          }
        }
      }

      let optionStats: OptionStat[] = [];
      let truncatedTopCount: number | undefined;

      if (field.type === 'number') {
        optionStats = buildNumericBuckets(numericEntries);
      } else {
        const isFreeText = field.type === 'text' || field.type === 'textarea';
        const avgTextLen =
          rawTextLengths.length > 0
            ? rawTextLengths.reduce((s, n) => s + n, 0) / rawTextLengths.length
            : 0;
        // Skip graphing long essay responses (> 52 chars average); graph short categorical text answers
        const shouldChart = !isFreeText || (avgTextLen <= 52 && counts.size > 0);

        if (shouldChart) {
          const chosenEntries = Array.from(counts.values()).filter(
            (c) => c.groom + c.bride > 0
          );

          const totalOptionHits = chosenEntries.reduce(
            (acc, c) => acc + c.groom + c.bride,
            0
          );

          const sorted = chosenEntries
            .map((c) => {
              const total = c.groom + c.bride;
              return {
                option: c.label,
                groomCount: c.groom,
                brideCount: c.bride,
                totalCount: total,
                pct: totalOptionHits > 0 ? Math.round((total / totalOptionHits) * 100) : 0,
                sortKey: c.sortKey,
                audience: isChoiceAudienceSupportedType(field.type)
                  ? getOptionAudience(field, c.label)
                  : undefined,
              };
            })
            .sort((a, b) => {
              if (field.type === 'scale_1_5' || field.type === 'date') {
                return (a.sortKey ?? 0) - (b.sortKey ?? 0);
              }
              if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
              return a.option.localeCompare(b.option);
            });

          if (isFreeText && sorted.length > 10) {
            truncatedTopCount = sorted.length;
            optionStats = sorted.slice(0, 10);
          } else {
            optionStats = sorted;
          }
        }
      }

      const numericAvg =
        numericValues.length > 0
          ? Number(
              (
                numericValues.reduce((sum, n) => sum + n, 0) / numericValues.length
              ).toFixed(1)
            )
          : undefined;
      const numericMin = numericValues.length > 0 ? Math.min(...numericValues) : undefined;
      const numericMax = numericValues.length > 0 ? Math.max(...numericValues) : undefined;

      const totalAvailableOptions =
        field.options && field.options.length > 0
          ? field.options.length
          : field.type === 'yes_no'
          ? 2
          : field.type === 'scale_1_5'
          ? 5
          : 0;

      let barangayOptionStats: OptionStat[] | undefined;
      if (field.type === 'address_ph_foreign') {
        const chosenBrgys = Array.from(brgyCounts.values()).filter((c) => c.groom + c.bride > 0);
        const totalBrgyHits = chosenBrgys.reduce((acc, c) => acc + c.groom + c.bride, 0);
        barangayOptionStats = chosenBrgys
          .map((c) => {
            const total = c.groom + c.bride;
            return {
              option: c.label,
              groomCount: c.groom,
              brideCount: c.bride,
              totalCount: total,
              pct: totalBrgyHits > 0 ? Math.round((total / totalBrgyHits) * 100) : 0,
            };
          })
          .sort((a, b) =>
            b.totalCount !== a.totalCount
              ? b.totalCount - a.totalCount
              : a.option.localeCompare(b.option)
          );
      }

      let specificWorkOptionStats: OptionStat[] | undefined;
      if (field.type === 'occupation_sector') {
        const chosenWorks = Array.from(specificWorkCounts.values()).filter(
          (c) => c.groom + c.bride > 0
        );
        const totalWorkHits = chosenWorks.reduce((acc, c) => acc + c.groom + c.bride, 0);
        specificWorkOptionStats = chosenWorks
          .map((c) => {
            const total = c.groom + c.bride;
            return {
              option: c.label,
              groomCount: c.groom,
              brideCount: c.bride,
              totalCount: total,
              pct: totalWorkHits > 0 ? Math.round((total / totalWorkHits) * 100) : 0,
            };
          })
          .sort((a, b) =>
            b.totalCount !== a.totalCount
              ? b.totalCount - a.totalCount
              : a.option.localeCompare(b.option)
          );
      }

      let religionSpecificOptionStats: OptionStat[] | undefined;
      if (field.type === 'religion_group') {
        const chosenRelSpecs = Array.from(religionSpecificCounts.values()).filter(
          (c) => c.groom + c.bride > 0
        );
        const totalRelHits = chosenRelSpecs.reduce((acc, c) => acc + c.groom + c.bride, 0);
        religionSpecificOptionStats = chosenRelSpecs
          .map((c) => {
            const total = c.groom + c.bride;
            return {
              option: c.label,
              groomCount: c.groom,
              brideCount: c.bride,
              totalCount: total,
              pct: totalRelHits > 0 ? Math.round((total / totalRelHits) * 100) : 0,
            };
          })
          .sort((a, b) =>
            b.totalCount !== a.totalCount
              ? b.totalCount - a.totalCount
              : a.option.localeCompare(b.option)
          );
      }

      let reportGroupedOptionStats: OptionStat[] | undefined;
      if (groupingCfg) {
        const chosenGrouped = Array.from(reportGroupedCounts.values()).filter(
          (c) => c.groom + c.bride > 0
        );
        const totalGroupedHits = chosenGrouped.reduce((acc, c) => acc + c.groom + c.bride, 0);
        reportGroupedOptionStats = chosenGrouped
          .map((c) => {
            const total = c.groom + c.bride;
            return {
              option: c.label,
              groomCount: c.groom,
              brideCount: c.bride,
              totalCount: total,
              pct: totalGroupedHits > 0 ? Math.round((total / totalGroupedHits) * 100) : 0,
              sortKey: c.sortKey,
            };
          })
          .sort((a, b) => {
            const aKey = a.sortKey ?? 9999;
            const bKey = b.sortKey ?? 9999;
            if (aKey !== bKey) return aKey - bKey;
            if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
            return a.option.localeCompare(b.option);
          });
      }

      let matrixStatementStats: MatrixStatementStat[] | undefined;
      if (isMatrixField && matrixCfg) {
        const scaleOrder = matrixCfg.scaleOptions.map((s) => s.toLowerCase());
        matrixStatementStats = Array.from(matrixTallies.values()).map((bucket) => {
          const total = bucket.groomCount + bucket.brideCount;
          const orderedRatings = Array.from(bucket.ratings.entries())
            .sort((a, b) => {
              const ia = scaleOrder.indexOf(a[0]);
              const ib = scaleOrder.indexOf(b[0]);
              if (ia !== -1 && ib !== -1) return ia - ib;
              if (ia !== -1) return -1;
              if (ib !== -1) return 1;
              return a[1].label.localeCompare(b[1].label);
            })
            .map(([, r], idx) => {
              const rTotal = r.groom + r.bride;
              return {
                label: r.label,
                groomCount: r.groom,
                brideCount: r.bride,
                totalCount: rTotal,
                pct: total > 0 ? Math.round((rTotal / total) * 100) : 0,
                color: getMatrixScaleColor(r.label, idx),
              };
            });

          return {
            statement: bucket.statement,
            totalCount: total,
            groomCount: bucket.groomCount,
            brideCount: bucket.brideCount,
            ratings: orderedRatings,
            reasons: bucket.reasons,
          };
        });
      }

      return {
        field,
        totalResponses: groomResponses + brideResponses,
        groomResponses,
        brideResponses,
        optionStats,
        matrixStatementStats,
        barangayOptionStats,
        specificWorkOptionStats,
        religionSpecificOptionStats,
        reportGroupedOptionStats,
        groupedGroomResponses: groupingCfg ? groupedGroomResponses : undefined,
        groupedBrideResponses: groupingCfg ? groupedBrideResponses : undefined,
        groupedTotalResponses: groupingCfg
          ? groupedGroomResponses + groupedBrideResponses
          : undefined,
        totalAvailableOptions,
        truncatedTopCount,
        numericAvg,
        numericMin,
        numericMax,
        matchedCouples,
        resolvedCouples,
        conflictCouples,
        sampleTexts,
      };
    });
  }, [allQuestions, couples, activeMunicipalityName]);

  const groupedQuestionCount = useMemo(
    () => summaries.filter((s) => Boolean(s.field.reportGrouping?.enabled)).length,
    [summaries]
  );

  const isQuestionInReportSummary = (s: QuestionSummary): boolean => {
    if (!s.field.reportGrouping?.enabled || !s.reportGroupedOptionStats) return false;
    const override = reportViewOverrides[s.field.id];
    return override ? override === 'summary' : globalReportMode === 'summary';
  };

  const getEffectiveTotal = (s: QuestionSummary): number =>
    isQuestionInReportSummary(s)
      ? s.groupedTotalResponses ?? s.totalResponses
      : s.totalResponses;

  const baseVisibleSummaries = useMemo(() => {
    return summaries.filter((s) =>
      onlyAnsweredQuestions ? getEffectiveTotal(s) > 0 : true
    );
  }, [summaries, onlyAnsweredQuestions, globalReportMode, reportViewOverrides]);

  const answeredCount = useMemo(
    () => summaries.filter((s) => getEffectiveTotal(s) > 0).length,
    [summaries, globalReportMode, reportViewOverrides]
  );

  const stageCounts = useMemo(() => {
    let part1 = 0;
    let part2 = 0;
    for (const s of baseVisibleSummaries) {
      if ((s.field.stage || 'part1_pre_intake') === 'part2_office_exam') part2 += 1;
      else part1 += 1;
    }
    return { part1, part2 };
  }, [baseVisibleSummaries]);

  const availableCategories = useMemo(() => {
    const countsByCat = new Map<QuestionCategory, number>();
    for (const s of baseVisibleSummaries) {
      const stage = s.field.stage || 'part1_pre_intake';
      if (selectedStage !== 'all' && stage !== selectedStage) continue;
      countsByCat.set(s.field.category, (countsByCat.get(s.field.category) || 0) + 1);
    }
    return CATEGORIES.filter(
      (cat) => cat === 'All' || (countsByCat.get(cat) || 0) > 0
    ).map((cat) => ({
      category: cat,
      count:
        cat === 'All'
          ? Array.from(countsByCat.values()).reduce((a, b) => a + b, 0)
          : countsByCat.get(cat) || 0,
    }));
  }, [baseVisibleSummaries, selectedStage]);

  const selectableQuestions = useMemo(() => {
    return baseVisibleSummaries.filter((s) => {
      const stage = s.field.stage || 'part1_pre_intake';
      if (selectedStage !== 'all' && stage !== selectedStage) return false;
      if (selectedCategory !== 'All' && s.field.category !== selectedCategory) return false;
      return true;
    });
  }, [baseVisibleSummaries, selectedStage, selectedCategory]);

  // Keep stage/category/question filters valid when switching map scopes or toggling answered-only
  useEffect(() => {
    if (selectedStage === 'part1_pre_intake' && stageCounts.part1 === 0 && stageCounts.part2 > 0) {
      setSelectedStage('all');
    } else if (
      selectedStage === 'part2_office_exam' &&
      stageCounts.part2 === 0 &&
      stageCounts.part1 > 0
    ) {
      setSelectedStage('all');
    }
  }, [selectedStage, stageCounts.part1, stageCounts.part2]);

  useEffect(() => {
    if (
      selectedCategory !== 'All' &&
      !availableCategories.some((c) => c.category === selectedCategory)
    ) {
      setSelectedCategory('All');
    }
  }, [selectedCategory, availableCategories]);

  useEffect(() => {
    if (
      selectedQuestionId !== 'all' &&
      !selectableQuestions.some((q) => q.field.id === selectedQuestionId)
    ) {
      setSelectedQuestionId('all');
    }
  }, [selectedQuestionId, selectableQuestions]);

  const filteredSummaries = useMemo(() => {
    return selectableQuestions.filter((s) =>
      selectedQuestionId === 'all' ? true : s.field.id === selectedQuestionId
    );
  }, [selectableQuestions, selectedQuestionId]);

  const { part1DisplaySummaries, part2DisplaySummaries } = useMemo(() => {
    const p1: QuestionSummary[] = [];
    const p2Raw: QuestionSummary[] = [];
    for (const item of filteredSummaries) {
      if (item.field.stage === 'part2_office_exam') {
        p2Raw.push(item);
      } else {
        p1.push(item);
      }
    }

    if (part2LayoutOrder === 'form' || p2Raw.length <= 2) {
      return { part1DisplaySummaries: p1, part2DisplaySummaries: p2Raw };
    }

    // Measure each Part 2 card's exact sub-question/option count + visual height weight
    // so identical-count cards always pair side-by-side in the 2-column grid,
    // and any leftover singletons pair with their closest-height neighbor.
    type MeasuredPart2 = {
      item: QuestionSummary;
      groupKey: string;
      visualWeight: number;
      originalIdx: number;
    };

    const measured: MeasuredPart2[] = p2Raw.map((item, originalIdx) => {
      const isMatrix = item.field.type === 'likert_matrix';
      if (isMatrix) {
        const stmtCount =
          item.matrixStatementStats && item.matrixStatementStats.length > 0
            ? item.matrixStatementStats.length
            : getMatrixConfig(item.field).statements.length || 1;
        const visualWeight = stmtCount === 1 ? 2.5 : 2 + stmtCount * 1.45;
        return {
          item,
          groupKey: `matrix:${stmtCount}`,
          visualWeight,
          originalIdx,
        };
      }

      const hasReportGrouping = Boolean(
        item.field.reportGrouping?.enabled && item.reportGroupedOptionStats
      );
      const showingSummary =
        hasReportGrouping &&
        (reportViewOverrides[item.field.id] || globalReportMode) === 'summary';
      const displayedOpts = showingSummary
        ? item.reportGroupedOptionStats || []
        : item.optionStats;
      const optCount = displayedOpts.length;
      const defaultMode = showingSummary
        ? optCount >= 2 && optCount <= 5
          ? 'donut'
          : 'horizontal_bar'
        : getDefaultChartMode(item.field, optCount);
      const canToggle =
        (showingSummary ||
          (item.field.type !== 'scale_1_5' &&
            item.field.type !== 'number' &&
            item.field.type !== 'date')) &&
        optCount >= 2 &&
        optCount <= 8;
      const activeMode =
        canToggle && chartOverrides[item.field.id]
          ? chartOverrides[item.field.id]
          : defaultMode;

      const visualWeight =
        optCount === 0
          ? item.numericAvg !== undefined
            ? 2.2
            : 1.8
          : activeMode === 'donut'
          ? 2.8 + Math.min(optCount, 6) * 0.25
          : activeMode === 'vertical_bar'
          ? 3.2
          : 1.6 + optCount * 0.85;

      const modeTag =
        optCount === 0
          ? item.numericAvg !== undefined
            ? 'numeric'
            : 'text'
          : activeMode;

      return {
        item,
        groupKey: `${modeTag}:${optCount}`,
        visualWeight,
        originalIdx,
      };
    });

    // Step 1: Group by exact (kind/mode + item count) and emit full side-by-side pairs
    const groups = new Map<string, MeasuredPart2[]>();
    for (const m of measured) {
      const list = groups.get(m.groupKey) || [];
      list.push(m);
      groups.set(m.groupKey, list);
    }

    const pairs: Array<{ items: MeasuredPart2[]; avgWeight: number; firstIdx: number }> = [];
    const leftovers: MeasuredPart2[] = [];

    for (const list of groups.values()) {
      for (let i = 0; i + 1 < list.length; i += 2) {
        const a = list[i];
        const b = list[i + 1];
        pairs.push({
          items: [a, b],
          avgWeight: (a.visualWeight + b.visualWeight) / 2,
          firstIdx: Math.min(a.originalIdx, b.originalIdx),
        });
      }
      if (list.length % 2 === 1) {
        leftovers.push(list[list.length - 1]);
      }
    }

    // Step 2: Pair any unpaired cards strictly with their closest-height neighbor
    leftovers.sort(
      (a, b) => a.visualWeight - b.visualWeight || a.originalIdx - b.originalIdx
    );
    let finalOdd: MeasuredPart2 | null = null;
    for (let i = 0; i < leftovers.length; i += 2) {
      if (i + 1 < leftovers.length) {
        const a = leftovers[i];
        const b = leftovers[i + 1];
        pairs.push({
          items: [a, b],
          avgWeight: (a.visualWeight + b.visualWeight) / 2,
          firstIdx: Math.min(a.originalIdx, b.originalIdx),
        });
      } else {
        finalOdd = leftovers[i];
      }
    }

    // Step 3: Order pairs from compact to taller so rows flow with balanced symmetry
    pairs.sort((a, b) => a.avgWeight - b.avgWeight || a.firstIdx - b.firstIdx);

    const balanced: QuestionSummary[] = [];
    for (const pair of pairs) {
      for (const m of pair.items) balanced.push(m.item);
    }
    if (finalOdd) balanced.push(finalOdd.item);

    return { part1DisplaySummaries: p1, part2DisplaySummaries: balanced };
  }, [filteredSummaries, part2LayoutOrder, reportViewOverrides, globalReportMode, chartOverrides]);

  const handleGenerateCsvReport = () => {
    const headers = [
      'Scope',
      'Stage',
      'Category',
      'Question',
      'View Mode',
      'Total Partner Answers',
      'Groom Answers',
      'Bride Answers',
      'Chosen Answer / Summary',
      'Choice Audience',
      'Option Groom Count',
      'Option Bride Count',
      'Option Total',
      'Option Share (%)',
      'Numeric Avg',
    ];

    const escapeCsv = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows: string[] = [headers.map(escapeCsv).join(',')];

    for (const s of filteredSummaries) {
      const stageLabel =
        s.field.stage === 'part2_office_exam' ? 'Part 2 In-Office' : 'Part 1 Intake';
      const isAddress = s.field.type === 'address_ph_foreign';
      const isOccupation = s.field.type === 'occupation_sector';
      const isReligion = s.field.type === 'religion_group';
      const showingSummary = isQuestionInReportSummary(s);
      const activeAddrGrouping =
        addressViewOverrides[s.field.id] || (activeMunicipalityName ? 'barangay' : 'municipality');
      const activeOccGrouping = occupationViewOverrides[s.field.id] || 'sector';
      const activeRelGrouping = religionViewOverrides[s.field.id] || 'group';
      const exportStats = showingSummary
        ? s.reportGroupedOptionStats || []
        : isAddress && activeAddrGrouping === 'barangay' && s.barangayOptionStats
        ? s.barangayOptionStats
        : isOccupation && activeOccGrouping === 'specific' && s.specificWorkOptionStats
        ? s.specificWorkOptionStats
        : isReligion && activeRelGrouping === 'specific' && s.religionSpecificOptionStats
        ? s.religionSpecificOptionStats
        : s.optionStats;

      const viewModeLabel = showingSummary
        ? 'Report Summary'
        : isAddress
        ? activeAddrGrouping === 'barangay'
          ? 'Barangay'
          : 'Municipality / City'
        : isOccupation
        ? activeOccGrouping === 'specific'
          ? 'Specific Job Title'
          : 'Employment Sector'
        : isReligion
        ? activeRelGrouping === 'specific'
          ? 'Specific Denomination / Faith'
          : 'Religion Group'
        : 'Detailed';

      const exportTotal = showingSummary
        ? s.groupedTotalResponses ?? s.totalResponses
        : s.totalResponses;
      const exportGroom = showingSummary
        ? s.groupedGroomResponses ?? s.groomResponses
        : s.groomResponses;
      const exportBride = showingSummary
        ? s.groupedBrideResponses ?? s.brideResponses
        : s.brideResponses;

      if (s.field.type === 'likert_matrix' && s.matrixStatementStats && s.matrixStatementStats.length > 0) {
        const matrixAudience =
          s.field.audience === 'groom_only'
            ? 'Groom Only'
            : s.field.audience === 'bride_only'
            ? 'Bride Only'
            : 'Both';
        for (const stmtStat of s.matrixStatementStats) {
          for (const r of stmtStat.ratings) {
            rows.push(
              [
                scopeLabel,
                stageLabel,
                s.field.category,
                s.field.label,
                'Statement Rating Grid',
                exportTotal,
                exportGroom,
                exportBride,
                `${stmtStat.statement} — ${r.label}`,
                matrixAudience,
                r.groomCount,
                r.brideCount,
                r.totalCount,
                `${r.pct}%`,
                '',
              ]
                .map(escapeCsv)
                .join(',')
            );
          }
        }
      } else if (exportStats.length > 0) {
        for (const opt of exportStats) {
          const audienceLabel =
            !showingSummary && opt.audience === 'groom_only'
              ? 'Groom Only'
              : !showingSummary && opt.audience === 'bride_only'
              ? 'Bride Only'
              : s.field.audience === 'groom_only'
              ? 'Groom Only'
              : s.field.audience === 'bride_only'
              ? 'Bride Only'
              : 'Both';
          rows.push(
            [
              scopeLabel,
              stageLabel,
              s.field.category,
              s.field.label,
              viewModeLabel,
              exportTotal,
              exportGroom,
              exportBride,
              opt.option,
              audienceLabel,
              opt.groomCount,
              opt.brideCount,
              opt.totalCount,
              `${opt.pct}%`,
              s.numericAvg ?? '',
            ]
              .map(escapeCsv)
              .join(',')
          );
        }
      } else {
        const fallbackAudience =
          s.field.audience === 'groom_only'
            ? 'Groom Only'
            : s.field.audience === 'bride_only'
            ? 'Bride Only'
            : 'Both';
        rows.push(
          [
            scopeLabel,
            stageLabel,
            s.field.category,
            s.field.label,
            viewModeLabel,
            exportTotal,
            exportGroom,
            exportBride,
            s.numericAvg !== undefined
              ? `Avg ${s.numericAvg} (Min ${s.numericMin}, Max ${s.numericMax})`
              : `${exportTotal} text responses recorded`,
            fallbackAudience,
            exportGroom,
            exportBride,
            exportTotal,
            exportTotal > 0 ? '100%' : '0%',
            s.numericAvg ?? '',
          ]
            .map(escapeCsv)
            .join(',')
        );
      }
    }

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iupod-${
      groupedQuestionCount > 0 && globalReportMode === 'summary'
        ? 'report-summary'
        : 'question-statistics'
    }-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5"
    >
      {/* Header + Export CSV */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-teal-600" />
            <span>Question-by-Question Answer Charts</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {answeredCount > 0
              ? `${answeredCount} of ${allQuestions.length} dashboard-enabled Part 1 & Part 2 questions have recorded answers in ${scopeLabel} (managed via Form Builder · PII auto-hidden).`
              : `No answers recorded yet for dashboard-enabled Part 1 & Part 2 questions in ${scopeLabel}.`}
          </p>
        </div>

        {answeredCount > 0 && (
          <div className="no-print flex flex-wrap items-center gap-2 self-start md:self-auto shrink-0">
            {groupedQuestionCount > 0 && (
              <div className="inline-flex items-center rounded-lg border border-teal-200 bg-teal-50/70 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setGlobalReportMode('summary');
                    setReportViewOverrides({});
                  }}
                  title="Apply your Form Builder Report Grouping rules across all configured questions"
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    globalReportMode === 'summary'
                      ? 'bg-teal-700 text-white shadow-xs'
                      : 'text-teal-900 hover:bg-teal-100/70'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Report Summary ({groupedQuestionCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGlobalReportMode('detailed');
                    setReportViewOverrides({});
                  }}
                  title="View exact detailed answers for all questions"
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    globalReportMode === 'detailed'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white/70'
                  }`}
                >
                  Detailed
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerateCsvReport}
              disabled={filteredSummaries.length === 0}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {groupedQuestionCount > 0 && globalReportMode === 'summary'
                  ? 'Export Report Summary (CSV)'
                  : 'Export Chosen Answers (CSV)'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Data-Adaptive Filters (shown only when there are questions to filter) */}
      {(answeredCount > 0 || !onlyAnsweredQuestions) && (
        <div className="no-print flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Filter className="w-3.5 h-3.5" />
            <span>Filter:</span>
          </div>

          {/* Stage Filter Pills (Part 1 & Part 2 Dashboard-Enabled Questions) */}
          {(stageCounts.part1 > 0 || stageCounts.part2 > 0) && (
            <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
              {(
                [
                  { id: 'all', label: `All (${stageCounts.part1 + stageCounts.part2})` },
                  { id: 'part1_pre_intake', label: `Part 1 (${stageCounts.part1})` },
                  { id: 'part2_office_exam', label: `Part 2 (${stageCounts.part2})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSelectedStage(tab.id);
                    setSelectedQuestionId('all');
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    selectedStage === tab.id
                      ? tab.id === 'part2_office_exam'
                        ? 'bg-sky-700 text-white shadow-2xs'
                        : 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {availableCategories.length > 2 && (
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value as 'All' | QuestionCategory);
                setSelectedQuestionId('all');
              }}
              aria-label="Filter by question category"
              className="text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
            >
              {availableCategories.map(({ category, count }) => (
                <option key={category} value={category}>
                  {category === 'All' ? `All Categories (${count})` : `${category} (${count})`}
                </option>
              ))}
            </select>
          )}

          {selectableQuestions.length > 1 && (
            <select
              value={selectedQuestionId}
              onChange={(e) => setSelectedQuestionId(e.target.value)}
              aria-label="Focus specific question"
              className="text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 max-w-[280px] truncate"
            >
              <option value="all">
                All Matching Questions ({selectableQuestions.length})
              </option>
              {selectableQuestions.map((s) => (
                <option key={s.field.id} value={s.field.id}>
                  {s.field.label}
                </option>
              ))}
            </select>
          )}

          {part2DisplaySummaries.length >= 2 && (
            <div
              className="inline-flex items-center gap-0.5 p-0.5 bg-sky-50 border border-sky-200 rounded-lg"
              role="group"
              aria-label="Part 2 card layout order"
            >
              <button
                type="button"
                onClick={() => setPart2LayoutOrder('balanced')}
                title="Pair Part 2 questions with the same number of statements/options side-by-side"
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  part2LayoutOrder === 'balanced'
                    ? 'bg-sky-700 text-white shadow-2xs'
                    : 'text-sky-900 hover:bg-sky-100/70'
                }`}
              >
                Part 2: Balanced Pairs
              </button>
              <button
                type="button"
                onClick={() => setPart2LayoutOrder('form')}
                title="Display Part 2 questions in their original Form Builder order"
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  part2LayoutOrder === 'form'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-sky-900 hover:bg-sky-100/70'
                }`}
              >
                Form Order
              </button>
            </div>
          )}

          {allQuestions.length > answeredCount && (
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 ml-auto cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyAnsweredQuestions}
                onChange={(e) => setOnlyAnsweredQuestions(e.target.checked)}
                className="rounded border-slate-300 accent-slate-900 cursor-pointer"
              />
              <span>Answered only ({answeredCount}/{allQuestions.length})</span>
            </label>
          )}
        </div>
      )}

      {/* Question Charts Grid */}
      {filteredSummaries.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-2">
          <FileSpreadsheet className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-xs font-semibold text-slate-700">
            {answeredCount === 0
              ? `No recorded answers yet in ${scopeLabel}.`
              : 'No form questions match this filter.'}
          </p>
          <p className="text-[11px] text-slate-500">
            Charts automatically populate here for each Form Builder question once couples submit answers.
          </p>
          {answeredCount === 0 && onlyAnsweredQuestions && allQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => setOnlyAnsweredQuestions(false)}
              className="no-print mt-1 inline-flex items-center px-3 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Preview all {allQuestions.length} configured form questions
            </button>
          )}
        </div>
      ) : (() => {
        const renderQuestionCard = (item: QuestionSummary) => {
            const isPart2 = item.field.stage === 'part2_office_exam';
            const isAddressField = item.field.type === 'address_ph_foreign';
            const isOccupationField = item.field.type === 'occupation_sector';
            const isReligionField = item.field.type === 'religion_group';
            const hasReportGrouping = Boolean(
              item.field.reportGrouping?.enabled && item.reportGroupedOptionStats
            );
            const showingReportSummary = isQuestionInReportSummary(item);
            const activeAddressGrouping =
              addressViewOverrides[item.field.id] ||
              (activeMunicipalityName ? 'barangay' : 'municipality');
            const activeOccupationGrouping = occupationViewOverrides[item.field.id] || 'sector';
            const activeReligionGrouping = religionViewOverrides[item.field.id] || 'group';
            const displayedOptionStats = showingReportSummary
              ? item.reportGroupedOptionStats || []
              : isAddressField &&
                activeAddressGrouping === 'barangay' &&
                item.barangayOptionStats
              ? item.barangayOptionStats
              : isOccupationField &&
                activeOccupationGrouping === 'specific' &&
                item.specificWorkOptionStats
              ? item.specificWorkOptionStats
              : isReligionField &&
                activeReligionGrouping === 'specific' &&
                item.religionSpecificOptionStats
              ? item.religionSpecificOptionStats
              : item.optionStats;

            const displayedTotalResponses = showingReportSummary
              ? item.groupedTotalResponses ?? item.totalResponses
              : item.totalResponses;

            const defaultMode = showingReportSummary
              ? displayedOptionStats.length >= 2 && displayedOptionStats.length <= 5
                ? 'donut'
                : 'horizontal_bar'
              : getDefaultChartMode(item.field, displayedOptionStats.length);
            const canToggleChart =
              (showingReportSummary ||
                (item.field.type !== 'scale_1_5' &&
                  item.field.type !== 'number' &&
                  item.field.type !== 'date')) &&
              displayedOptionStats.length >= 2 &&
              displayedOptionStats.length <= 8;
            const activeMode =
              canToggleChart && chartOverrides[item.field.id]
                ? chartOverrides[item.field.id]
                : defaultMode;

            const hasHiddenUnchosen =
              !showingReportSummary &&
              !isAddressField &&
              !isOccupationField &&
              !isReligionField &&
              item.totalAvailableOptions > displayedOptionStats.length &&
              displayedOptionStats.length > 0;

            const hasExclusiveChoices = hasExclusiveChoiceOptions(item.field);

            return (
              <div
                key={item.field.id}
                className="chart-print-card p-4 rounded-xl border border-slate-200 bg-white space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  {/* Question Header */}
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-slate-500">
                        {isPart2 ? 'Part 2 In-Office' : 'Part 1 Intake'} · {item.field.category} ·{' '}
                        <span className="font-mono-tabular font-semibold text-slate-700">
                          {displayedTotalResponses}{' '}
                          {displayedTotalResponses === 1 ? 'answer' : 'answers'}
                        </span>
                        {item.field.type === 'likert_matrix' &&
                          item.matrixStatementStats &&
                          item.matrixStatementStats.length > 1 && (
                            <span className="font-mono-tabular text-sky-700 font-semibold">
                              {' '}
                              · {item.matrixStatementStats.length} items
                            </span>
                          )}
                        {displayedTotalResponses > 0 && hasExclusiveChoices && !showingReportSummary && (
                          <span className="font-mono-tabular text-slate-600">
                            {' '}
                            · Groom {item.groomResponses} / Bride {item.brideResponses}
                          </span>
                        )}
                        {hasExclusiveChoices && !showingReportSummary && (
                          <span className="text-slate-600"> · Partner-specific choices</span>
                        )}
                        {showingReportSummary && displayedTotalResponses > 0 && (
                          <span className="text-teal-700 font-semibold"> · Report Summary</span>
                        )}
                        {!showingReportSummary && isAddressField && item.totalResponses > 0 && (
                          <span>
                            {' '}
                            ·{' '}
                            {activeAddressGrouping === 'barangay'
                              ? activeMunicipalityName
                                ? `Barangays (${activeMunicipalityName})`
                                : 'By Barangay / District'
                              : 'By Municipality / City'}
                          </span>
                        )}
                        {!showingReportSummary && isOccupationField && item.totalResponses > 0 && (
                          <span>
                            {' '}
                            ·{' '}
                            {activeOccupationGrouping === 'specific'
                              ? 'By Specific Job Title'
                              : 'By Employment Sector'}
                          </span>
                        )}
                        {!showingReportSummary && isReligionField && item.totalResponses > 0 && (
                          <span>
                            {' '}
                            ·{' '}
                            {activeReligionGrouping === 'specific'
                              ? 'By Specific Denomination / Faith'
                              : 'By Religion Group'}
                          </span>
                        )}
                        {hasHiddenUnchosen && (
                          <span>
                            {' '}
                            · {displayedOptionStats.length} of {item.totalAvailableOptions} chosen
                          </span>
                        )}
                        {!showingReportSummary && item.truncatedTopCount && (
                          <span> · Top 10 of {item.truncatedTopCount} unique</span>
                        )}
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 mt-1 leading-snug">
                        {getSingleMatrixQuestionInfo(item.field).combinedLabel}
                      </h3>
                    </div>

                    <div className="no-print flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                      {hasReportGrouping && displayedTotalResponses > 0 && (
                        <div className="inline-flex items-center rounded-lg border border-teal-200 bg-teal-50/70 p-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setReportViewOverrides((prev) => ({
                                ...prev,
                                [item.field.id]: 'summary',
                              }))
                            }
                            title="Show Report Grouping Summary"
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              showingReportSummary
                                ? 'bg-teal-700 text-white'
                                : 'text-teal-900 hover:bg-teal-100/70'
                            }`}
                          >
                            <Layers className="w-3 h-3" />
                            <span>Summary</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReportViewOverrides((prev) => ({
                                ...prev,
                                [item.field.id]: 'detailed',
                              }))
                            }
                            title="Show Detailed Answers"
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                              !showingReportSummary
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Detailed
                          </button>
                        </div>
                      )}

                      {!showingReportSummary && isAddressField && item.totalResponses > 0 && (
                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setAddressViewOverrides((prev) => ({
                                ...prev,
                                [item.field.id]: 'municipality',
                              }))
                            }
                            title="Group by Municipality, City, Province, or Foreign"
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              activeAddressGrouping === 'municipality'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <MapPin className="w-3 h-3" />
                            <span>Muni/City</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAddressViewOverrides((prev) => ({
                                ...prev,
                                [item.field.id]: 'barangay',
                              }))
                            }
                            title="Group by Barangay or Iloilo City District"
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              activeAddressGrouping === 'barangay'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <span>Barangay</span>
                          </button>
                        </div>
                      )}

                      {!showingReportSummary && isOccupationField && item.totalResponses > 0 && (
                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setOccupationViewOverrides((prev) => ({
                                ...prev,
                                [item.field.id]: 'sector',
                              }))
                            }
                            title="Group by Employment Sector"
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              activeOccupationGrouping === 'sector'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <Briefcase className="w-3 h-3" />
                            <span>Sector</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setOccupationViewOverrides((prev) => ({
                                ...prev,
                                [item.field.id]: 'specific',
                              }))
                            }
                            title="Group by Specific Job Title / Line of Work"
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              activeOccupationGrouping === 'specific'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <span>Job Title</span>
                          </button>
                        </div>
                      )}

                      {!showingReportSummary && isReligionField && item.totalResponses > 0 && (
                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setReligionViewOverrides((prev) => ({
                                ...prev,
                                [item.field.id]: 'group',
                              }))
                            }
                            title="Group by Religion Compilation Category"
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              activeReligionGrouping === 'group'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <HeartHandshake className="w-3 h-3" />
                            <span>Religion</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReligionViewOverrides((prev) => ({
                                ...prev,
                                [item.field.id]: 'specific',
                              }))
                            }
                            title="Group by Specific Denomination or Faith"
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              activeReligionGrouping === 'specific'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <span>Specific</span>
                          </button>
                        </div>
                      )}

                      {canToggleChart && (
                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setChartOverrides((prev) => ({ ...prev, [item.field.id]: 'donut' }))
                            }
                            title="Show as Donut Chart"
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              activeMode === 'donut'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <PieChart className="w-3 h-3" />
                            <span>Pie</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setChartOverrides((prev) => ({
                                ...prev,
                                [item.field.id]: 'horizontal_bar',
                              }))
                            }
                            title="Show as Bar Chart"
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              activeMode === 'horizontal_bar'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <BarChart2 className="w-3 h-3" />
                            <span>Bar</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Chart Visualization */}
                  {item.field.type === 'likert_matrix' &&
                  item.matrixStatementStats &&
                  item.matrixStatementStats.length > 0 ? (
                    item.totalResponses === 0 ? (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                        No ratings recorded yet for these statements.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {/* Scale color legend */}
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
                          {(item.matrixStatementStats[0]?.ratings || []).map((r) => (
                            <span key={r.label} className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-[3px] inline-block"
                                style={{ backgroundColor: r.color }}
                              />
                              <span>{r.label}</span>
                            </span>
                          ))}
                        </div>

                        <div className="divide-y divide-slate-100">
                          {item.matrixStatementStats.map((stmtStat, sIdx) => {
                            const reasonKey = `${item.field.id}::${stmtStat.statement}`;
                            const isReasonsOpen = Boolean(expandedMatrixReasons[reasonKey]);
                            const isSingleStatement = item.matrixStatementStats!.length === 1;
                            return (
                              <div
                                key={`${sIdx}_${stmtStat.statement}`}
                                className={sIdx > 0 ? 'pt-3 mt-3 space-y-1.5' : 'space-y-1.5'}
                              >
                                {isSingleStatement ? (
                                  <div className="flex items-center justify-end text-xs">
                                    <span className="font-mono-tabular text-[11px] text-slate-500">
                                      {stmtStat.totalCount} rated
                                    </span>
                                  </div>
                                ) : (
                                  <div className="flex items-baseline justify-between gap-2 text-xs">
                                    <span className="font-semibold text-slate-800 leading-snug">
                                      <span className="font-mono-tabular text-slate-400 mr-1.5">
                                        {sIdx + 1}.
                                      </span>
                                      {stmtStat.statement}
                                    </span>
                                    <span className="font-mono-tabular text-[11px] text-slate-500 shrink-0">
                                      {stmtStat.totalCount} rated
                                    </span>
                                  </div>
                                )}

                                {/* Stacked distribution bar */}
                                <div
                                  className="h-2.5 rounded-md overflow-hidden flex"
                                  style={{ backgroundColor: 'var(--chart-track, #E2E8F0)' }}
                                >
                                  {stmtStat.totalCount > 0 &&
                                    stmtStat.ratings
                                      .filter((r) => r.totalCount > 0)
                                      .map((r) => (
                                        <div
                                          key={r.label}
                                          title={`${r.label}: ${r.totalCount} (${r.pct}%)`}
                                          className="h-full transition-all duration-300"
                                          style={{
                                            width: `${(r.totalCount / stmtStat.totalCount) * 100}%`,
                                            backgroundColor: r.color,
                                          }}
                                        />
                                      ))}
                                </div>

                                {/* Rating counts with Groom & Bride breakdown */}
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-tabular text-slate-600">
                                  {stmtStat.ratings.map((r) => (
                                    <span key={r.label}>
                                      <strong className="text-slate-900">{r.label}:</strong>{' '}
                                      {r.totalCount} ({r.pct}% · G:{r.groomCount} B:{r.brideCount})
                                    </span>
                                  ))}
                                </div>

                                {stmtStat.reasons.length > 0 && (
                                  <div className="pt-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedMatrixReasons((prev) => ({
                                          ...prev,
                                          [reasonKey]: !prev[reasonKey],
                                        }))
                                      }
                                      className="text-[11px] font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
                                    >
                                      {isReasonsOpen
                                        ? 'Hide written reasons'
                                        : `View ${stmtStat.reasons.length} written ${
                                            stmtStat.reasons.length === 1 ? 'reason' : 'reasons'
                                          }`}
                                    </button>
                                    {isReasonsOpen && (
                                      <div className="mt-1.5 rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1 text-[11px] text-slate-600">
                                        {stmtStat.reasons.slice(0, 8).map((itemReason, rIdx) => (
                                          <p key={rIdx} className="leading-snug">
                                            <span className="font-semibold text-slate-800">
                                              {itemReason.who} ({itemReason.rating}):
                                            </span>{' '}
                                            &ldquo;{itemReason.reason}&rdquo;
                                          </p>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )
                  ) : displayedOptionStats.length > 0 ? (
                    activeMode === 'vertical_bar' ? (
                      <div className="space-y-2.5">
                        {item.numericAvg !== undefined && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                            <span>
                              {item.field.type === 'scale_1_5'
                                ? 'Chosen ratings (1–5 scale)'
                                : `Min ${item.numericMin} · Max ${item.numericMax}`}
                            </span>
                            <span className="font-mono-tabular font-bold text-slate-900">
                              Avg {item.numericAvg}
                              {item.field.type === 'scale_1_5' ? ' / 5' : ''}
                            </span>
                          </div>
                        )}
                        <PunchyVerticalBarChart
                          height={185}
                          data={displayedOptionStats.map((opt, idx) => ({
                            label: opt.option,
                            shortLabel:
                              item.field.type === 'scale_1_5' ? `${opt.option} ★` : opt.option,
                            value: opt.totalCount,
                            color:
                              item.field.type === 'scale_1_5'
                                ? RATING_SCALE_COLORS[opt.option] || PUNCHY_PALETTE[0]
                                : PUNCHY_PALETTE[idx % PUNCHY_PALETTE.length],
                            sublabel: `G:${opt.groomCount} B:${opt.brideCount}`,
                          }))}
                        />
                      </div>
                    ) : activeMode === 'donut' ? (
                      <PunchyDonutChart
                        size={164}
                        centerLabel={displayedTotalResponses === 1 ? 'Response' : 'Responses'}
                        centerValue={displayedTotalResponses}
                        data={displayedOptionStats.map((opt, idx) => ({
                          label: opt.option,
                          labelSuffix:
                            !showingReportSummary && opt.audience === 'groom_only'
                              ? 'Groom only'
                              : !showingReportSummary && opt.audience === 'bride_only'
                              ? 'Bride only'
                              : undefined,
                          labelSuffixTone:
                            opt.audience === 'groom_only'
                              ? 'groom'
                              : opt.audience === 'bride_only'
                              ? 'bride'
                              : undefined,
                          value: opt.totalCount,
                          color:
                            item.field.type === 'yes_no'
                              ? opt.option.toLowerCase() === 'yes'
                                ? 'var(--chart-c1, #0D9488)'
                                : 'var(--chart-c4, #E11D48)'
                              : PUNCHY_PALETTE[idx % PUNCHY_PALETTE.length],
                          sublabel: `Groom: ${opt.groomCount} · Bride: ${opt.brideCount}`,
                        }))}
                      />
                    ) : (
                      <PunchyHorizontalBarChart
                        useSplitColors={true}
                        primaryLabel="Groom"
                        secondaryLabel="Bride"
                        primaryColor="var(--chart-groom, #2563EB)"
                        secondaryColor="var(--chart-bride, #EC4899)"
                        data={displayedOptionStats.map((opt, idx) => ({
                          label: opt.option,
                          labelSuffix:
                            !showingReportSummary && opt.audience === 'groom_only'
                              ? 'Groom only'
                              : !showingReportSummary && opt.audience === 'bride_only'
                              ? 'Bride only'
                              : undefined,
                          labelSuffixTone:
                            opt.audience === 'groom_only'
                              ? 'groom'
                              : opt.audience === 'bride_only'
                              ? 'bride'
                              : undefined,
                          primaryValue: opt.groomCount,
                          secondaryValue: opt.brideCount,
                          totalValue: opt.totalCount,
                          pct: opt.pct,
                          metaText: `Groom: ${opt.groomCount} · Bride: ${opt.brideCount}`,
                          color: PUNCHY_PALETTE[idx % PUNCHY_PALETTE.length],
                        }))}
                      />
                    )
                  ) : item.numericAvg !== undefined ? (
                    <div className="grid grid-cols-3 gap-2.5 pt-1 text-center text-xs">
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <p className="text-[11px] text-slate-500">Average</p>
                        <p className="font-mono-tabular font-extrabold text-teal-700 text-base mt-0.5">
                          {item.numericAvg}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <p className="text-[11px] text-slate-500">Minimum</p>
                        <p className="font-mono-tabular font-extrabold text-blue-700 text-base mt-0.5">
                          {item.numericMin}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <p className="text-[11px] text-slate-500">Maximum</p>
                        <p className="font-mono-tabular font-extrabold text-orange-600 text-base mt-0.5">
                          {item.numericMax}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                      {item.totalResponses === 0 ? (
                        <span>No chosen answers recorded yet for this question.</span>
                      ) : (
                        <div className="space-y-1.5">
                          <p>
                            Recorded{' '}
                            <strong className="font-mono-tabular text-slate-900">
                              {item.groomResponses}
                            </strong>{' '}
                            Groom &amp;{' '}
                            <strong className="font-mono-tabular text-slate-900">
                              {item.brideResponses}
                            </strong>{' '}
                            Bride entries
                          </p>
                          {item.sampleTexts.length > 0 && (
                            <p className="text-[11px] text-slate-500">
                              Recent entries: {item.sampleTexts.slice(0, 2).map((t) => `"${t}"`).join(' · ')}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Partner Alignment Strip (for matched questions) */}
                {item.field.mustMatchPartner && !hasExclusiveChoices && (
                  <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                    <span className="flex items-center gap-1 text-emerald-700 font-semibold font-mono-tabular">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{item.matchedCouples} Matched</span>
                    </span>
                    <span className="flex items-center gap-1 text-blue-700 font-semibold font-mono-tabular">
                      <GitCompare className="w-3.5 h-3.5" />
                      <span>{item.resolvedCouples} Resolved</span>
                    </span>
                    {item.conflictCouples > 0 && (
                      <span className="text-rose-700 font-semibold font-mono-tabular">
                        {item.conflictCouples} Open Conflict
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
        };

        const showBothStageSections =
          part1DisplaySummaries.length > 0 && part2DisplaySummaries.length > 0;

        return (
          <div className="space-y-5">
            {part1DisplaySummaries.length > 0 && (
              <div className="space-y-3">
                {showBothStageSections && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                      Part 1 · Pre-Intake Questions ({part1DisplaySummaries.length})
                    </span>
                    <span className="text-[11px] text-slate-400">Form Builder order</span>
                  </div>
                )}
                <div
                  className={`grid grid-cols-1 ${
                    part1DisplaySummaries.length > 1 ? 'lg:grid-cols-2' : ''
                  } gap-4`}
                >
                  {part1DisplaySummaries.map(renderQuestionCard)}
                </div>
              </div>
            )}

            {part2DisplaySummaries.length > 0 && (
              <div className={showBothStageSections ? 'space-y-3 pt-4 border-t border-slate-200' : 'space-y-3'}>
                {showBothStageSections && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-sky-800 uppercase tracking-wide">
                      Part 2 · In-Office Questions ({part2DisplaySummaries.length})
                    </span>
                    <span className="text-[11px] text-sky-700 font-medium">
                      {part2LayoutOrder === 'balanced'
                        ? 'Paired side-by-side by item count'
                        : 'Form Builder order'}
                    </span>
                  </div>
                )}
                <div
                  className={`grid grid-cols-1 ${
                    part2DisplaySummaries.length > 1 ? 'lg:grid-cols-2' : ''
                  } gap-4`}
                >
                  {part2DisplaySummaries.map(renderQuestionCard)}
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};
