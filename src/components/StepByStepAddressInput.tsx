import React, { useEffect, useMemo, useState } from 'react';
import {
  ILOILO_CITY_DISTRICTS,
  StructuredAddressMeta,
  findCanonicalIloiloMunicipality,
  formatStructuredAddress,
  getBarangaysForIloiloMunicipality,
  getIloiloProvinceMunicipalities,
  getOtherPhProvincesAndMajorCities,
  isStructuredAddressComplete,
  normalizeLguKey,
  parseAddressFromValue,
} from '../data/phAddressData';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronRight,
  Globe,
  Info,
  MapPin,
  RotateCcw,
  Search,
  Star,
} from 'lucide-react';

import { AddressFieldConfig } from '../types';

export interface AddressResidencyNotice {
  tone: 'info' | 'success' | 'required';
  text: string;
}

interface StepByStepAddressInputProps {
  value: string;
  meta?: StructuredAddressMeta | null;
  applyingMunicipalityName?: string | null;
  addressConfig?: AddressFieldConfig;
  requireLocalMunicipalityOnly?: boolean;
  residencyNotice?: AddressResidencyNotice | null;
  onChange: (canonicalValue: string, nextMeta: StructuredAddressMeta | null) => void;
}

type PhBranch = 'applying_muni' | 'other_iloilo_muni' | 'iloilo_city' | 'other_ph';

