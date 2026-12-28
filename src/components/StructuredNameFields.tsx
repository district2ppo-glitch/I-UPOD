import React from 'react';

export interface StructuredNameValue {
  firstName: string;
  middleName: string;
  middleNameNA: boolean;
  lastName: string;
  suffix: string;
  suffixNA: boolean;
}

export const EMPTY_STRUCTURED_NAME: StructuredNameValue = {
  firstName: '',
  middleName: '',
  middleNameNA: false,
  lastName: '',
  suffix: '',
  suffixNA: false,
};

const KNOWN_SUFFIXES = new Set([
  'jr',
  'jr.',
  'sr',
  'sr.',
  'ii',
  'iii',
  'iv',
  'v',
  'vi',
]);

export function formatStructuredName(
  n: StructuredNameValue,
  includeSuffix = true
): string {
  const parts = [
    n.firstName.trim(),
    n.middleNameNA ? '' : n.middleName.trim(),
    n.lastName.trim(),
    includeSuffix && !n.suffixNA ? n.suffix.trim() : '',
  ].filter(Boolean);
  return parts.join(' ');
}

export type StructuredNameFieldKey = 'firstName' | 'middleName' | 'lastName' | 'suffix';

export function getStructuredNameFieldError(
  n: StructuredNameValue,
  ownerLabel?: string,
  includeSuffix = true
): { field: StructuredNameFieldKey; message: string } | null {
  const prefix = ownerLabel ? `${ownerLabel}: ` : '';
  if (!n.firstName.trim()) {
    return { field: 'firstName', message: `${prefix}Please enter First Name.` };
  }
  if (!n.middleNameNA && !n.middleName.trim()) {
    return {
      field: 'middleName',
      message: `${prefix}Please enter Middle Name or tick "Not Applicable".`,
    };
  }
  if (!n.lastName.trim()) {
    return { field: 'lastName', message: `${prefix}Please enter Last Name.` };
  }
  if (includeSuffix && !n.suffixNA && !n.suffix.trim()) {
    return {
      field: 'suffix',
      message: `${prefix}Please enter Suffix (e.g. Jr., Sr., III) or tick "Not Applicable".`,
    };
  }
  return null;
}

export function validateStructuredName(
  n: StructuredNameValue,
  ownerLabel?: string,
  includeSuffix = true
): string | null {
  return getStructuredNameFieldError(n, ownerLabel, includeSuffix)?.message || null;
}

export function hydrateStructuredName(
  fullName?: string,
  savedParts?: Partial<StructuredNameValue> | null,
  includeSuffix = true
): StructuredNameValue {
  if (savedParts && (savedParts.firstName || savedParts.lastName)) {
    return {
      firstName: savedParts.firstName || '',
      middleName: savedParts.middleName || '',
      middleNameNA: Boolean(savedParts.middleNameNA),
      lastName: savedParts.lastName || '',
      suffix: includeSuffix ? savedParts.suffix || '' : '',
      suffixNA: includeSuffix ? Boolean(savedParts.suffixNA) : true,
    };
  }

  const raw = (fullName || '').trim();
  if (
    !raw ||
    raw.includes('Pending') ||
    raw.includes('Awaiting') ||
    raw.includes('Walk-In')
  ) {
    return { ...EMPTY_STRUCTURED_NAME, suffixNA: !includeSuffix };
  }

  const tokens = raw.split(/\s+/).filter(Boolean);
  if (tokens.length === 1) {
    return {
      ...EMPTY_STRUCTURED_NAME,
      firstName: tokens[0],
      suffixNA: !includeSuffix,
    };
  }

  let suffix = '';
  let suffixNA = true;
  if (
    includeSuffix &&
    tokens.length >= 3 &&
    KNOWN_SUFFIXES.has(tokens[tokens.length - 1].toLowerCase())
  ) {
    suffix = tokens.pop() || '';
    suffixNA = false;
  }

  if (tokens.length === 2) {
    return {
      firstName: tokens[0],
      middleName: '',
      middleNameNA: true,
      lastName: tokens[1],
      suffix,
      suffixNA,
    };
  }

  const lastName = tokens.pop() || '';
  const middleName = tokens.pop() || '';
  const firstName = tokens.join(' ');

  return {
    firstName,
    middleName,
    middleNameNA: false,
    lastName,
    suffix,
    suffixNA,
  };
}

