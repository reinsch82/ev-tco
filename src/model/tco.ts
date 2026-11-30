import { evMotorTax, iceMotorTax } from './motorTax';
import { effectiveInsurance } from './insurance';
import { effectiveResidualPct, MAX_DATA_YEARS } from './residual';
import type { CostBreakdown, EvVehicle, IceVehicle, Scenario, TcoResult, VehicleResult, YearRow } from './types';

const emptyBreakdown = (): CostBreakdown => ({
  purchase: 0,
  energy: 0,
  maintenance: 0,
  tyres: 0,
  insurance: 0,
  motorTax: 0,
  thgBonus: 0,
  wallbox: 0,
  residual: 0,
  interest: 0,
});

export const sumBreakdown = (b: CostBreakdown): number =>
  b.purchase + b.energy + b.maintenance + b.tyres + b.insurance + b.motorTax + b.thgBonus + b.wallbox + b.residual + b.interest;

function addInto(target: CostBreakdown, add: CostBreakdown): void {
  for (const k of Object.keys(target) as (keyof CostBreakdown)[]) target[k] += add[k];
}

/** Gewichteter Strompreis; Anteile werden auf 100 % normiert. */
export function blendedElectricityPrice(s: Scenario): number {
  const total = s.charging.reduce((a, c) => a + Math.max(c.sharePct, 0), 0);
  if (total <= 0) return 0;
  return s.charging.reduce((a, c) => a + (Math.max(c.sharePct, 0) / total) * c.pricePerKwh, 0);
}

export function effectiveIceConsumption(v: IceVehicle): number {
  return v.consumptionWltp * (1 + v.realWorldSurchargePct / 100);
}

export function effectiveEvConsumption(v: EvVehicle): number {
  return v.consumptionWltp * (1 + v.realWorldSurchargePct / 100) * (1 + v.extraChargingLossPct / 100);
}

function motorTaxPerYear(s: Scenario, v: IceVehicle | EvVehicle, warnings: string[]): number {
  if (v.motorTax.mode === 'manual') return v.motorTax.perYear;
  const r =
    v.kind === 'ice'
      ? iceMotorTax(v.powerKw, v.co2GPerKm, s.firstRegistrationYear)
      : evMotorTax(v.powerKw, v.curbWeightKg);
  warnings.push(...r.warnings);
  return r.perYear;
}

/**
 * Gesamtkosten (TCO) beider Fahrzeuge über die Haltedauer.
 *
 * Modell:
 *  - Jahr 0: Kaufpreis (+ Wallbox beim E-Auto)
 *  - Jahr 1..n: Energie, Wartung, Reifen, Versicherung, mot. VersSt, THG-Prämie
 *  - Jahr n: Restwert als Erlös (berechnet aus Alter/km oder manuell, siehe residual.ts)
 *  - Energiepreise wachsen jährlich mit der angegebenen Rate (Jahr 1 = Ausgangspreis)
 *  - optional entgangene Zinsen (Opportunitätskosten): Jedes Jahr wird der Zins auf das bis dahin
 *    gebundene Geld (kumulierte Kosten) als eigene Kostenzeile angesetzt. Die Summe ist damit der
 *    Endwert am Ende der Haltedauer (= Barwert · (1+r)^n); Reihung und Break-even wie beim Barwert.
 */
