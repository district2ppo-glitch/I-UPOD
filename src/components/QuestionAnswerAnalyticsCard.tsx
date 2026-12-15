import React, { useMemo, useState } from 'react';
import {
  CoupleRecord,
  FormQuestionField,
  FormTemplate,
  QuestionCategory,
} from '../types';
import { evaluatePartnerDiscrepancies, calculateAge } from '../utils/pmocUtils';
import {
  BarChart2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Filter,
  GitCompare,
} from 'lucide-react';

interface QuestionAnswerAnalyticsCardProps {
  couples: CoupleRecord[];
  forms: FormTemplate[];
  activeForm: FormTemplate;
  scopeLabel: string;
}

interface OptionStat {
  option: string;
  groomCount: number;
  brideCount: number;
  totalCount: number;
  pct: number;
}

interface QuestionSummary {
  field: FormQuestionField;
  totalResponses: number;
  groomResponses: number;
  brideResponses: number;
  optionStats: OptionStat[];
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

function extractRawAnswerValues(val: any): string[] {
  if (val === undefined || val === null) return [];
  if (Array.isArray(val)) {
    return val.map((v) => String(v).trim()).filter(Boolean);
  }
  const str = String(val).trim();
  if (!str) return [];
  return [str];
}

export const QuestionAnswerAnalyticsCard: React.FC<QuestionAnswerAnalyticsCardProps> = ({
  couples,
  forms,
  activeForm,
  scopeLabel,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'All' | QuestionCategory>('All');
  const [selectedStage, setSelectedStage] = useState<'all' | 'part1_pre_intake' | 'part2_office_exam'>('all');
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>('all');

  // Collect all unique questions across relevant forms (preserving activeForm order first)
  const allQuestions = useMemo(() => {
    const map = new Map<string, FormQuestionField>();
    for (const f of activeForm.fields) {
      map.set(f.id, f);
    }
    for (const tmpl of forms) {
      for (const f of tmpl.fields) {
        if (!map.has(f.id)) {
          map.set(f.id, f);
        }
      }
    }
    return Array.from(map.values());
  }, [activeForm, forms]);

  // Compute live statistics per question from couple answers (Part 1 & Part 2)
  const summaries: QuestionSummary[] = useMemo(() => {
    return allQuestions.map((field) => {
      const stage = field.stage || 'part1_pre_intake';
      const counts = new Map<string, { groom: number; bride: number }>();
      const numericValues: number[] = [];
      const sampleTexts: string[] = [];

      // Pre-seed options so zero counts remain visible for choice/scale questions
      if (field.options && field.options.length > 0) {
        for (const opt of field.options) {
          counts.set(opt, { groom: 0, bride: 0 });
        }
      } else if (field.type === 'yes_no') {
        counts.set('Yes', { groom: 0, bride: 0 });
        counts.set('No', { groom: 0, bride: 0 });
      } else if (field.type === 'scale_1_5') {
        ['1', '2', '3', '4', '5'].forEach((n) => counts.set(n, { groom: 0, bride: 0 }));
      }

      let groomResponses = 0;
      let brideResponses = 0;
      let matchedCouples = 0;
      let resolvedCouples = 0;
      let conflictCouples = 0;

      for (const cp of couples) {
        const gBag =
          stage === 'part2_office_exam'
            ? cp.intake.part2GroomAnswers || {}
            : cp.intake.groomAnswers || {};
        const bBag =
          stage === 'part2_office_exam'
            ? cp.intake.part2BrideAnswers || {}
            : cp.intake.brideAnswers || {};

        const gRaw = gBag[field.id];
        const bRaw = bBag[field.id];

        const gVals = extractRawAnswerValues(gRaw);
        const bVals = extractRawAnswerValues(bRaw);

        if (gVals.length > 0) groomResponses++;
        if (bVals.length > 0) brideResponses++;

        const recordValues = (vals: string[], who: 'groom' | 'bride') => {
          for (const v of vals) {
            if (field.type === 'date_birthdate_auto_age') {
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
                const prev = counts.get(bracket) || { groom: 0, bride: 0 };
                prev[who] += 1;
                counts.set(bracket, prev);
              }
            } else if (field.type === 'number' || field.type === 'scale_1_5') {
              const parsed = Number(v);
              if (Number.isFinite(parsed)) numericValues.push(parsed);
              const prev = counts.get(v) || { groom: 0, bride: 0 };
              prev[who] += 1;
              counts.set(v, prev);
            } else if (
              field.type === 'radio' ||
              field.type === 'select' ||
              field.type === 'yes_no' ||
              field.type === 'checkbox'
            ) {
              const prev = counts.get(v) || { groom: 0, bride: 0 };
              prev[who] += 1;
              counts.set(v, prev);
            } else if (sampleTexts.length < 4 && !sampleTexts.includes(v)) {
              sampleTexts.push(v);
            }
          }
        };

        recordValues(gVals, 'groom');
        recordValues(bVals, 'bride');

        // Partner agreement summary for match-enforced Part 1 questions
        if (stage === 'part1_pre_intake' && field.mustMatchPartner && gVals.length > 0 && bVals.length > 0) {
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

      const totalOptionHits = Array.from(counts.values()).reduce(
        (acc, c) => acc + c.groom + c.bride,
        0
      );

      const optionStats: OptionStat[] = Array.from(counts.entries()).map(([option, c]) => {
        const total = c.groom + c.bride;
        return {
          option,
          groomCount: c.groom,
          brideCount: c.bride,
          totalCount: total,
          pct: totalOptionHits > 0 ? Math.round((total / totalOptionHits) * 100) : 0,
        };
      });

      const numericAvg =
        numericValues.length > 0
          ? Number(
              (
                numericValues.reduce((sum, n) => sum + n, 0) / numericValues.length
              ).toFixed(1)
            )
          : undefined;
      const numericMin =
        numericValues.length > 0 ? Math.min(...numericValues) : undefined;
      const numericMax =
        numericValues.length > 0 ? Math.max(...numericValues) : undefined;

      return {
        field,
        totalResponses: groomResponses + brideResponses,
        groomResponses,
        brideResponses,
        optionStats,
        numericAvg,
        numericMin,
        numericMax,
        matchedCouples,
        resolvedCouples,
        conflictCouples,
        sampleTexts,
      };
    });
  }, [allQuestions, couples]);

  const filteredSummaries = useMemo(() => {
    return summaries.filter((s) => {
      const stage = s.field.stage || 'part1_pre_intake';
      if (selectedCategory !== 'All' && s.field.category !== selectedCategory) {
        return false;
      }
      if (selectedStage !== 'all' && stage !== selectedStage) {
        return false;
      }
      if (selectedQuestionId !== 'all' && s.field.id !== selectedQuestionId) {
        return false;
      }
      return true;
    });
  }, [summaries, selectedCategory, selectedStage, selectedQuestionId]);

  const handleGenerateCsvReport = () => {
    const headers = [
      'Scope',
      'Stage',
      'Category',
      'Question',
      'Total Partner Answers',
      'Groom Answers',
      'Bride Answers',
      'Answer Option / Summary',
      'Option Groom Count',
      'Option Bride Count',
      'Option Total',
      'Option Share (%)',
      'Numeric Avg',
    ];

    const escapeCsv = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows: string[] = [headers.map(escapeCsv).join(',')];

    for (const s of filteredSummaries) {
      const stageLabel =
        s.field.stage === 'part2_office_exam' ? 'Part 2 In-Office' : 'Part 1 Intake';
      if (s.optionStats.length > 0) {
        for (const opt of s.optionStats) {
          rows.push(
            [
              scopeLabel,
              stageLabel,
              s.field.category,
              s.field.label,
              s.totalResponses,
              s.groomResponses,
              s.brideResponses,
              opt.option,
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
        rows.push(
          [
            scopeLabel,
            stageLabel,
            s.field.category,
            s.field.label,
            s.totalResponses,
            s.groomResponses,
            s.brideResponses,
            s.numericAvg !== undefined
              ? `Avg ${s.numericAvg} (Min ${s.numericMin}, Max ${s.numericMax})`
              : `${s.totalResponses} text responses recorded`,
            s.groomResponses,
            s.brideResponses,
            s.totalResponses,
            s.totalResponses > 0 ? '100%' : '0%',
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
    a.download = `iupod-question-statistics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5"
    >
      {/* Header + Generate Report */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-sky-700" />
            <span>Question-by-Question Answer Statistics</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatically tabulates live couple answers across current and future form questions for {scopeLabel}.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateCsvReport}
          disabled={filteredSummaries.length === 0}
          className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-40 self-start md:self-auto shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Generate Answer Report (CSV)</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Filter className="w-3.5 h-3.5" />
          <span>Filter:</span>
        </div>

        <select
          value={selectedStage}
          onChange={(e) => setSelectedStage(e.target.value as typeof selectedStage)}
          aria-label="Filter by form part"
          className="text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
        >
          <option value="all">All Stages (Part 1 & Part 2)</option>
          <option value="part1_pre_intake">Part 1 · Couple Intake</option>
          <option value="part2_office_exam">Part 2 · Supervised Exam</option>
        </select>

        <select
          value={selectedCategory}
          onChange={(e) => {
            setSelectedCategory(e.target.value as 'All' | QuestionCategory);
            setSelectedQuestionId('all');
          }}
          aria-label="Filter by question category"
          className="text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c === 'All' ? 'All Categories' : c}
            </option>
          ))}
        </select>

        <select
          value={selectedQuestionId}
          onChange={(e) => setSelectedQuestionId(e.target.value)}
          aria-label="Focus specific question"
          className="text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 max-w-[280px] truncate"
        >
          <option value="all">All Matching Questions ({summaries.length})</option>
          {summaries.map((s) => (
            <option key={s.field.id} value={s.field.id}>
              {s.field.label}
            </option>
          ))}
        </select>
      </div>

      {/* Question Cards Grid */}
      {filteredSummaries.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-1.5">
          <FileSpreadsheet className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-xs font-semibold text-slate-700">
            No form questions match this filter yet.
          </p>
          <p className="text-[11px] text-slate-500">
            Questions added in Form Builder automatically generate live answer charts and CSV reports here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredSummaries.map((item) => {
            const isPart2 = item.field.stage === 'part2_office_exam';
            return (
              <div
                key={item.field.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-slate-500">
                        {isPart2 ? 'Part 2 In-Office' : 'Part 1 Intake'} · {item.field.category}
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 mt-0.5 leading-snug">
                        {item.field.label}
                      </h3>
                    </div>
                    <span className="text-[11px] font-mono-tabular font-semibold text-sky-900 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-md shrink-0">
                      {item.totalResponses} ans
                    </span>
                  </div>

                  {/* Choice / Bracket Distribution Bars */}
                  {item.optionStats.length > 0 ? (
                    <div className="space-y-2 pt-1">
                      {item.optionStats.map((opt) => (
                        <div key={opt.option} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-700 font-medium truncate">
                              {opt.option}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-slate-600 shrink-0">
                              <strong className="text-slate-900">{opt.totalCount}</strong> ({opt.pct}%) · G:{opt.groomCount} / B:{opt.brideCount}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-sky-600 transition-all duration-300"
                              style={{ width: `${opt.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : item.numericAvg !== undefined ? (
                    <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
                      <div className="p-2 rounded-lg bg-white border border-slate-200">
                        <p className="text-[10px] text-slate-500">Average</p>
                        <p className="font-mono-tabular font-bold text-slate-900 text-sm">
                          {item.numericAvg}
                        </p>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-slate-200">
                        <p className="text-[10px] text-slate-500">Minimum</p>
                        <p className="font-mono-tabular font-bold text-slate-900 text-sm">
                          {item.numericMin}
                        </p>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-slate-200">
                        <p className="text-[10px] text-slate-500">Maximum</p>
                        <p className="font-mono-tabular font-bold text-slate-900 text-sm">
                          {item.numericMax}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-600">
                      {item.totalResponses === 0 ? (
                        <span>Waiting for submitted couple responses.</span>
                      ) : (
                        <span>
                          Recorded {item.groomResponses} Groom & {item.brideResponses} Bride entries
                          {item.sampleTexts.length > 0
                            ? ` · Sample: "${item.sampleTexts[0]}"`
                            : ''}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Partner Alignment Strip (for matched questions) */}
                {item.field.mustMatchPartner && (
                  <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                    <span className="flex items-center gap-1 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{item.matchedCouples} Matched</span>
                    </span>
                    <span className="flex items-center gap-1 text-sky-700 font-semibold">
                      <GitCompare className="w-3.5 h-3.5" />
                      <span>{item.resolvedCouples} Resolved</span>
                    </span>
                    {item.conflictCouples > 0 && (
                      <span className="text-rose-700 font-semibold">
                        {item.conflictCouples} Open Conflict
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
