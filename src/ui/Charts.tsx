import { useState } from 'preact/hooks';
import type { TornadoBar } from '../model/sensitivity';
import type { YearRow } from '../model/types';
import { fmtEur, fmtNum, fmtSigned } from './format';

/** „schöne“ Achsenschritte */
function niceTicks(min: number, max: number, count = 5): number[] {
  const span = max - min || 1;
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => span / x <= count) ?? raw;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let t = start; t < max + step * 0.999; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  return ticks;
}

const fmtK = (x: number) => (Math.abs(x) >= 1000 ? `${fmtNum(x / 1000, 0)}k` : fmtNum(x, 0));

/** Kumulierte Kosten über die Jahre – zwei Linien, Crosshair-Tooltip. */
export function CumulativeChart({ rows, breakEven, iceName, evName }: { rows: YearRow[]; breakEven: number | null; iceName: string; evName: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 280;
  const m = { t: 16, r: 96, b: 32, l: 48 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const n = rows.length - 1;
  const vals = rows.flatMap((r) => [r.iceCumulative, r.evCumulative, r.iceCumulative - r.ice.residual, r.evCumulative - r.ev.residual]);
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(...vals));
  const yMin = ticks[0]!;
  const yMax = ticks.at(-1)!;
  const x = (yr: number) => m.l + (n === 0 ? 0 : (yr / n) * iw);
  const y = (v: number) => m.t + ih - ((v - yMin) / (yMax - yMin)) * ih;
  // Restwert fällt beim Verkauf am Ende an → als senkrechte Stufe im letzten Jahr zeichnen
  const path = (key: 'iceCumulative' | 'evCumulative') => {
    const v = key === 'iceCumulative' ? 'ice' : 'ev';
    const pts = rows.map((r, i) => {
      const beforeSale = i === rows.length - 1 ? r[key] - r[v].residual : r[key];
      return `${i ? 'L' : 'M'}${x(r.year)},${y(beforeSale)}`;
    });
    const end = rows.at(-1)!;
    return pts.join('') + `L${x(end.year)},${y(end[key])}`;
  };
  const last = rows.at(-1)!;
  const xTicks = rows.filter((r) => n <= 12 || r.year % Math.ceil(n / 10) === 0);
  const h = hover === null ? null : rows[hover]!;

  // Endlabels nicht überlappen lassen
  let yIce = y(last.iceCumulative);
  let yEv = y(last.evCumulative);
  if (Math.abs(yIce - yEv) < 14) {
    const mid = (yIce + yEv) / 2;
    const sign = yIce < yEv ? -1 : 1;
    yIce = mid + sign * 7;
    yEv = mid - sign * 7;
  }

  return (
    <figure class="chart">
      <figcaption>Kumulierte Kosten (Kauf im Jahr 0, Restwert im letzten Jahr)</figcaption>
      <div class="legend">
        <span><i class="sw sw-ice" />{iceName}</span>
        <span><i class="sw sw-ev" />{evName}</span>
      </div>
      <div class="chart-wrap">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Kumulierte Kosten je Jahr"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const svg = e.currentTarget as SVGSVGElement;
            const rect = svg.getBoundingClientRect();
            const px = ((e.clientX - rect.left) / rect.width) * W;
            const yr = Math.round(((px - m.l) / iw) * n);
            setHover(yr >= 0 && yr <= n ? yr : null);
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line class="gridline" x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} />
              <text class="tick" x={m.l - 6} y={y(t)} text-anchor="end" dominant-baseline="middle">
                {fmtK(t)}
              </text>
            </g>
          ))}
          {xTicks.map((r) => (
            <text key={r.year} class="tick" x={x(r.year)} y={H - 10} text-anchor="middle">
              {r.year}
            </text>
          ))}
          {breakEven !== null && breakEven > 0 && (
            <g>
              <line class="marker" x1={x(breakEven)} x2={x(breakEven)} y1={m.t} y2={m.t + ih} />
              <text class="tick" x={x(breakEven) + 4} y={m.t + 10}>
                Break-even {fmtNum(breakEven, 1)} J.
              </text>
            </g>
          )}
          <path class="line line-ice" d={path('iceCumulative')} />
          <path class="line line-ev" d={path('evCumulative')} />
          <text class="direct" x={x(n) + 6} y={yIce} dominant-baseline="middle">
            {fmtEur(last.iceCumulative)}
          </text>
          <text class="direct" x={x(n) + 6} y={yEv} dominant-baseline="middle">
            {fmtEur(last.evCumulative)}
          </text>
          {h && (
            <g>
              <line class="crosshair" x1={x(h.year)} x2={x(h.year)} y1={m.t} y2={m.t + ih} />
              <circle class="dot dot-ice" cx={x(h.year)} cy={y(h.iceCumulative)} r={4} />
              <circle class="dot dot-ev" cx={x(h.year)} cy={y(h.evCumulative)} r={4} />
            </g>
          )}
        </svg>
        {h && (
          <div class="tooltip" style={{ left: `${(x(h.year) / W) * 100}%` }}>
            <strong>Jahr {h.year}</strong>
            <div><i class="sw sw-ice" />{fmtEur(h.iceCumulative)}</div>
            <div><i class="sw sw-ev" />{fmtEur(h.evCumulative)}</div>
            <div class="muted">Differenz {fmtSigned(h.iceCumulative - h.evCumulative)}</div>
          </div>
        )}
      </div>
    </figure>
  );
}