export function computeTco(s: Scenario): TcoResult {
  const warnings: string[] = [];
  const years = Math.max(1, Math.round(s.years));
  const rate = s.discountRatePct / 100;

  const shareSum = s.charging.reduce((a, c) => a + c.sharePct, 0);
  if (Math.abs(shareSum - 100) > 0.5) {
    warnings.push(`Die Ladeanteile ergeben ${shareSum.toFixed(0)} % statt 100 % – sie werden anteilig normiert.`);
  }
  const hasHomeCharging = s.charging.some((c) => (c.id === 'home' || c.id === 'homePv') && c.sharePct > 0);
  if (hasHomeCharging && s.wallboxCost === 0) {
    warnings.push('Laden zu Hause ist eingeplant, aber keine Wallbox-Kosten angesetzt.');
  }

  const iceConsumption = effectiveIceConsumption(s.ice);
  const evConsumption = effectiveEvConsumption(s.ev);
  const electricity = blendedElectricityPrice(s);
  const iceTax = motorTaxPerYear(s, s.ice, warnings);
  const evTax = motorTaxPerYear(s, s.ev, warnings);
  const iceInsurance = effectiveInsurance(s, 'ice');
  const evInsurance = effectiveInsurance(s, 'ev');
  const iceResidualPct = effectiveResidualPct(s, 'ice');
  const evResidualPct = effectiveResidualPct(s, 'ev');
  if (s.residual.mode === 'computed' && years > MAX_DATA_YEARS) {
    warnings.push(`Restwert nach ${years} Jahren ist fortgeschrieben – Marktdaten gibt es nur bis ${MAX_DATA_YEARS} Jahre.`);
  }

  const rows: YearRow[] = [];
  const iceTotal = emptyBreakdown();
  const evTotal = emptyBreakdown();

  for (let y = 0; y <= years; y++) {
    const ice = emptyBreakdown();
    const ev = emptyBreakdown();
    const prev = rows[rows.length - 1];
    if (y === 0) {
      ice.purchase = s.ice.purchasePrice;
      ev.purchase = s.ev.purchasePrice;
      ev.wallbox = s.wallboxCost;
    } else {
      const fuelPrice = s.fuelPricePerLiter * Math.pow(1 + s.fuelPriceGrowthPct / 100, y - 1);
      const elPrice = electricity * Math.pow(1 + s.electricityPriceGrowthPct / 100, y - 1);
      const hundreds = s.kmPerYear / 100;

      ice.energy = hundreds * iceConsumption * fuelPrice;
      ice.maintenance = s.ice.maintenancePerYear;
      ice.tyres = s.ice.tyresPerYear;
      ice.insurance = iceInsurance;
      ice.motorTax = iceTax;

      ev.energy = hundreds * evConsumption * elPrice;
      ev.maintenance = s.ev.maintenancePerYear;
      ev.tyres = s.ev.tyresPerYear;
      ev.insurance = evInsurance;
      ev.motorTax = evTax;
      ev.thgBonus = -s.thgBonusPerYear;

      if (y === years) {
        ice.residual = -s.ice.purchasePrice * (iceResidualPct / 100);
        ev.residual = -s.ev.purchasePrice * (evResidualPct / 100);
      }
      ice.interest = rate * prev!.iceCumulative;
      ev.interest = rate * prev!.evCumulative;
    }
    addInto(iceTotal, ice);
    addInto(evTotal, ev);
    rows.push({
      year: y,
      ice,
      ev,
      iceCumulative: (prev?.iceCumulative ?? 0) + sumBreakdown(ice),
      evCumulative: (prev?.evCumulative ?? 0) + sumBreakdown(ev),
    });
  }

  const totalKm = s.kmPerYear * years;
  const vehicleResult = (
    b: CostBreakdown,
    consumption: number,
    price: number,
    tax: number,
  ): VehicleResult => {
    const total = sumBreakdown(b);
    return {
      breakdown: b,
      total,
      perKm: totalKm > 0 ? total / totalKm : 0,
      energyPer100Km: consumption * price,
      effectiveConsumption: consumption,
      motorTaxPerYear: tax,
    };
  };

  const ice = vehicleResult(iceTotal, iceConsumption, s.fuelPricePerLiter, iceTax);
  const ev = vehicleResult(evTotal, evConsumption, electricity, evTax);

  return {
    rows,
    ice,
    ev,
    advantageEv: ice.total - ev.total,
    breakEvenYear: findBreakEven(rows),
    blendedElectricityPrice: electricity,
    warnings,
  };
}

/** Erster (linear interpolierter) Zeitpunkt, ab dem das E-Auto kumuliert nicht teurer ist. */
function findBreakEven(rows: YearRow[]): number | null {
  const gap = (r: YearRow) => r.evCumulative - r.iceCumulative;
  if (gap(rows[0]!) <= 0) return 0;
  for (let i = 1; i < rows.length; i++) {
    const g0 = gap(rows[i - 1]!);
    const g1 = gap(rows[i]!);
    if (g1 <= 0) {
      const frac = g0 / (g0 - g1);
      return rows[i - 1]!.year + frac;
    }
  }
  return null;
}