export const StepByStepAddressInput: React.FC<StepByStepAddressInputProps> = ({
  value,
  meta,
  applyingMunicipalityName,
  addressConfig,
  requireLocalMunicipalityOnly = false,
  residencyNotice = null,
  onChange,
}) => {
  const canonicalApplyingLgu = useMemo(
    () => findCanonicalIloiloMunicipality(applyingMunicipalityName),
    [applyingMunicipalityName]
  );
  const enforceLocalOnly = Boolean(requireLocalMunicipalityOnly && canonicalApplyingLgu);
  const allowApplyingMuni = enforceLocalOnly
    ? true
    : addressConfig?.allowApplyingMunicipality !== false;
  const allowOtherIloiloMuni = enforceLocalOnly
    ? false
    : addressConfig?.allowOtherIloiloMunicipalities !== false;
  const allowIloiloCity = enforceLocalOnly ? false : addressConfig?.allowIloiloCity !== false;
  const allowOtherPh = enforceLocalOnly ? false : addressConfig?.allowOtherPhProvinces !== false;
  const allowForeign = enforceLocalOnly ? false : addressConfig?.allowForeign !== false;
  const effectiveIloiloDistricts = useMemo(() => {
    const custom = (addressConfig?.iloiloCityDistricts || [])
      .map((d) => d.trim())
      .filter(Boolean);
    return custom.length > 0 ? custom : [...ILOILO_CITY_DISTRICTS];
  }, [addressConfig?.iloiloCityDistricts]);

  const initialParsed = useMemo(
    () => parseAddressFromValue(value, meta),
    [value, meta]
  );

  const [draftMeta, setDraftMeta] = useState<StructuredAddressMeta | null>(initialParsed);
  const [phBranch, setPhBranch] = useState<PhBranch | null>(() => {
    if (!initialParsed || initialParsed.residency !== 'philippines') return null;
    if (initialParsed.locationKind === 'iloilo_city') return 'iloilo_city';
    if (initialParsed.locationKind === 'other_ph') return 'other_ph';
    if (initialParsed.locationKind === 'iloilo_muni') {
      if (
        canonicalApplyingLgu &&
        normalizeLguKey(initialParsed.municipality) === normalizeLguKey(canonicalApplyingLgu.name)
      ) {
        return 'applying_muni';
      }
      return 'other_iloilo_muni';
    }
    return null;
  });

  const [muniSearch, setMuniSearch] = useState('');
  const [brgySearch, setBrgySearch] = useState('');
  const [otherPhSearch, setOtherPhSearch] = useState('');
  const [isEditingCompleted, setIsEditingCompleted] = useState(false);

  // Sync if parent externally replaces value (e.g. discrepancy resolution or initial hydrate)
  useEffect(() => {
    const hydrated = parseAddressFromValue(value, meta);
    if (!hydrated) return;
    const currentFormatted = formatStructuredAddress(draftMeta);
    const hydratedFormatted = formatStructuredAddress(hydrated);
    if (hydratedFormatted && hydratedFormatted !== currentFormatted) {
      setDraftMeta(hydrated);
      if (hydrated.residency === 'philippines') {
        if (hydrated.locationKind === 'iloilo_city') setPhBranch('iloilo_city');
        else if (hydrated.locationKind === 'other_ph') setPhBranch('other_ph');
        else if (hydrated.locationKind === 'iloilo_muni') {
          setPhBranch(
            canonicalApplyingLgu &&
              normalizeLguKey(hydrated.municipality) === normalizeLguKey(canonicalApplyingLgu.name)
              ? 'applying_muni'
              : 'other_iloilo_muni'
          );
        }
      } else {
        setPhBranch(null);
      }
    }
  }, [value, meta, canonicalApplyingLgu]);

  const allIloiloLgus = useMemo(() => getIloiloProvinceMunicipalities(), []);
  const otherPhOptions = useMemo(() => getOtherPhProvincesAndMajorCities(), []);

  const activeMunicipality = draftMeta?.locationKind === 'iloilo_muni' ? draftMeta.municipality : '';
  const barangays = useMemo(
    () => (activeMunicipality ? getBarangaysForIloiloMunicipality(activeMunicipality) : []),
    [activeMunicipality]
  );

  const filteredIloiloLgus = useMemo(() => {
    const q = muniSearch.trim().toLowerCase();
    return allIloiloLgus.filter((lgu) => {
      if (
        canonicalApplyingLgu &&
        normalizeLguKey(lgu.name) === normalizeLguKey(canonicalApplyingLgu.name)
      ) {
        return false;
      }
      if (!q) return true;
      return lgu.name.toLowerCase().includes(q);
    });
  }, [allIloiloLgus, canonicalApplyingLgu, muniSearch]);

  const filteredBarangays = useMemo(() => {
    const q = brgySearch.trim().toLowerCase();
    if (!q) return barangays;
    return barangays.filter((b) => b.toLowerCase().includes(q));
  }, [barangays, brgySearch]);

  const filteredOtherPh = useMemo(() => {
    const q = otherPhSearch.trim().toLowerCase();
    if (!q) return otherPhOptions;
    return otherPhOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) || opt.group.toLowerCase().includes(q)
    );
  }, [otherPhOptions, otherPhSearch]);

  const groupedOtherPh = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const item of filteredOtherPh) {
      const list = groups.get(item.group) || [];
      list.push(item.label);
      groups.set(item.group, list);
    }
    return Array.from(groups.entries());
  }, [filteredOtherPh]);

  const emitMeta = (next: StructuredAddressMeta | null) => {
    setDraftMeta(next);
    const formatted = formatStructuredAddress(next);
    onChange(formatted, next);
  };

  const handleSelectResidency = (residency: 'philippines' | 'foreign') => {
    setMuniSearch('');
    setBrgySearch('');
    setOtherPhSearch('');
    setIsEditingCompleted(true);
    if (residency === 'foreign') {
      setPhBranch(null);
      emitMeta({
        residency: 'foreign',
        locationKind: 'foreign',
        foreignAddress: '',
      });
    } else {
      setPhBranch(null);
      emitMeta({
        residency: 'philippines',
        locationKind: 'iloilo_muni',
        municipality: '',
        barangay: '',
      });
    }
  };

  const handleSelectPhBranch = (branch: PhBranch) => {
    setMuniSearch('');
    setBrgySearch('');
    setOtherPhSearch('');
    setPhBranch(branch);
    setIsEditingCompleted(true);

    if (branch === 'applying_muni' && canonicalApplyingLgu) {
      emitMeta({
        residency: 'philippines',
        locationKind: 'iloilo_muni',
        municipality: canonicalApplyingLgu.name,
        barangay: '',
      });
    } else if (branch === 'other_iloilo_muni') {
      emitMeta({
        residency: 'philippines',
        locationKind: 'iloilo_muni',
        municipality: '',
        barangay: '',
      });
    } else if (branch === 'iloilo_city') {
      emitMeta({
        residency: 'philippines',
        locationKind: 'iloilo_city',
        district: '',
      });
    } else {
      emitMeta({
        residency: 'philippines',
        locationKind: 'other_ph',
        provinceOrCity: '',
      });
    }
  };

  const handleReset = () => {
    setPhBranch(null);
    setMuniSearch('');
    setBrgySearch('');
    setOtherPhSearch('');
    setIsEditingCompleted(true);
    emitMeta(null);
  };

  const completedText = formatStructuredAddress(draftMeta);
  const isComplete = isStructuredAddressComplete(draftMeta);
  const isForeign = draftMeta?.residency === 'foreign' || draftMeta?.locationKind === 'foreign';
  const isLocalApplyingMuni = Boolean(
    canonicalApplyingLgu &&
      draftMeta?.locationKind === 'iloilo_muni' &&
      normalizeLguKey(draftMeta.municipality) === normalizeLguKey(canonicalApplyingLgu.name)
  );

  // When enforceLocalOnly activates (partner 1 already submitted an outside-LGU address),
  // automatically steer the 2nd partner right onto the local barangay picker.
  useEffect(() => {
    if (!enforceLocalOnly || !canonicalApplyingLgu) return;
    if (!draftMeta || !isLocalApplyingMuni) {
      setPhBranch('applying_muni');
      setDraftMeta({
        residency: 'philippines',
        locationKind: 'iloilo_muni',
        municipality: canonicalApplyingLgu.name,
        barangay: '',
      });
    }
  }, [enforceLocalOnly, canonicalApplyingLgu, isLocalApplyingMuni]);

  const renderResidencyNotice = () => {
    if (!residencyNotice) return null;
    const isReq = residencyNotice.tone === 'required';
    const isOk = residencyNotice.tone === 'success';
    return (
      <div
        role={isReq ? 'alert' : 'note'}
        className={`rounded-xl px-3 py-2.5 text-xs flex items-start gap-2 border ${
          isReq
            ? 'bg-rose-50 border-rose-300 text-rose-950'
            : isOk
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-sky-50 border-sky-200 text-sky-950'
        }`}
      >
        {isReq ? (
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
        ) : isOk ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        ) : (
          <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        )}
        <span className="leading-snug">{residencyNotice.text}</span>
      </div>
    );
  };

  // Compact completed view for Philippine selections (Foreign stays editable directly)
  if (isComplete && !isForeign && !isEditingCompleted && (!enforceLocalOnly || isLocalApplyingMuni)) {
    return (
      <div className="space-y-2.5">
        {renderResidencyNotice()}
        <div className="p-3.5 rounded-xl border border-emerald-300 bg-emerald-50/70 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-emerald-800">Selected Address</p>
                <p className="text-sm font-bold text-slate-900 break-words">{completedText}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsEditingCompleted(true)}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-100 text-emerald-900 text-xs font-semibold shrink-0 cursor-pointer"
            >
              Change
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {renderResidencyNotice()}
      {/* STEP 1: Philippines vs Foreign / Living Abroad */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
          Step 1 · Country / Residency
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleSelectResidency('philippines')}
            className={`min-h-[46px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition cursor-pointer ${
              draftMeta?.residency === 'philippines'
                ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium'
            }`}
          >
            <MapPin className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs sm:text-sm block leading-tight">Philippines</span>
              <span
                className={`text-[10px] block ${
                  draftMeta?.residency === 'philippines' ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                Iloilo, Iloilo City, or other PH
              </span>
            </div>
          </button>

          {allowForeign && (
            <button
              type="button"
              onClick={() => handleSelectResidency('foreign')}
              className={`min-h-[46px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition cursor-pointer ${
                isForeign
                  ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                  : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium'
              }`}
            >
              <Globe className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <span className="text-xs sm:text-sm block leading-tight">
                  Foreign / Living Abroad
                </span>
                <span
                  className={`text-[10px] block ${
                    isForeign ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  Enter foreign address
                </span>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* FOREIGN BRANCH: Short Answer Box */}
      {allowForeign && isForeign && (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <label className="block text-xs font-semibold text-slate-800">
            {addressConfig?.foreignPrompt?.trim() || 'Step 2 · Foreign / Overseas Address'}{' '}
            <span className="text-rose-600">*</span>
          </label>
          <input
            type="text"
            value={draftMeta?.foreignAddress || ''}
            onChange={(e) =>
              emitMeta({
                residency: 'foreign',
                locationKind: 'foreign',
                foreignAddress: e.target.value,
              })
            }
            placeholder={
              addressConfig?.foreignPlaceholder?.trim() ||
              'e.g., Toronto, Ontario, Canada or Tokyo, Japan'
            }
            className="w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
          <p className="text-[11px] text-slate-500">
            Enter the city/state and country where this partner resides.
          </p>
        </div>
      )}

      {/* PHILIPPINES BRANCH: Step 2 Location Scope */}
      {draftMeta?.residency === 'philippines' && (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
              Step 2 · Select Municipality, City, or Province
            </p>
            {isComplete && (
              <button
                type="button"
                onClick={handleReset}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            {/* Pinned Option 1: Applying Municipality */}
            {allowApplyingMuni && canonicalApplyingLgu && (
              <button
                type="button"
                onClick={() => handleSelectPhBranch('applying_muni')}
                className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                  phBranch === 'applying_muni'
                    ? 'border-sky-700 bg-sky-50 text-sky-950 font-bold ring-2 ring-sky-200'
                    : 'border-sky-300 bg-white hover:bg-sky-50/70 text-slate-900 font-semibold'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Star className="w-4 h-4 text-amber-500 shrink-0 fill-amber-400" />
                  <div className="min-w-0">
                    <p className="text-sm leading-tight truncate">
                      {canonicalApplyingLgu.name}, Iloilo
                    </p>
                    <p className="text-[11px] font-medium text-sky-800">
                      Applying Municipality · {canonicalApplyingLgu.barangayCount} barangays
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-sky-700 shrink-0" />
              </button>
            )}

            {/* Option 2: Other Iloilo Municipality */}
            {allowOtherIloiloMuni && (
              <button
                type="button"
                onClick={() => handleSelectPhBranch('other_iloilo_muni')}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                  phBranch === 'other_iloilo_muni'
                    ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                    : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span className="text-xs sm:text-sm truncate">
                    {allowApplyingMuni && canonicalApplyingLgu
                      ? 'Other Municipality in Iloilo Province'
                      : 'Municipality in Iloilo Province (43 LGUs)'}
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            )}

            {/* Option 3: Iloilo City Districts */}
            {allowIloiloCity && (
              <button
                type="button"
                onClick={() => handleSelectPhBranch('iloilo_city')}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                  phBranch === 'iloilo_city'
                    ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                    : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <MapPin className="w-4 h-4 shrink-0" />
                  <span className="text-xs sm:text-sm truncate">
                    Iloilo City ({effectiveIloiloDistricts.length} Districts)
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            )}

            {/* Option 4: Other Provinces & Major Cities */}
            {allowOtherPh && (
              <button
                type="button"
                onClick={() => handleSelectPhBranch('other_ph')}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                  phBranch === 'other_ph'
                    ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                    : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Globe className="w-4 h-4 shrink-0" />
                  <span className="text-xs sm:text-sm truncate">
                    Other Philippine Province or Major City
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* SUB-STEP 2B: Pick Other Iloilo Municipality */}
      {draftMeta?.residency === 'philippines' && phBranch === 'other_iloilo_muni' && (
        <div className="p-3.5 rounded-xl bg-white border border-slate-300 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
              Select Iloilo Municipality / Component City
            </p>
            {activeMunicipality && (
              <span className="text-xs font-bold text-sky-800">{activeMunicipality}</span>
            )}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={muniSearch}
              onChange={(e) => setMuniSearch(e.target.value)}
              placeholder="Search Iloilo town (e.g., Oton, Santa Barbara, Passi)..."
              className="w-full min-h-[46px] pl-9 pr-3 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="max-h-56 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2 pr-0.5">
            {filteredIloiloLgus.map((lgu) => {
              const selected =
                normalizeLguKey(activeMunicipality) === normalizeLguKey(lgu.name);
              return (
                <button
                  key={lgu.psgcCode}
                  type="button"
                  onClick={() => {
                    setBrgySearch('');
                    emitMeta({
                      residency: 'philippines',
                      locationKind: 'iloilo_muni',
                      municipality: lgu.name,
                      barangay: '',
                    });
                  }}
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-left text-xs sm:text-sm transition cursor-pointer truncate ${
                    selected
                      ? 'border-slate-900 bg-slate-900 text-white font-bold'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 font-medium'
                  }`}
                >
                  {lgu.name}
                </button>
              );
            })}
            {filteredIloiloLgus.length === 0 && (
              <p className="col-span-full text-center text-xs text-slate-500 py-3">
                No Iloilo municipality matched &ldquo;{muniSearch}&rdquo;.
              </p>
            )}
          </div>
        </div>
      )}

      {/* STEP 3A: Barangay Picker for Chosen Iloilo Municipality */}
      {draftMeta?.residency === 'philippines' &&
        draftMeta.locationKind === 'iloilo_muni' &&
        activeMunicipality && (
          <div className="p-3.5 rounded-xl bg-white border border-sky-300 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-sky-900">
                Step 3 · Barangay in {activeMunicipality} ({barangays.length})
              </p>
              {draftMeta.barangay && (
                <span className="text-xs font-bold text-emerald-700">
                  Brgy. {draftMeta.barangay}
                </span>
              )}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={brgySearch}
                onChange={(e) => setBrgySearch(e.target.value)}
                placeholder={`Search barangay in ${activeMunicipality}...`}
                className="w-full min-h-[46px] pl-9 pr-3 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-sky-700"
              />
            </div>

            <div className="max-h-60 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-0.5">
              {filteredBarangays.map((brgy) => {
                const selected = draftMeta.barangay === brgy;
                return (
                  <button
                    key={brgy}
                    type="button"
                    onClick={() => {
                      emitMeta({
                        residency: 'philippines',
                        locationKind: 'iloilo_muni',
                        municipality: activeMunicipality,
                        barangay: brgy,
                      });
                      setIsEditingCompleted(false);
                    }}
                    className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left text-sm transition cursor-pointer flex items-center justify-between gap-2 ${
                      selected
                        ? 'border-emerald-700 bg-emerald-700 text-white font-bold'
                        : 'border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-slate-800 font-medium'
                    }`}
                  >
                    <span className="truncate">{brgy}</span>
                    {selected && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
              {filteredBarangays.length === 0 && (
                <p className="col-span-full text-center text-xs text-slate-500 py-3">
                  No barangay matched &ldquo;{brgySearch}&rdquo;.
                </p>
              )}
            </div>
          </div>
        )}

      {/* STEP 3B: Iloilo City Districts */}
      {allowIloiloCity && draftMeta?.residency === 'philippines' && phBranch === 'iloilo_city' && (
        <div className="p-3.5 rounded-xl bg-white border border-sky-300 space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-sky-900">
            Step 3 · Select Iloilo City District
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {effectiveIloiloDistricts.map((dist) => {
              const selected = draftMeta.district === dist;
              return (
                <button
                  key={dist}
                  type="button"
                  onClick={() => {
                    emitMeta({
                      residency: 'philippines',
                      locationKind: 'iloilo_city',
                      district: dist,
                    });
                    setIsEditingCompleted(false);
                  }}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition cursor-pointer ${
                    selected
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-slate-800'
                  }`}
                >
                  {dist}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* STEP 3C: Other Philippine Province or Major City */}
      {draftMeta?.residency === 'philippines' && phBranch === 'other_ph' && (
        <div className="p-3.5 rounded-xl bg-white border border-sky-300 space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-sky-900">
            Step 3 · Select Province or Major City
          </p>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={otherPhSearch}
              onChange={(e) => setOtherPhSearch(e.target.value)}
              placeholder="Search province or city (e.g., Guimaras, Cebu City, Quezon City)..."
              className="w-full min-h-[46px] pl-9 pr-3 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-sky-700"
            />
          </div>

          <div className="max-h-60 overflow-y-auto space-y-3 pr-0.5">
            {groupedOtherPh.map(([groupTitle, items]) => (
              <div key={groupTitle} className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 sticky top-0 bg-white py-0.5">
                  {groupTitle}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {items.map((loc) => {
                    const selected = draftMeta.provinceOrCity === loc;
                    return (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => {
                          emitMeta({
                            residency: 'philippines',
                            locationKind: 'other_ph',
                            provinceOrCity: loc,
                          });
                          setIsEditingCompleted(false);
                        }}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left text-sm transition cursor-pointer flex items-center justify-between gap-2 ${
                          selected
                            ? 'border-emerald-700 bg-emerald-700 text-white font-bold'
                            : 'border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-slate-800 font-medium'
                        }`}
                      >
                        <span className="truncate">{loc}</span>
                        {selected && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {groupedOtherPh.length === 0 && (
              <p className="text-center text-xs text-slate-500 py-4">
                No province or major city matched &ldquo;{otherPhSearch}&rdquo;.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Live Preview Strip while editing */}
      {isComplete && (
        <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span className="truncate">
            <strong>Address:</strong> {completedText}
          </span>
          {!isForeign && (
            <button
              type="button"
              onClick={() => setIsEditingCompleted(false)}
              className="text-[11px] font-bold text-emerald-800 hover:underline shrink-0 cursor-pointer"
            >
              Done
            </button>
          )}
        </div>
      )}
    </div>
  );
};
