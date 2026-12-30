import React, { useMemo, useState } from 'react';
import { Municipality, MunicipalityApplicantGuide } from '../types';
import { getBarangaysForIloiloMunicipality } from '../data/phAddressData';
import {
  getDefaultIloiloBarangayUrbanRural,
  resolveIloiloBarangayUrbanRural,
  UrbanRuralClassification,
} from '../utils/urbanRuralUtils';
import {
  Building2,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Save,
  Search,
  Trees,
  X,
} from 'lucide-react';

interface BarangayUrbanRuralEditorModalProps {
  editableMunicipalities: Municipality[];
  defaultMunicipalityId?: string | null;
  onSaveGuide: (
    municipalityId: string,
    guide: MunicipalityApplicantGuide
  ) => Promise<{ success: boolean; error?: string }>;
  onClose: () => void;
}

export const BarangayUrbanRuralEditorModal: React.FC<BarangayUrbanRuralEditorModalProps> = ({
  editableMunicipalities,
  defaultMunicipalityId,
  onSaveGuide,
  onClose,
}) => {
  const initialMuniId =
    (defaultMunicipalityId &&
    editableMunicipalities.some((m) => m.id === defaultMunicipalityId)
      ? defaultMunicipalityId
      : editableMunicipalities[0]?.id) || '';

  const [selectedMuniId, setSelectedMuniId] = useState<string>(initialMuniId);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterMode, setFilterMode] = useState<'all' | 'Urban' | 'Rural'>('all');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectedMuni = useMemo(
    () => editableMunicipalities.find((m) => m.id === selectedMuniId) || null,
    [editableMunicipalities, selectedMuniId]
  );

  const barangays = useMemo(
    () => (selectedMuni ? getBarangaysForIloiloMunicipality(selectedMuni.name) : []),
    [selectedMuni]
  );

  const [draftOverridesByMuni, setDraftOverridesByMuni] = useState<
    Record<string, Record<string, UrbanRuralClassification>>
  >({});

  const currentOverrides = useMemo<Record<string, UrbanRuralClassification>>(() => {
    if (!selectedMuni) return {};
    if (draftOverridesByMuni[selectedMuni.id]) {
      return draftOverridesByMuni[selectedMuni.id];
    }
    return { ...(selectedMuni.applicantGuide?.urbanRuralOverrides || {}) };
  }, [selectedMuni, draftOverridesByMuni]);

  const effectiveMuniWithDraft = useMemo<Municipality[]>(() => {
    if (!selectedMuni) return [];
    return [
      {
        ...selectedMuni,
        applicantGuide: {
          postPart1Instructions: selectedMuni.applicantGuide?.postPart1Instructions || '',
          officeAddress: selectedMuni.applicantGuide?.officeAddress || '',
          sessionWhatToBring: selectedMuni.applicantGuide?.sessionWhatToBring || '',
          requireAtLeastOneResident: selectedMuni.applicantGuide?.requireAtLeastOneResident ?? true,
          urbanRuralOverrides: currentOverrides,
        },
      },
    ];
  }, [selectedMuni, currentOverrides]);

  const barangayRows = useMemo(() => {
    if (!selectedMuni) return [];
    return barangays.map((brgy) => {
      const psaDefault = getDefaultIloiloBarangayUrbanRural(selectedMuni.name, brgy);
      const effective = resolveIloiloBarangayUrbanRural(
        selectedMuni.name,
        brgy,
        effectiveMuniWithDraft
      );
      return {
        name: brgy,
        psaDefault,
        effective,
        isCustom: effective !== psaDefault,
      };
    });
  }, [selectedMuni, barangays, effectiveMuniWithDraft]);

  const urbanCount = useMemo(
    () => barangayRows.filter((r) => r.effective === 'Urban').length,
    [barangayRows]
  );
  const ruralCount = barangayRows.length - urbanCount;

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return barangayRows.filter((r) => {
      if (filterMode !== 'all' && r.effective !== filterMode) return false;
      if (q && !r.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [barangayRows, filterMode, searchQuery]);

  const toggleBarangay = (brgyName: string, nextVal: UrbanRuralClassification) => {
    if (!selectedMuni) return;
    setNotice(null);
    const psaDefault = getDefaultIloiloBarangayUrbanRural(selectedMuni.name, brgyName);
    setDraftOverridesByMuni((prev) => {
      const base = { ...(prev[selectedMuni.id] ?? selectedMuni.applicantGuide?.urbanRuralOverrides ?? {}) };
      if (nextVal === psaDefault) {
        delete base[brgyName];
      } else {
        base[brgyName] = nextVal;
      }
      return { ...prev, [selectedMuni.id]: base };
    });
  };

  const handleResetToPsaDefaults = () => {
    if (!selectedMuni) return;
    setNotice(null);
    setDraftOverridesByMuni((prev) => ({ ...prev, [selectedMuni.id]: {} }));
  };

  const handleSave = async () => {
    if (!selectedMuni) return;
    setSaving(true);
    setNotice(null);
    const existing = selectedMuni.applicantGuide;
    const res = await onSaveGuide(selectedMuni.id, {
      postPart1Instructions: existing?.postPart1Instructions || '',
      officeAddress: existing?.officeAddress || selectedMuni.hallAddress || '',
      sessionWhatToBring: existing?.sessionWhatToBring || '',
      requireAtLeastOneResident: existing?.requireAtLeastOneResident ?? true,
      urbanRuralOverrides: currentOverrides,
    });
    setSaving(false);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'Could not save Urban/Rural settings.' });
      return;
    }
    setNotice({
      type: 'ok',
      text: `Saved Barangay Urban/Rural list for ${selectedMuni.name} (${urbanCount} Urban · ${ruralCount} Rural). All reports & dashboards updated automatically.`,
    });
  };

  return (
    <div
      onClick={() => !saving && onClose()}
      className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Configure Barangay Urban and Rural Classification"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4 text-sky-700" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Barangay Urban / Rural Classification (PSA / MPDC)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Auto-classifies every applicant from their Part 1 Current Address with zero extra questions. Fine-tune any barangay below to match your official PSA/MPDC list.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
            aria-label="Close Urban Rural editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-white space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {editableMunicipalities.length > 1 ? (
              <select
                value={selectedMuniId}
                onChange={(e) => {
                  setSelectedMuniId(e.target.value);
                  setNotice(null);
                }}
                aria-label="Select Municipality"
                className="px-3 py-2 text-xs font-bold border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {editableMunicipalities.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.district})
                  </option>
                ))}
              </select>
            ) : selectedMuni ? (
              <span className="px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-bold text-slate-900">
                Municipality of {selectedMuni.name}
              </span>
            ) : null}

            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search barangay..."
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
              {(['all', 'Urban', 'Rural'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterMode(tab)}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                    filterMode === tab
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all'
                    ? `All (${barangayRows.length})`
                    : tab === 'Urban'
                    ? `Urban (${urbanCount})`
                    : `Rural (${ruralCount})`}
                </button>
              ))}
            </div>
          </div>

          {notice && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-semibold flex items-center gap-2 ${
                notice.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {notice.type === 'ok' && <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />}
              <span>{notice.text}</span>
            </div>
          )}
        </div>

        {/* Barangay List */}
        <div className="flex-1 overflow-y-auto p-5">
          {filteredRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-xl">
              No barangays match your filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredRows.map((row) => (
                <div
                  key={row.name}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition ${
                    row.effective === 'Urban'
                      ? 'bg-sky-50/50 border-sky-200'
                      : 'bg-emerald-50/35 border-emerald-200/80'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">Brgy. {row.name}</p>
                    <p className="text-[10px] text-slate-500">
                      PSA Default: {row.psaDefault}
                      {row.isCustom ? ' · Custom Override' : ''}
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleBarangay(row.name, 'Urban')}
                      className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer transition ${
                        row.effective === 'Urban'
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Building2 className="w-3 h-3" />
                      <span>Urban</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleBarangay(row.name, 'Rural')}
                      className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer transition ${
                        row.effective === 'Rural'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Trees className="w-3 h-3" />
                      <span>Rural</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleResetToPsaDefaults}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to PSA Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={saving || !selectedMuni}
              onClick={() => void handleSave()}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Save Urban/Rural List</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
