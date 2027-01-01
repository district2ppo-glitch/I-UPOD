import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CoupleRecord, FormTemplate, Municipality } from '../types';
import {
  DonutSliceDatum,
  HorizontalBarDatum,
  PunchyDonutChart,
  PunchyHorizontalBarChart,
  PunchyTrendLineChart,
  PunchyVerticalBarChart,
  TrendPoint,
  VerticalBarDatum,
} from './DashboardCharts';
import { CoupleCrosstabAnalyticsCard } from './CoupleCrosstabAnalyticsCard';
import {
  BarChart3,
  Building2,
  ChevronLeft,
  ChevronRight,
  PieChart as PieChartIcon,
  Presentation,
  Printer,
  TrendingUp,
  X,
} from 'lucide-react';
import { formatDateMmDdYyyy } from '../utils/dateFormat';

interface DashboardPresentationModalProps {
  isOpen: boolean;
  onClose: () => void;
  scopeTitle: string;
  periodLabel: string;
  summary: {
    totalCouples: number;
    pmoCertifiedPeople: number;
    pmcCertifiedCouples: number;
    pmcCertifiedPeople: number;
    part1Complete: number;
    part2Sealed: number;
    scheduled: number;
    certificates: number;
    completionRate: number;
    age18to20: number;
    age21to25: number;
    age26Plus: number;
  };
  pipelineBarData: VerticalBarDatum[];
  trendModel: {
    title: string;
    subtitle: string;
    points: TrendPoint[];
    totalRegistered: number;
    totalCertified: number;
    hasCertifiedData: boolean;
    seriesALabel?: string;
    seriesBLabel?: string;
    seriesAShortLabel?: string;
    seriesBShortLabel?: string;
  };
  ageBracketDonutData: DonutSliceDatum[];
  activeMunicipalityBarData: HorizontalBarDatum[];
  couples: CoupleRecord[];
  forms: FormTemplate[];
  activeForm: FormTemplate;
  municipalities: Municipality[];
  activeMunicipalityName?: string | null;
}

interface SlideDef {
  id: string;
  title: string;
  subtitle: string;
  Icon: React.FC<{ className?: string }>;
}

