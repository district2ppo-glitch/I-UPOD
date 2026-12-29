import React, { useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { OfficialPMOCReportModal } from './OfficialPMOCReportModal';
import { Building2, MapPin } from 'lucide-react';

export const ConsolidatedReportsTab: React.FC = () => {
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
  } = useIUPOD();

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
    </div>
  );
};
