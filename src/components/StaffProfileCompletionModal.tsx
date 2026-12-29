import React, { useEffect, useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import {
  EDUCATIONAL_ATTAINMENT_OPTIONS,
  getMissingStaffProfileFields,
  isValidIsoDate,
  STAFF_ROLE_BIRTHDAY_LABELS,
} from '../utils/birthdayUtils';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import {
  AlertCircle,
  Cake,
  CheckCircle2,
  Loader2,
  LogOut,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';

interface StaffProfileCompletionModalProps {
  /**
   * When true, the user is in Live mode (post-Sandbox) with an incomplete profile
   * and MUST complete all required fields before accessing the workspace.
   */
  mandatory: boolean;
  onClose?: () => void;
}

export const StaffProfileCompletionModal: React.FC<StaffProfileCompletionModalProps> = ({
  mandatory,
  onClose,
}) => {
  const { currentUser, updateOwnProfile, logout } = useIUPOD();

  const initialEmail =
    currentUser?.email && !currentUser.email.toLowerCase().endsWith('@iupod.local')
      ? currentUser.email
      : '';

  const [name, setName] = useState(currentUser?.name || '');
  const [birthday, setBirthday] = useState(currentUser?.birthday || '');
  const [sex, setSex] = useState(currentUser?.sex || '');
  const [email, setEmail] = useState(initialEmail);
  const [contactNumber, setContactNumber] = useState(currentUser?.contactNumber || '');
  const [designation, setDesignation] = useState(currentUser?.designation || '');
  const [officeEmployed, setOfficeEmployed] = useState(currentUser?.officeEmployed || '');
  const [educationalAttainment, setEducationalAttainment] = useState(
    currentUser?.educationalAttainment || ''
  );
  const [course, setCourse] = useState(currentUser?.course || '');
  const [employeeId, setEmployeeId] = useState(currentUser?.employeeId || '');
  const [accreditationNumber, setAccreditationNumber] = useState(
    currentUser?.accreditationNumber || ''
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!currentUser) return;
    setName(currentUser.name || '');
    setBirthday(currentUser.birthday || '');
    setSex(currentUser.sex || '');
    setEmail(
      currentUser.email && !currentUser.email.toLowerCase().endsWith('@iupod.local')
        ? currentUser.email
        : ''
    );
    setContactNumber(currentUser.contactNumber || '');
    setDesignation(currentUser.designation || '');
    setOfficeEmployed(currentUser.officeEmployed || '');
    setEducationalAttainment(currentUser.educationalAttainment || '');
    setCourse(currentUser.course || '');
    setEmployeeId(currentUser.employeeId || '');
    setAccreditationNumber(currentUser.accreditationNumber || '');
  }, [currentUser?.id]);

  const needsCourse = Boolean(
    educationalAttainment &&
      /college|vocational|post graduate|masteral|doctorate/i.test(educationalAttainment)
  );

  const liveMissingFields = useMemo(() => {
    if (!currentUser) return [];
    return getMissingStaffProfileFields({
      ...currentUser,
      name,
      birthday,
      sex,
      email,
      contactNumber,
      designation,
      officeEmployed,
      educationalAttainment,
      course,
    });
  }, [
    currentUser,
    name,
    birthday,
    sex,
    email,
    contactNumber,
    designation,
    officeEmployed,
    educationalAttainment,
    course,
  ]);

  if (!currentUser) return null;

  const roleLabel = STAFF_ROLE_BIRTHDAY_LABELS[currentUser.role] || currentUser.role;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(false);

    if (!isValidIsoDate(birthday)) {
      setErrorMsg('Please enter a valid birthday (MM/DD/YYYY).');
      return;
    }
    const birthYear = Number(birthday.slice(0, 4));
    const currentYear = new Date().getFullYear();
    if (birthYear < currentYear - 95 || birthYear > currentYear - 16) {
      setErrorMsg('Please check your birth year — staff age must be between 16 and 95 years old.');
      return;
    }
    if (email.trim().toLowerCase().endsWith('@iupod.local')) {
      setErrorMsg('Please provide your real official or personal email address.');
      return;
    }
    if (liveMissingFields.length > 0) {
      setErrorMsg(`Please complete all required fields: ${liveMissingFields.join(', ')}.`);
      return;
    }

    setSaving(true);
    const res = await updateOwnProfile({
      name,
      email,
      designation,
      contactNumber,
      birthday,
      sex,
      officeEmployed,
      educationalAttainment,
      course: needsCourse ? course : course.trim() || undefined,
      employeeId: employeeId.trim() || undefined,
      accreditationNumber: accreditationNumber.trim() || undefined,
    });
    setSaving(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Could not save your staff profile. Please try again.');
      return;
    }

    setSavedNotice(true);
    if (!mandatory && onClose) {
      window.setTimeout(() => onClose(), 600);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-profile-modal-title"
      onClick={() => {
        if (!mandatory && !saving && onClose) onClose();
      }}
      className="no-print fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden my-auto"
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-start justify-between gap-3 ${
            mandatory
              ? 'bg-amber-50/90 border-amber-200'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                  mandatory
                    ? 'bg-amber-600 text-white'
                    : 'bg-sky-100 text-sky-900 border border-sky-200'
                }`}
              >
                {mandatory ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Required After Sandbox · Live Mode</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Official Staff Profile</span>
                  </>
                )}
              </span>
              <span className="text-xs font-semibold text-slate-600">{roleLabel}</span>
            </div>

            <h2
              id="staff-profile-modal-title"
              className="text-base sm:text-lg font-bold text-slate-950"
            >
              {mandatory
                ? 'Complete Your Staff Profile to Proceed in Live Mode'
                : 'My Official Staff Profile'}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {mandatory
                ? 'Your office has graduated from Sandbox to Live Mode. Encoders, Assistant Encoders, District Supervisors, and Province Managers must complete their official staff profile before accessing Live PMOC records.'
                : 'Keep your official staff profile complete and up to date. Completing this now ensures uninterrupted access when your LGU transitions from Sandbox to Live Mode.'}
            </p>
          </div>

          {!mandatory && onClose && (
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close profile dialog"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs max-h-[78vh] overflow-y-auto">
          {/* Missing fields live progress banner */}
          {liveMissingFields.length > 0 ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  {liveMissingFields.length} required{' '}
                  {liveMissingFields.length === 1 ? 'field' : 'fields'} remaining
                </span>
              </p>
              <p className="text-[11px] text-amber-900">
                Missing: <strong>{liveMissingFields.join(', ')}</strong>
              </p>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>All required profile fields are filled. Click Save Profile to continue.</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2 font-medium"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {savedNotice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Staff profile saved successfully!</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Juan Dela Cruz"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Cake className="w-3.5 h-3.5 text-pink-600" />
                <span>Birthday *</span>
              </label>
              <DateInputMmDdYyyy
                required
                value={birthday}
                onChange={setBirthday}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 font-mono-tabular"
              />
              <p className="text-[10.5px] text-slate-500 mt-1">
                Plotted on the PMOC calendar &amp; daily marquee (birth year stays private).
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Sex *</label>
              <select
                required
                value={sex}
                onChange={(e) => setSex(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                <option value="">Select sex...</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Prefer not to say">Prefer not to say</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Official Email *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g., name@iloilo.gov.ph or name@gmail.com"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Contact Number *</label>
              <input
                type="tel"
                required
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                placeholder="e.g., 0917 123 4567"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 font-mono-tabular"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Designation / Position Title *
              </label>
              <input
                type="text"
                required
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g., Municipal Population Officer / PMOC Encoder"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Office / Agency Employed *
              </label>
              <input
                type="text"
                required
                value={officeEmployed}
                onChange={(e) => setOfficeEmployed(e.target.value)}
                placeholder="e.g., Municipal Population Office / PPO Iloilo / MSWDO"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Highest Educational Attainment *
              </label>
              <select
                required
                value={educationalAttainment}
                onChange={(e) => setEducationalAttainment(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                <option value="">Select attainment...</option>
                {EDUCATIONAL_ATTAINMENT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Course / Degree {needsCourse ? '*' : '(Optional)'}
              </label>
              <input
                type="text"
                required={needsCourse}
                value={course}
                onChange={(e) => setCourse(e.target.value)}
                placeholder="e.g., BS Social Work / BS Nursing / AB Psychology"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Employee / LGU ID No. (Optional)
              </label>
              <input
                type="text"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 font-mono-tabular"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                PMOC / CPD Accreditation No. (Optional)
              </label>
              <input
                type="text"
                value={accreditationNumber}
                onChange={(e) => setAccreditationNumber(e.target.value)}
                placeholder="If also accredited counselor"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 font-mono-tabular"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            {mandatory ? (
              <button
                type="button"
                disabled={saving}
                onClick={logout}
                className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded-lg cursor-pointer"
              >
                Cancel
              </button>
            )}

            <button
              type="submit"
              disabled={saving || liveMissingFields.length > 0}
              className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <UserCheck className="w-4 h-4" />
              )}
              <span>
                {saving
                  ? 'Saving Profile...'
                  : mandatory
                  ? 'Save Profile & Enter Live Workspace'
                  : 'Save Profile'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
