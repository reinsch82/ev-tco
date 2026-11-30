import type { HistoryEntry } from '../state/history';
import { fmtDate, fmtSigned } from './format';

interface Props {
  entries: HistoryEntry[];
  currentKey: string;
  keyOf(e: HistoryEntry): string;
  onLoad(e: HistoryEntry): void;
  onChange(entries: HistoryEntry[]): void;
}

export function History({ entries, currentKey, keyOf, onLoad, onChange }: Props) {
  if (entries.length === 0) {
    return <p class="small muted">Noch keine Einträge. Jede Änderung wird nach kurzer Pause automatisch gespeichert, nur in diesem Browser.</p>;
  }
  const patch = (id: string, p: Partial<HistoryEntry>) => onChange(entries.map((e) => (e.id === id ? { ...e, ...p } : e)));
  return (
    <>
      <ul class="history">
        {entries.map((e) => {
          const active = keyOf(e) === currentKey;
          return (
            <li key={e.id} class={active ? 'active' : ''}>
              <button type="button" class="history-main" onClick={() => onLoad(e)} title="Diese Rechnung laden">
                <span class="history-title">
                  {e.pinned && '📌 '}
                  {e.label ?? `${e.scenario.ice.name} vs. ${e.scenario.ev.name}`}
                </span>
                <span class="small muted">
                  {fmtDate(e.savedAt)} · {e.scenario.kmPerYear.toLocaleString('de-AT')} km × {e.scenario.years} J. · E-Auto {fmtSigned(e.advantageEv)}
                </span>
              </button>
              <span class="history-actions">
                <button type="button" class="icon" title={e.pinned ? 'Lösen' : 'Anheften (wird nie automatisch gelöscht)'} onClick={() => patch(e.id, { pinned: !e.pinned })}>
                  {e.pinned ? '★' : '☆'}
                </button>
                <button
                  type="button"
                  class="icon"
                  title="Umbenennen"
                  onClick={() => {
                    const label = prompt('Name für diese Rechnung', e.label ?? '');
                    if (label !== null) patch(e.id, { label: label.trim() || null, pinned: label.trim() ? true : e.pinned });
                  }}
                >
                  ✎
                </button>
                <button type="button" class="icon" title="Löschen" onClick={() => onChange(entries.filter((x) => x.id !== e.id))}>
                  ✕
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        class="link small"
        onClick={() => {
          if (confirm('Alle nicht angehefteten Einträge löschen?')) onChange(entries.filter((e) => e.pinned));
        }}
      >
        Nicht angeheftete löschen
      </button>
    </>
  );
}
