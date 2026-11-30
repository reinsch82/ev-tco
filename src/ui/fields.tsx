import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';

interface NumFieldProps {
  label: ComponentChildren;
  value: number;
  onChange(v: number): void;
  unit?: string;
  step?: number;
  min?: number;
  hint?: ComponentChildren;
}

/** Zahlenfeld, das Komma und Punkt akzeptiert und Zwischenstände („1,“) beim Tippen zulässt. */
export function NumField({ label, value, onChange, unit, step = 1, min = 0, hint }: NumFieldProps) {
  const [text, setText] = useState(String(value).replace('.', ','));
  useEffect(() => {
    const parsed = Number(text.replace(',', '.'));
    if (parsed !== value) setText(String(value).replace('.', ','));
  }, [value]);
  return (
    <label class="field">
      <span class="field-label">{label}</span>
      <span class="field-input">
        <input
          inputMode="decimal"
          value={text}
          data-step={step}
          onInput={(e) => {
            const t = (e.target as HTMLInputElement).value;
            setText(t);
            const v = Number(t.replace(/\s/g, '').replace(',', '.'));
            if (t.trim() !== '' && Number.isFinite(v) && v >= min) onChange(v);
          }}
        />
        {unit && <span class="unit">{unit}</span>}
      </span>
      {hint && <span class="hint">{hint}</span>}
    </label>
  );
}

export function TextField({ label, value, onChange }: { label: string; value: string; onChange(v: string): void }) {
  return (
    <label class="field">
      <span class="field-label">{label}</span>
      <span class="field-input">
        <input value={value} onInput={(e) => onChange((e.target as HTMLInputElement).value)} />
      </span>
    </label>
  );
}

export function Section({ title, children, open = true }: { title: string; children: ComponentChildren; open?: boolean }) {
  return (
    <details class="section" open={open}>
      <summary>{title}</summary>
      <div class="section-body">{children}</div>
    </details>
  );
}

/**
 * ⓘ-Symbol, das eine Erklärung auf- und zuklappt. Funktioniert auch innerhalb von <label>,
 * ohne das Eingabefeld zu fokussieren.
 */
export function Info({ title, children }: { title: string; children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        class="info"
        aria-expanded={open}
        aria-label={`${open ? 'Erklärung schließen' : 'Erklärung'}: ${title}`}
        title={title}
        onClick={(e) => {
          e.preventDefault();
          setOpen(!open);
        }}
      >
        i
      </button>
      {open && (
        <span class="info-panel" role="note">
          {children}
        </span>
      )}
    </>
  );
}
