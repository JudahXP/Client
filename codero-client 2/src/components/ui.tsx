import { Search, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ACCENT_PRESETS, THEMES, THEME_SWATCHES } from '../lib/constants';
import { titleCaseHint } from '../lib/format';
import type { ThemeName } from '../types';

/* -------------------------------------------------------------------------- */
/* Custom select                                                              */
/* -------------------------------------------------------------------------- */
export type SelectOption = {
  value: string;
  label: string;
  swatch?: string;
};

export function CustomSelect({
  value,
  onChange,
  options,
  placeholder = 'Select',
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const selected = options.find((option) => option.value === value);
  const label = selected?.label ?? placeholder;

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  return (
    <div ref={ref} className={`select ${open ? 'open' : ''} ${disabled ? 'disabled' : ''}`}>
      <button type="button" onClick={() => !disabled && setOpen((v) => !v)}>
        {selected?.swatch && <i className="select-swatch" style={{ background: selected.swatch }} />}
        <span>{label}</span>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="menu">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              className={option.value === value ? 'active' : ''}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
            >
              {option.swatch && <i className="select-swatch" style={{ background: option.swatch }} />}
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Search box with suggestions                                                */
/* -------------------------------------------------------------------------- */
export function SearchSuggest({
  className = '',
  value,
  onChange,
  hints,
  placeholder,
  onEnter,
}: {
  className?: string;
  value: string;
  onChange: (value: string) => void;
  hints: string[];
  placeholder: string;
  onEnter: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLLabelElement | null>(null);
  const q = value.trim().toLowerCase();
  const filtered = hints
    .filter(
      (hint) =>
        !q ||
        hint.toLowerCase().includes(q) ||
        hint.toLowerCase().startsWith(q.slice(0, Math.max(1, q.length - 1)))
    )
    .slice(0, 7);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setFocused(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <label ref={ref} className={`search ${className}`}>
      <Search size={15} />
      <input
        value={value}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setFocused(true);
        }}
        onKeyDown={(e) => e.key === 'Enter' && onEnter()}
      />
      {focused && filtered.length > 0 && (
        <div className="menu suggest-menu">
          {filtered.map((hint) => (
            <button
              type="button"
              key={hint}
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(hint);
                setFocused(false);
                setTimeout(onEnter, 0);
              }}
            >
              {titleCaseHint(hint)}
            </button>
          ))}
        </div>
      )}
    </label>
  );
}

/* -------------------------------------------------------------------------- */
/* Segmented control                                                          */
/* -------------------------------------------------------------------------- */
export function SegmentedTabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="seg" role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          aria-selected={value === option.value}
          className={value === option.value ? 'active' : ''}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Toggle switch                                                              */
/* -------------------------------------------------------------------------- */
export function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`switch ${on ? 'on' : ''}`}
      onClick={onChange}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Modal                                                                      */
/* -------------------------------------------------------------------------- */
export function Modal({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true">
        <button className="modal-x" onClick={onClose} aria-label="Close dialog">
          <X size={15} />
        </button>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
        {children}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Confirm dialog                                                             */
/* -------------------------------------------------------------------------- */
export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Delete',
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal title={title} subtitle={message} onClose={onCancel}>
      <div className="row-end">
        <button className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button className="btn btn--danger" onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* Empty state                                                                */
/* -------------------------------------------------------------------------- */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon size={30} />
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Theme select + accent picker                                               */
/* -------------------------------------------------------------------------- */
export function ThemeSelect({
  value,
  onChange,
}: {
  value: ThemeName;
  onChange: (value: ThemeName) => void;
}) {
  return (
    <CustomSelect
      value={value}
      onChange={(next) => onChange(next as ThemeName)}
      options={THEMES.map((theme) => ({
        value: theme,
        label: theme.charAt(0).toUpperCase() + theme.slice(1),
        swatch: THEME_SWATCHES[theme],
      }))}
    />
  );
}

export function AccentPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="accent-picker">
      {ACCENT_PRESETS.map((color) => (
        <button
          key={color}
          type="button"
          title={color}
          aria-label={`Set accent color ${color}`}
          className={`accent-dot ${value === color ? 'active' : ''}`}
          style={{ background: color }}
          onClick={() => onChange(color)}
        />
      ))}
      <input
        type="color"
        aria-label="Custom accent color"
        value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#2dd4ee'}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
