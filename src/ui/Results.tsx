import { useMemo } from 'preact/hooks';
import { threshold, THRESHOLD_PARAMS, tornado } from '../model/sensitivity';
import type { CostCategory, Scenario, TcoResult } from '../model/types';
import { CumulativeChart, TornadoChart } from './Charts';
import { fmtEur, fmtEur2, fmtNum } from './format';

const CATEGORY_LABELS: [CostCategory, string][] = [
  ['purchase', 'Kaufpreis'],
  ['residual', 'Restwert (Erlös)'],
  ['energy', 'Energie'],
  ['maintenance', 'Wartung'],
  ['tyres', 'Reifen'],
  ['insurance', 'Versicherung'],
  ['motorTax', 'Mot. Versicherungssteuer'],
  ['wallbox', 'Wallbox'],
  ['thgBonus', 'THG-Prämie'],
  ['interest', 'Entgangene Zinsen'],
];

const TORNADO_DELTA = 0.2;

export function Results({ s, r }: { s: Scenario; r: TcoResult }) {
  const bars = useMemo(() => tornado(s, TORNADO_DELTA), [s]);
  const thresholds = useMemo(() => THRESHOLD_PARAMS.map((p) => threshold(s, p)), [s]);
  const evWins = r.advantageEv > 0;
  const km = s.kmPerYear * s.years;

  return (
    <div class="results">
      <div class="headline">
        <div class="hero">
          <div class="hero-label">{evWins ? 'E-Auto günstiger um' : r.advantageEv < 0 ? 'Verbrenner günstiger um' : 'Gleich teuer'}</div>
          <div class="hero-value">{fmtEur(Math.abs(r.advantageEv))}</div>
          <div class="muted">
            über {s.years} Jahre und {fmtNum(km, 0)} km
            {s.discountRatePct > 0 && `, inkl. ${fmtNum(s.discountRatePct, 1)} % entgangener Zinsen`}
          </div>
        </div>
        <div class="stat">
          <div class="muted">Break-even</div>
          <div class="stat-value">
            {r.breakEvenYear === null ? 'nie' : r.breakEvenYear === 0 ? 'sofort' : `${fmtNum(r.breakEvenYear, 1)} Jahre`}
          </div>
        </div>
        <div class="stat">
          <div class="muted">Kosten pro km</div>
          <div class="stat-value">
            <span class="tag tag-ice">{fmtEur2(r.ice.perKm)}</span> <span class="tag tag-ev">{fmtEur2(r.ev.perKm)}</span>
          </div>
        </div>
        <div class="stat">
          <div class="muted">Energie pro 100 km</div>
          <div class="stat-value">
            <span class="tag tag-ice">{fmtEur2(r.ice.energyPer100Km)}</span> <span class="tag tag-ev">{fmtEur2(r.ev.energyPer100Km)}</span>
          </div>
          <div class="small muted">
            {fmtNum(r.ice.effectiveConsumption, 1)} l bzw. {fmtNum(r.ev.effectiveConsumption, 1)} kWh, Strom Ø {fmtEur2(r.blendedElectricityPrice)}/kWh
          </div>
        </div>
      </div>

      {r.warnings.length > 0 && (
        <ul class="warnings">
          {r.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <CumulativeChart rows={r.rows} breakEven={r.breakEvenYear} iceName={s.ice.name} evName={s.ev.name} />

      <h3>Kosten im Detail</h3>
      <table class="data-table breakdown">
        <thead>
          <tr>
            <th />
            <th class="num"><i class="sw sw-ice" />Verbrenner</th>
            <th class="num"><i class="sw sw-ev" />E-Auto</th>
            <th class="num">Differenz</th>
          </tr>
        </thead>
        <tbody>
          {CATEGORY_LABELS.filter(([k]) => r.ice.breakdown[k] !== 0 || r.ev.breakdown[k] !== 0).map(([k, label]) => (
            <tr key={k}>
              <td>{label}</td>
              <td class="num">{fmtEur(r.ice.breakdown[k])}</td>
              <td class="num">{fmtEur(r.ev.breakdown[k])}</td>
              <td class="num">{fmtEur(r.ice.breakdown[k] - r.ev.breakdown[k])}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Summe</td>
            <td class="num">{fmtEur(r.ice.total)}</td>
            <td class="num">{fmtEur(r.ev.total)}</td>
            <td class="num">{fmtEur(r.advantageEv)}</td>
          </tr>
        </tfoot>
      </table>
      <p class="small muted">Differenz positiv = Vorteil E-Auto.</p>

      <h3>Ab wann kippt die Rechnung?</h3>
      <p class="small muted">Alle anderen Werte bleiben gleich. Gesucht ist der Wert, bei dem beide Autos gleich viel kosten.</p>
      <table class="data-table">
        <thead>
          <tr>
            <th>Parameter</th>
            <th class="num">aktuell</th>
            <th class="num">Gleichstand bei</th>
          </tr>
        </thead>
        <tbody>
          {thresholds.map((t) => (
            <tr key={t.param.id}>
              <td>{t.param.label}</td>
              <td class="num">{formatParam(t.current, t.param.unit)}</td>
              <td class="num">{t.breakEven === null ? 'kein Gleichstand' : formatParam(t.breakEven, t.param.unit)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Sensitivität</h3>
      <TornadoChart bars={bars} base={r.advantageEv} delta={TORNADO_DELTA} />
    </div>
  );
}

function formatParam(v: number, unit: string): string {
  switch (unit) {
    case '€':
      return fmtEur(v);
    case '€/l':
    case '€/kWh':
      return `${fmtEur2(v)}${unit.slice(1)}`;
    case '×':
      return `${fmtNum(v * 100, 0)} % des Strompreises`;
    case 'km/Jahr':
      return `${fmtNum(v, 0)} km/Jahr`;
    default:
      return `${fmtNum(v, 1)} ${unit}`;
  }
}