/** Tornado: wie stark ändert ±20 % je Parameter den Vorteil des E-Autos? */
export function TornadoChart({ bars, base, delta }: { bars: TornadoBar[]; base: number; delta: number }) {
  const shown = bars.slice(0, 10);
  const W = 640;
  const rowH = 26;
  const m = { t: 24, r: 16, b: 8, l: 210 };
  const H = m.t + m.b + shown.length * rowH;
  const iw = W - m.l - m.r;
  const ext = shown.flatMap((b) => [b.low, b.high]).concat(base, 0);
  const lo = Math.min(...ext);
  const hi = Math.max(...ext);
  const pad = (hi - lo) * 0.05 || 1;
  const x = (v: number) => m.l + ((v - lo + pad) / (hi - lo + 2 * pad)) * iw;

  return (
    <figure class="chart">
      <figcaption>
        Was bewegt das Ergebnis? Jeder Wert einzeln um ±{fmtNum(delta * 100, 0)} % verändert. Die Linie ist der aktuelle Vorteil des E-Autos (
        {fmtSigned(base)}).
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sensitivitätsanalyse">
        <line class="zero" x1={x(0)} x2={x(0)} y1={m.t - 6} y2={H - m.b} />
        <text class="tick" x={x(0)} y={m.t - 10} text-anchor="middle">0 €</text>
        {shown.map((b, i) => {
          const yy = m.t + i * rowH;
          const a = Math.min(b.low, b.high);
          const z = Math.max(b.low, b.high);
          return (
            <g key={b.param.id}>
              <title>
                {`${b.param.label}: −${delta * 100} % → ${fmtSigned(b.low)}, +${delta * 100} % → ${fmtSigned(b.high)}`}
              </title>
              <text class="label" x={m.l - 8} y={yy + rowH / 2} text-anchor="end" dominant-baseline="middle">
                {b.param.label}
              </text>
              <rect class="bar" x={x(a)} y={yy + 4} width={Math.max(x(z) - x(a), 2)} height={rowH - 8} rx={3} />
              <text class="tick" x={x(b.low) + (b.low < b.high ? -4 : 4)} y={yy + rowH / 2} text-anchor={b.low < b.high ? 'end' : 'start'} dominant-baseline="middle">
                −
              </text>
              <text class="tick" x={x(b.high) + (b.high > b.low ? 4 : -4)} y={yy + rowH / 2} text-anchor={b.high > b.low ? 'start' : 'end'} dominant-baseline="middle">
                +
              </text>
            </g>
          );
        })}
        <line class="marker" x1={x(base)} x2={x(base)} y1={m.t - 6} y2={H - m.b} />
      </svg>
      <details class="small">
        <summary>Als Tabelle</summary>
      <table class="data-table">
        <thead>
          <tr>
            <th>Parameter</th>
            <th>−{delta * 100} %</th>
            <th>+{delta * 100} %</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((b) => (
            <tr key={b.param.id}>
              <td>{b.param.label}</td>
              <td>{fmtSigned(b.low)}</td>
              <td>{fmtSigned(b.high)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </details>
    </figure>
  );
}