export const DashboardPresentationModal: React.FC<DashboardPresentationModalProps> = ({
  isOpen,
  onClose,
  scopeTitle,
  periodLabel,
  summary,
  pipelineBarData,
  trendModel,
  ageBracketDonutData,
  activeMunicipalityBarData,
  couples,
  forms,
  activeForm,
  municipalities,
  activeMunicipalityName,
}) => {
  const prefersReduced = useReducedMotion();
  const [slideIdx, setSlideIdx] = useState(0);

  const trackDonutData = useMemo<DonutSliceDatum[]>(() => {
    let mandatoryPmc = 0;
    let standardPmo = 0;
    for (const cp of couples) {
      const young =
        (typeof cp.groomAge === 'number' && cp.groomAge <= 25) ||
        (typeof cp.brideAge === 'number' && cp.brideAge <= 25);
      if (young) mandatoryPmc++;
      else standardPmo++;
    }
    return [
      {
        label: 'Mandatory Counseling (≤25)',
        value: mandatoryPmc,
        color: '#D97706',
        sublabel: 'PMO + Afternoon PMC required',
      },
      {
        label: 'Standard Orientation (26+)',
        value: standardPmo,
        color: '#0F766E',
        sublabel: 'Morning PMO track',
      },
    ].filter((d) => d.value > 0);
  }, [couples]);

  const slides = useMemo<SlideDef[]>(() => {
    const list: SlideDef[] = [];
    list.push({
      id: 'pipeline',
      title: 'Executive Summary · PMO & PMC Certificates Issued',
      subtitle: `Confirmed PMO-certified couples & PMC-certified individuals across ${scopeTitle}`,
      Icon: BarChart3,
    });
    if (trendModel.points.length > 0) {
      list.push({
        id: 'trend',
        title: trendModel.title,
        subtitle: trendModel.subtitle,
        Icon: TrendingUp,
      });
    }
    if (ageBracketDonutData.length > 0 || trackDonutData.length > 0) {
      list.push({
        id: 'demographics',
        title: 'Legal Age Brackets & Program Track Distribution',
        subtitle: 'Partner age compliance & mandatory counseling share',
        Icon: PieChartIcon,
      });
    }
    if (activeMunicipalityBarData.length >= 2) {
      list.push({
        id: 'municipalities',
        title: 'Municipality Performance Ranking',
        subtitle: `Active couple volume by municipality across ${scopeTitle}`,
        Icon: Building2,
      });
    }
    if (couples.length > 0) {
      list.push({
        id: 'crosstab',
        title: 'Couple Data Insights & Crosstab Comparison',
        subtitle: 'Interactive Bar, Line, Pie/Donut & 100% Stacked analytics',
        Icon: Presentation,
      });
    }
    return list;
  }, [
    scopeTitle,
    trendModel,
    ageBracketDonutData.length,
    trackDonutData.length,
    activeMunicipalityBarData.length,
    couples.length,
  ]);

  const safeIdx = Math.min(slideIdx, Math.max(0, slides.length - 1));
  const currentSlide = slides[safeIdx] || slides[0];

  useEffect(() => {
    if (!isOpen) return;
    setSlideIdx(0);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        setSlideIdx((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        setSlideIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, slides.length, onClose]);

  if (!isOpen || !currentSlide) return null;

  const CurrentIcon = currentSlide.Icon;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Executive Dashboard Presentation View"
      className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-sm flex flex-col"
    >
      {/* Top Presentation Control Strip */}
      <header className="no-print px-4 sm:px-6 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 text-white shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-teal-600/25 border border-teal-400/40 flex items-center justify-center shrink-0">
            <Presentation className="w-4 h-4 text-teal-300" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold tracking-wide uppercase text-teal-300 truncate">
              i-UPOD Executive Presentation View
            </p>
            <p className="text-[11px] text-slate-300 truncate">
              {scopeTitle} · {periodLabel} · Generated {formatDateMmDdYyyy(new Date().toISOString())}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline font-mono-tabular text-xs font-bold text-slate-300 px-2.5 py-1 rounded-lg bg-white/10">
            Slide {safeIdx + 1} / {slides.length}
          </span>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Print Slide</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </header>

      {/* Main Boardroom Slide Canvas */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-8 py-4 sm:py-6 flex items-start sm:items-center justify-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentSlide.id}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.99 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.99 }}
            transition={{ duration: prefersReduced ? 0.08 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-6xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            {/* Institutional Top Accent Bar */}
            <div
              className="h-1.5 w-full"
              style={{
                background: 'linear-gradient(90deg, #0F172A 0%, #0F766E 55%, #1D4ED8 100%)',
              }}
            />

            {/* Slide Title Banner */}
            <div className="px-6 sm:px-8 py-5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-slate-900 text-teal-400 flex items-center justify-center shrink-0">
                  <CurrentIcon className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="font-friendly-display text-lg sm:text-2xl font-extrabold text-slate-900 leading-tight">
                    {currentSlide.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    {currentSlide.subtitle}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                <span className="px-3 py-1 rounded-full bg-slate-900 text-white font-bold">
                  {scopeTitle}
                </span>
                <span className="px-3 py-1 rounded-full bg-teal-50 text-teal-900 border border-teal-200 font-bold">
                  {periodLabel}
                </span>
              </div>
            </div>

            {/* Slide Body */}
            <div className="p-6 sm:p-8 space-y-6">
              {currentSlide.id === 'pipeline' && (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      {
                        label: 'PMO Certified Couples',
                        value: summary.totalCouples,
                        tone: 'border-teal-200 bg-teal-50/60 text-teal-950',
                        sub: 'Confirmed PMO cert issued',
                      },
                      {
                        label: 'PMO Certified People',
                        value: summary.pmoCertifiedPeople,
                        tone: 'border-blue-200 bg-blue-50/60 text-blue-950',
                        sub: '2 individuals per couple',
                      },
                      {
                        label: 'PMC Certified People',
                        value: summary.pmcCertifiedPeople,
                        tone: 'border-amber-200 bg-amber-50/60 text-amber-950',
                        sub: `${summary.pmcCertifiedCouples} ${summary.pmcCertifiedCouples === 1 ? 'couple' : 'couples'} issued PMC cert`,
                      },
                      {
                        label: 'PMC Share',
                        value: `${summary.completionRate}%`,
                        tone: 'border-emerald-200 bg-emerald-50/60 text-emerald-950',
                        sub: 'Of PMO-certified couples',
                      },
                    ].map((kpi) => (
                      <div
                        key={kpi.label}
                        className={`rounded-2xl border p-4 space-y-1 ${kpi.tone}`}
                      >
                        <p className="text-[11px] font-bold uppercase tracking-wider opacity-75">
                          {kpi.label}
                        </p>
                        <p className="font-mono-tabular text-2xl sm:text-3xl font-extrabold leading-none">
                          {kpi.value}
                        </p>
                        <p className="text-[11px] font-medium opacity-80">{kpi.sub}</p>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-2xl border border-slate-200 p-5 bg-white">
                    <PunchyVerticalBarChart
                      data={pipelineBarData}
                      height={300}
                      presentation={true}
                    />
                  </div>
                </>
              )}

              {currentSlide.id === 'trend' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="px-3 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-950 font-bold font-mono-tabular">
                      {trendModel.seriesALabel || 'PMO Certified Couples'}: {trendModel.totalRegistered}
                    </span>
                    {trendModel.hasCertifiedData && (
                      <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 font-bold font-mono-tabular">
                        {trendModel.seriesBLabel || 'PMC Certified Couples'}: {trendModel.totalCertified}
                      </span>
                    )}
                  </div>
                  <div className="rounded-2xl border border-slate-200 p-5 bg-white">
                    <PunchyTrendLineChart
                      data={trendModel.points}
                      seriesALabel={trendModel.seriesALabel || 'PMO Certified Couples'}
                      seriesBLabel={trendModel.seriesBLabel || 'PMC Certified Couples'}
                      seriesAShortLabel={trendModel.seriesAShortLabel || 'PMO'}
                      seriesBShortLabel={trendModel.seriesBShortLabel || 'PMC'}
                      seriesAColor="#0F766E"
                      seriesBColor="#D97706"
                      showSeriesB={trendModel.hasCertifiedData}
                      height={320}
                      presentation={true}
                    />
                  </div>
                </div>
              )}

              {currentSlide.id === 'demographics' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {ageBracketDonutData.length > 0 && (
                    <div className="rounded-2xl border border-slate-200 p-5 bg-slate-50/40 space-y-4">
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          Partner Legal Age Brackets
                        </h3>
                        <p className="text-xs text-slate-500">
                          Distribution of Groom &amp; Bride ages (Family Code brackets)
                        </p>
                      </div>
                      <PunchyDonutChart
                        data={ageBracketDonutData}
                        centerLabel="Partners"
                        size={230}
                        presentation={true}
                      />
                    </div>
                  )}

                  {trackDonutData.length > 0 && (
                    <div className="rounded-2xl border border-slate-200 p-5 bg-slate-50/40 space-y-4">
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          PMOC Program Track Split
                        </h3>
                        <p className="text-xs text-slate-500">
                          Standard Orientation vs Mandatory Afternoon Counseling (≤25 yrs)
                        </p>
                      </div>
                      <PunchyDonutChart
                        data={trackDonutData}
                        centerLabel="Couples"
                        variant="pie"
                        size={230}
                        presentation={true}
                      />
                    </div>
                  )}
                </div>
              )}

              {currentSlide.id === 'municipalities' && (
                <div className="rounded-2xl border border-slate-200 p-5 bg-white">
                  <PunchyHorizontalBarChart
                    data={activeMunicipalityBarData}
                    presentation={true}
                  />
                </div>
              )}

              {currentSlide.id === 'crosstab' && (
                <CoupleCrosstabAnalyticsCard
                  couples={couples}
                  forms={forms}
                  activeForm={activeForm}
                  municipalities={municipalities}
                  scopeLabel={scopeTitle}
                  activeMunicipalityName={activeMunicipalityName}
                  presentation={true}
                />
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom Slide Navigation Bar */}
      <footer className="no-print px-4 sm:px-6 py-3 border-t border-white/10 flex items-center justify-between gap-3 shrink-0 pb-safe">
        <button
          type="button"
          disabled={safeIdx === 0}
          onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-35 disabled:cursor-default transition"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Previous</span>
        </button>

        {/* Slide Indicator Dots */}
        <div className="flex items-center gap-2 overflow-x-auto max-w-[55%]">
          {slides.map((s, idx) => {
            const active = idx === safeIdx;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSlideIdx(idx)}
                title={s.title}
                aria-label={`Go to slide ${idx + 1}: ${s.title}`}
                className={`h-2.5 rounded-full transition-all cursor-pointer ${
                  active ? 'w-8 bg-teal-400' : 'w-2.5 bg-white/30 hover:bg-white/55'
                }`}
              />
            );
          })}
        </div>

        <button
          type="button"
          disabled={safeIdx >= slides.length - 1}
          onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-35 disabled:cursor-default transition"
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </footer>
    </div>
  );
};
