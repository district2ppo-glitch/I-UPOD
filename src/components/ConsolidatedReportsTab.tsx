import React, { Suspense, lazy, useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { OfficialPMOCReportModal } from './OfficialPMOCReportModal';
import { CustomReportsBuilderPanel } from './CustomReportsBuilderPanel';
import { StickyTabHeader } from './StickyTabHeader';
import { Building2, FileSpreadsheet, FileText, Loader2, MapPin, PenTool } from 'lucide-react';

const FormBuilder = lazy(() =>
  import('./FormBuilder').then((m) => ({ default: m.FormBuilder }))
);

interface ConsolidatedReportsTabProps {
  onGoToCouples?: () => void;
}

export const ConsolidatedReportsTab: React.FC<ConsolidatedReportsTabProps> = ({
  onGoToCouples,
}) => {
  const {
    currentUser,
    municipalities,
    visibleMunicipalities,
    activeMunicipalityId,
    activeMunicipality,
    couples,
    sessions,
    counselors,
    counselorLendings,
    forms,
    activeForm,
    isSuperAdmin,
    isProvinceManager,
    isDistrictSupervisor,
    isEffectiveDistrictSupervisor,
    isTempDistrictSupervisor,
    isMunicipalEncoder,
    isMunicipalAssistant,
    assignedDistrict,
    isEffectiveSandboxMode,
    consolidatedReportTemplate,
    customReportLibrary,
    saveCustomReportLibrary,
  } = useIUPOD();

  const [reportViewMode, setReportViewMode] = useState<
    'standard' | 'custom_builder' | 'form_builder'
  >('standard');
  const activeSection =
    reportViewMode === 'form_builder' && !isSuperAdmin ? 'standard' : reportViewMode;

  const hasMultiMuniScope =
    isSuperAdmin || isProvinceManager || isEffectiveDistrictSupervisor;

  const availableDistricts = useMemo(() => {
    const set = new Set<string>();
    for (const m of visibleMunicipalities) {
      if (m.district) set.add(m.district);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [visibleMunicipalities]);

  const [selectedDistrict, setSelectedDistrict] = useState<string>('All Districts');
  const [selectedMunicipalityId, setSelectedMunicipalityId] = useState<string>(
    activeMunicipalityId && activeMunicipalityId !== 'all' ? activeMunicipalityId : 'all'
  );

  const districtFilteredMunis = useMemo(() => {
    if (!hasMultiMuniScope) {
      return activeMunicipality ? [activeMunicipality] : visibleMunicipalities;
    }
    if (selectedDistrict === 'All Districts') return visibleMunicipalities;
    return visibleMunicipalities.filter((m) => m.district === selectedDistrict);
  }, [hasMultiMuniScope, activeMunicipality, visibleMunicipalities, selectedDistrict]);

  const scopedMunicipalities = useMemo(() => {
    if (!hasMultiMuniScope) {
      return activeMunicipality ? [activeMunicipality] : visibleMunicipalities;
    }
    if (selectedMunicipalityId !== 'all') {
      const found = districtFilteredMunis.find((m) => m.id === selectedMunicipalityId);
      if (found) return [found];
    }
    return districtFilteredMunis;
  }, [
    hasMultiMuniScope,
    activeMunicipality,
    visibleMunicipalities,
    selectedMunicipalityId,
    districtFilteredMunis,
  ]);

  const { scopeLevel, scopeTitle } = useMemo<{
    scopeLevel: 'Municipality' | 'District' | 'Province';
    scopeTitle: string;
  }>(() => {
    if (scopedMunicipalities.length === 1) {
      return {
        scopeLevel: 'Municipality',
        scopeTitle: scopedMunicipalities[0].name,
      };
    }
    if (selectedDistrict !== 'All Districts') {
      return {
        scopeLevel: 'District',
        scopeTitle: selectedDistrict,
      };
    }
    if (isEffectiveDistrictSupervisor && !isSuperAdmin && !isProvinceManager) {
      return {
        scopeLevel: 'District',
        scopeTitle: availableDistricts[0] || assignedDistrict || 'Assigned District',
      };
    }
    return {
      scopeLevel: 'Province',
      scopeTitle: 'Province of Iloilo',
    };
  }, [
    scopedMunicipalities,
    selectedDistrict,
    isEffectiveDistrictSupervisor,
    isSuperAdmin,
    isProvinceManager,
    availableDistricts,
    assignedDistrict,
  ]);

  const scopedForm = useMemo(() => {
    if (scopedMunicipalities.length === 1) {
      const mId = scopedMunicipalities[0].id;
      const override = forms.find((f) => f.municipalityId === mId);
      if (override) return override;
    }
    return activeForm || forms.find((f) => f.municipalityId === 'all') || forms[0];
  }, [scopedMunicipalities, forms, activeForm]);

  const preparedByRole = isSuperAdmin
    ? 'Super Admin'
    : isProvinceManager
    ? isTempDistrictSupervisor
      ? 'Province Manager · Temp. District Supervisor'
      : 'Province Manager'
    : isDistrictSupervisor
    ? 'District Supervisor'
    : isMunicipalEncoder
    ? isTempDistrictSupervisor
      ? 'Municipal Encoder · Temp. District Supervisor'
      : 'Municipal Encoder'
    : isMunicipalAssistant
    ? 'Assistant Encoder'
    : 'i-UPOD Staff';

  const scopeControls = hasMultiMuniScope ? (
    <div className="flex flex-wrap items-center gap-3 text-xs">
      <div className="flex items-center gap-1.5 text-slate-600 font-semibold">
        <MapPin className="w-3.5 h-3.5 text-teal-700" />
        <span>Report Scope:</span>
      </div>

      {availableDistricts.length > 1 && (
        <select
          value={selectedDistrict}
          onChange={(e) => {
            setSelectedDistrict(e.target.value);
            setSelectedMunicipalityId('all');
          }}
          className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-medium"
          aria-label="Filter report by district"
        >
          <option value="All Districts">All Districts (Province-wide)</option>
          {availableDistricts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      )}

      <div className="inline-flex items-center gap-1.5">
        <Building2 className="w-3.5 h-3.5 text-slate-500" />
        <select
          value={selectedMunicipalityId}
          onChange={(e) => setSelectedMunicipalityId(e.target.value)}
          className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-medium"
          aria-label="Filter report by municipality"
        >
          <option value="all">
            {selectedDistrict === 'All Districts'
              ? `All Municipalities (${districtFilteredMunis.length} LGUs)`
              : `All ${selectedDistrict} Municipalities (${districtFilteredMunis.length} LGUs)`}
          </option>
          {districtFilteredMunis
            .slice()
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.district})
              </option>
            ))}
        </select>
      </div>
    </div>
  ) : null;

  return (
    <div className="space-y-4">
      {/* Frozen Section Switcher: Official Report, Custom Reports & Format Builder, and Form Builder (Super Admin) */}
      <StickyTabHeader
        mobileTitle={
          activeSection === 'standard'
            ? 'Official PMOC Report'
            : activeSection === 'custom_builder'
            ? 'Custom Reports'
            : 'Form Builder'
        }
        expandLabel="Sections"
      >
      <div className="flex flex-wrap items-center justify-between gap-3 p-2.5">
        <div className="inline-flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setReportViewMode('standard')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
              activeSection === 'standard'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Official Consolidated PMOC Report</span>
          </button>
          <button
            type="button"
            onClick={() => setReportViewMode('custom_builder')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
              activeSection === 'custom_builder'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <PenTool className="w-4 h-4" />
            <span>
              {isSuperAdmin ? 'Custom Reports & Format Builder' : 'Custom Reports'}
            </span>
            {(customReportLibrary?.reports?.length || 0) > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${
                  activeSection === 'custom_builder'
                    ? 'bg-white/20 text-white'
                    : 'bg-indigo-100 text-indigo-800'
                }`}
              >
                {customReportLibrary?.reports.length}
              </span>
            )}
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setReportViewMode('form_builder')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
                activeSection === 'form_builder'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Form Builder</span>
            </button>
          )}
        </div>

        <span className="text-[11px] text-slate-500 px-2">
          {activeSection === 'standard'
            ? 'Standard PPO/POPCOM monthly, semi-annual & yearly consolidation'
            : activeSection === 'custom_builder'
            ? isSuperAdmin
              ? 'Super Admin Builder: drag/resize Part 1 tables, Municipality comparisons & live formulas'
              : 'Custom multi-page formats auto-computed for your scope & period'
            : 'Configure Part 1 & Part 2 questionnaire fields, logic, and report groupings'}
        </span>
      </div>
      </StickyTabHeader>

      {activeSection === 'standard' ? (
        <OfficialPMOCReportModal
          inline
          scopeControls={scopeControls}
          scopedMunicipalities={scopedMunicipalities}
          allMunicipalities={municipalities}
          couples={couples}
          sessions={sessions}
          counselors={counselors}
          counselorLendings={counselorLendings}
          formFields={scopedForm?.fields}
          forms={forms}
          reportTemplate={consolidatedReportTemplate}
          scopeLevel={scopeLevel}
          scopeTitle={scopeTitle}
          preparedByName={currentUser?.name || 'i-UPOD Staff'}
          preparedByRole={preparedByRole}
          isSandboxMode={isEffectiveSandboxMode}
        />
      ) : activeSection === 'custom_builder' ? (
        <CustomReportsBuilderPanel
          scopeControls={scopeControls}
          scopedMunicipalities={scopedMunicipalities}
          allMunicipalities={municipalities}
          couples={couples}
          sessions={sessions}
          counselors={counselors}
          counselorLendings={counselorLendings}
          formFields={scopedForm?.fields}
          forms={forms}
          scopeLevel={scopeLevel}
          scopeTitle={scopeTitle}
          preparedByName={currentUser?.name || 'i-UPOD Staff'}
          preparedByRole={preparedByRole}
          isSandboxMode={isEffectiveSandboxMode}
          isSuperAdmin={isSuperAdmin}
          savedLibrary={customReportLibrary}
          onSaveLibrary={saveCustomReportLibrary}
        />
      ) : (
        <Suspense
          fallback={
            <div className="min-h-[35vh] flex flex-col items-center justify-center gap-2.5 p-8 text-slate-600 bg-white border border-slate-200 rounded-2xl">
              <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
              <span className="text-sm font-medium">Loading Form Builder...</span>
            </div>
          }
        >
          <FormBuilder onGoToCouples={onGoToCouples || (() => {})} />
        </Suspense>
      )}
    </div>
  );
};
