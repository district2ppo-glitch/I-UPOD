import React, { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import {
  autoFormatMmDdYyyyInput,
  formatDateMmDdYyyy,
  parseMmDdYyyyToIso,
} from '../utils/dateFormat';

export interface DateInputMmDdYyyyProps {
  value: string; // canonical YYYY-MM-DD (or '')
  onChange: (isoDate: string) => void;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  min?: string; // canonical YYYY-MM-DD
  max?: string; // canonical YYYY-MM-DD
  placeholder?: string;
  className?: string;
  'aria-label'?: string;
  title?: string;
}

/**
 * Locale-independent MM/DD/YYYY date input.
 * - Always displays & accepts typed MM/DD/YYYY (auto-inserts slashes as you type)
 * - Includes an integrated calendar picker button (using native date picker)
 * - Emits and receives canonical ISO YYYY-MM-DD values for rock-solid storage & sorting
 */
export const DateInputMmDdYyyy: React.FC<DateInputMmDdYyyyProps> = ({
  value,
  onChange,
  id,
  name,
  required = false,
  disabled = false,
  min,
  max,
  placeholder = 'MM/DD/YYYY',
  className = 'w-full p-2.5 border border-slate-300 rounded-lg bg-white font-mono-tabular',
  'aria-label': ariaLabel,
  title,
}) => {
  const [text, setText] = useState<string>(() => formatDateMmDdYyyy(value));
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const nativePickerRef = useRef<HTMLInputElement | null>(null);

  // Sync external ISO value changes (e.g., reset form, edit row, calendar picker selection)
  useEffect(() => {
    const formatted = formatDateMmDdYyyy(value);
    setText((prev) => {
      if (!value && prev && parseMmDdYyyyToIso(prev) === null) {
        // Don't clobber partial typing while user is still entering digits
        return prev;
      }
      return formatted;
    });
  }, [value]);

  const validateAgainstBounds = (iso: string): string => {
    if (min && iso < min) {
      return `Date must be on or after ${formatDateMmDdYyyy(min)}.`;
    }
    if (max && iso > max) {
      return `Date must be on or before ${formatDateMmDdYyyy(max)}.`;
    }
    return '';
  };

  const applyCustomValidity = (rawText: string) => {
    const el = textInputRef.current;
    if (!el) return;
    const trimmed = rawText.trim();
    if (!trimmed) {
      el.setCustomValidity('');
      return;
    }
    const iso = parseMmDdYyyyToIso(trimmed);
    if (!iso) {
      el.setCustomValidity('Please enter a valid date in MM/DD/YYYY format.');
      return;
    }
    el.setCustomValidity(validateAgainstBounds(iso));
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextText = autoFormatMmDdYyyyInput(e.target.value, text);
    setText(nextText);

    if (!nextText.trim()) {
      applyCustomValidity('');
      onChange('');
      return;
    }

    const iso = parseMmDdYyyyToIso(nextText);
    if (iso) {
      const boundErr = validateAgainstBounds(iso);
      if (textInputRef.current) {
        textInputRef.current.setCustomValidity(boundErr);
      }
      if (!boundErr) {
        onChange(iso);
      }
    } else if (nextText.length >= 10) {
      applyCustomValidity(nextText);
    } else if (textInputRef.current) {
      textInputRef.current.setCustomValidity('');
    }
  };

  const handleBlur = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      applyCustomValidity('');
      if (value) onChange('');
      return;
    }
    const iso = parseMmDdYyyyToIso(trimmed);
    if (iso) {
      const boundErr = validateAgainstBounds(iso);
      if (textInputRef.current) textInputRef.current.setCustomValidity(boundErr);
      setText(formatDateMmDdYyyy(iso));
      if (!boundErr && iso !== value) {
        onChange(iso);
      }
    } else {
      applyCustomValidity(trimmed);
    }
  };

  const openNativePicker = () => {
    if (disabled) return;
    const picker = nativePickerRef.current;
    if (!picker) return;
    try {
      if (typeof (picker as any).showPicker === 'function') {
        (picker as any).showPicker();
      } else {
        picker.focus();
        picker.click();
      }
    } catch {
      picker.focus();
      picker.click();
    }
  };

  const handleNativePickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const iso = e.target.value; // always YYYY-MM-DD from native picker
    if (!iso) {
      setText('');
      applyCustomValidity('');
      onChange('');
      return;
    }
    const formatted = formatDateMmDdYyyy(iso);
    setText(formatted);
    if (textInputRef.current) {
      textInputRef.current.setCustomValidity(validateAgainstBounds(iso));
    }
    onChange(iso);
  };

  return (
    <div className="relative w-full">
      <input
        ref={textInputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        required={required}
        disabled={disabled}
        maxLength={10}
        value={text}
        onChange={handleTextChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        title={title || 'Enter date as MM/DD/YYYY or click calendar icon'}
        className={`${className} pr-9 font-mono-tabular`}
      />

      {/* Hidden native date picker triggered by the calendar button */}
      <input
        ref={nativePickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        min={min}
        max={max}
        value={value || ''}
        onChange={handleNativePickerChange}
        className="sr-only pointer-events-none"
      />

      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        onClick={openNativePicker}
        aria-label="Open calendar date picker"
        title="Pick date from calendar (MM/DD/YYYY)"
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer disabled:opacity-40"
      >
        <Calendar className="w-4 h-4" />
      </button>
    </div>
  );
};