interface StructuredNameFieldsProps {
  title: string;
  value: StructuredNameValue;
  onChange: (next: StructuredNameValue) => void;
  includeSuffix?: boolean;
  compact?: boolean;
  highlightedField?: StructuredNameFieldKey | null;
  fieldIdPrefix?: string;
}

export const StructuredNameFields: React.FC<StructuredNameFieldsProps> = ({
  title,
  value,
  onChange,
  includeSuffix = true,
  compact = false,
  highlightedField = null,
  fieldIdPrefix,
}) => {
  const baseInputCls = compact
    ? 'w-full px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 border rounded-lg focus:outline-none focus:ring-2'
    : 'w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 border rounded-xl focus:outline-none focus:ring-2';

  const getInputBorderCls = (isErr: boolean) =>
    isErr
      ? 'border-rose-500 ring-2 ring-rose-100 focus:ring-rose-500'
      : 'border-slate-300 focus:ring-slate-900';

  const labelCls = compact
    ? 'block text-[11px] font-semibold text-slate-700 mb-1'
    : 'block text-xs font-semibold text-slate-700 mb-1.5';

  const preview = formatStructuredName(value, includeSuffix);
  const firstErr = highlightedField === 'firstName';
  const middleErr = highlightedField === 'middleName';
  const lastErr = highlightedField === 'lastName';
  const suffixErr = highlightedField === 'suffix';

  return (
    <div
      className={
        compact
          ? 'p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3'
          : 'space-y-3.5'
      }
    >
      <div className="space-y-1">
        <p
          className={
            compact ? 'text-xs font-bold text-slate-900' : 'text-sm font-bold text-slate-900'
          }
        >
          {title} <span className="text-rose-600">*</span>
        </p>
        {preview && (
          <p className="text-xs font-medium text-slate-500 leading-snug break-words">
            Full Name: <strong className="text-slate-900">{preview}</strong>
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3">
        {/* First Name */}
        <div
          id={fieldIdPrefix ? `${fieldIdPrefix}-firstName` : undefined}
          className={
            firstErr
              ? 'scroll-mt-28 p-2.5 -m-2.5 rounded-xl bg-rose-50/70 border border-rose-300'
              : 'scroll-mt-28'
          }
        >
          <label className={labelCls}>
            First Name <span className="text-rose-600">*</span>
          </label>
          <input
            type="text"
            required
            aria-invalid={firstErr || undefined}
            value={value.firstName}
            onChange={(e) => onChange({ ...value, firstName: e.target.value })}
            placeholder={includeSuffix ? 'e.g., Juan' : 'e.g., Maria'}
            className={`${baseInputCls} ${getInputBorderCls(firstErr)} bg-white`}
          />
          {firstErr && (
            <p className="mt-1.5 text-xs font-semibold text-rose-700">
              Please enter First Name.
            </p>
          )}
        </div>

        {/* Middle Name + Not Applicable Tick Mark */}
        <div
          id={fieldIdPrefix ? `${fieldIdPrefix}-middleName` : undefined}
          className={
            middleErr
              ? 'scroll-mt-28 p-2.5 -m-2.5 rounded-xl bg-rose-50/80 border border-rose-300'
              : 'scroll-mt-28'
          }
        >
          <div className={`flex flex-wrap items-center justify-between gap-2 ${compact ? 'mb-1' : 'mb-1.5'}`}>
            <label
              className={
                compact
                  ? 'text-[11px] font-semibold text-slate-700'
                  : 'text-xs font-semibold text-slate-700'
              }
            >
              Middle Name <span className="text-rose-600">*</span>
            </label>
            <label
              className={`inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none px-2.5 py-1 rounded-lg border transition ${
                middleErr
                  ? 'bg-rose-100 border-rose-400 text-rose-900 ring-2 ring-rose-200'
                  : value.middleNameNA
                  ? 'bg-slate-900/5 border-slate-300 text-slate-900'
                  : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={value.middleNameNA}
                onChange={(e) =>
                  onChange({
                    ...value,
                    middleNameNA: e.target.checked,
                    middleName: e.target.checked ? '' : value.middleName,
                  })
                }
                className={`w-4 h-4 rounded cursor-pointer ${
                  middleErr ? 'accent-rose-600' : 'accent-slate-900'
                }`}
              />
              <span>Not Applicable</span>
            </label>
          </div>
          <input
            type="text"
            required={!value.middleNameNA}
            disabled={value.middleNameNA}
            aria-invalid={middleErr || undefined}
            value={value.middleNameNA ? '' : value.middleName}
            onChange={(e) => onChange({ ...value, middleName: e.target.value })}
            placeholder={value.middleNameNA ? 'Not Applicable' : 'e.g., Santos'}
            className={`${baseInputCls} ${getInputBorderCls(middleErr)} ${
              value.middleNameNA ? 'bg-slate-100 text-slate-400' : 'bg-white'
            }`}
          />
          {middleErr && (
            <p className="mt-1.5 text-xs font-semibold text-rose-700">
              Enter Middle Name or check &ldquo;Not Applicable&rdquo; above.
            </p>
          )}
        </div>

        {/* Last Name */}
        <div
          id={fieldIdPrefix ? `${fieldIdPrefix}-lastName` : undefined}
          className={
            lastErr
              ? 'scroll-mt-28 p-2.5 -m-2.5 rounded-xl bg-rose-50/70 border border-rose-300'
              : 'scroll-mt-28'
          }
        >
          <label className={labelCls}>
            Last Name <span className="text-rose-600">*</span>
          </label>
          <input
            type="text"
            required
            aria-invalid={lastErr || undefined}
            value={value.lastName}
            onChange={(e) => onChange({ ...value, lastName: e.target.value })}
            placeholder={includeSuffix ? 'e.g., Dela Cruz' : 'e.g., Reyes'}
            className={`${baseInputCls} ${getInputBorderCls(lastErr)} bg-white`}
          />
          {lastErr && (
            <p className="mt-1.5 text-xs font-semibold text-rose-700">
              Please enter Last Name.
            </p>
          )}
        </div>

        {/* Suffix + Not Applicable Tick Mark (Groom only) */}
        {includeSuffix && (
          <div
            id={fieldIdPrefix ? `${fieldIdPrefix}-suffix` : undefined}
            className={
              suffixErr
                ? 'scroll-mt-28 p-2.5 -m-2.5 rounded-xl bg-rose-50/80 border border-rose-300'
                : 'scroll-mt-28'
            }
          >
            <div className={`flex flex-wrap items-center justify-between gap-2 ${compact ? 'mb-1' : 'mb-1.5'}`}>
              <label
                className={
                  compact
                    ? 'text-[11px] font-semibold text-slate-700'
                    : 'text-xs font-semibold text-slate-700'
                }
              >
                Suffix <span className="text-rose-600">*</span>
              </label>
              <label
                className={`inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none px-2.5 py-1 rounded-lg border transition ${
                  suffixErr
                    ? 'bg-rose-100 border-rose-400 text-rose-900 ring-2 ring-rose-200'
                    : value.suffixNA
                    ? 'bg-slate-900/5 border-slate-300 text-slate-900'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={value.suffixNA}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      suffixNA: e.target.checked,
                      suffix: e.target.checked ? '' : value.suffix,
                    })
                  }
                  className={`w-4 h-4 rounded cursor-pointer ${
                    suffixErr ? 'accent-rose-600' : 'accent-slate-900'
                  }`}
                />
                <span>Not Applicable</span>
              </label>
            </div>
            <input
              type="text"
              required={!value.suffixNA}
              disabled={value.suffixNA}
              aria-invalid={suffixErr || undefined}
              value={value.suffixNA ? '' : value.suffix}
              onChange={(e) => onChange({ ...value, suffix: e.target.value })}
              placeholder={value.suffixNA ? 'Not Applicable' : 'e.g., Jr., Sr., III'}
              className={`${baseInputCls} ${getInputBorderCls(suffixErr)} ${
                value.suffixNA ? 'bg-slate-100 text-slate-400' : 'bg-white'
              }`}
            />
            {suffixErr && (
              <p className="mt-1.5 text-xs font-semibold text-rose-700">
                Enter Suffix (e.g., Jr., Sr., III) or check &ldquo;Not Applicable&rdquo; above.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
