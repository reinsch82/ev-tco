/**
 * Eingabe- und Ergebnistypen des TCO-Modells.
 *
 * Alle Geldbeträge in Euro brutto (inkl. USt), alle Prozentwerte als Zahl
 * (z. B. 20 für 20 %).
 */

export type MotorTaxInput =
  /** aus kW / CO2 / Eigengewicht nach VersStG berechnen */
  | { mode: 'computed' }
  /** fixer Jahresbetrag, z. B. 0 wenn die Steuer schon in der Prämie steckt */
  | { mode: 'manual'; perYear: number };

export interface VehicleBase {
  name: string;
  /** Listenpreis inkl. NoVA und USt, abzüglich Rabatte */
  purchasePrice: number;
  /** Wiederverkaufswert am Ende der Haltedauer in % des Kaufpreises (nur bei residual.mode = manual) */
  residualValuePct: number;
  maintenancePerYear: number;
  tyresPerYear: number;
  /** Haftpflicht/Kasko-Prämie ohne motorbezogene Versicherungssteuer (nur bei insurance.mode = manual) */
  insurancePerYear: number;
  motorTax: MotorTaxInput;
  /** Verbrenner: Leistung des Verbrennungsmotors; E-Auto: Nenndauerleistung (30-min) laut Zulassungsschein */
  powerKw: number;
  /** Normverbrauch laut WLTP (l/100 km bzw. kWh/100 km) */
  consumptionWltp: number;
  /** Aufschlag Realverbrauch gegenüber WLTP in % */
  realWorldSurchargePct: number;
}

export interface IceVehicle extends VehicleBase {
  kind: 'ice';
  fuel: 'diesel' | 'super';
  /** CO2 WLTP in g/km laut Zulassungsschein */
  co2GPerKm: number;
}

export interface EvVehicle extends VehicleBase {
  kind: 'ev';
  /** Eigengewicht laut Zulassungsschein in kg */
  curbWeightKg: number;
  /**
   * Zusätzliche Ladeverluste in %. WLTP-Werte für E-Autos werden ab Steckdose
   * gemessen und enthalten AC-Ladeverluste bereits – nur setzen, wenn der
   * Verbrauch aus dem Bordcomputer stammt.
   */
  extraChargingLossPct: number;
}

export type ChargingSourceId = 'home' | 'homePv' | 'work' | 'publicAc' | 'publicDc';

export interface ChargingSource {
  id: ChargingSourceId;
  /** Anteil an der geladenen Energie in % */
  sharePct: number;
  /** €/kWh (für PV: entgangene Einspeisevergütung) */
  pricePerKwh: number;
}

/** Aussicht für den E-Auto-Restwert (Verbrenner hat eine Kurve) – siehe residual.ts */
export type EvResidualOutlook = 'pessimistic' | 'base' | 'optimistic';

export interface ResidualSettings {
  /** computed: aus Haltedauer und km je Antrieb; manual: residualValuePct je Fahrzeug */
  mode: 'computed' | 'manual';
  evOutlook: EvResidualOutlook;
}

export type KaskoType = 'none' | 'partial' | 'full';

export interface InsuranceSettings {
  /** computed: typische Prämie aus kW bzw. Gewicht und Preis (insurance.ts); manual: insurancePerYear je Fahrzeug */
  mode: 'computed' | 'manual';
  kasko: KaskoType;
}

export interface Scenario {
  /** Schema-Version für localStorage/URL-Migration */
  version: 1;
  kmPerYear: number;
  years: number;
  /** Jahr der Erstzulassung – bestimmt die Abzugsbeträge der mot. VersSt beim Verbrenner */
  firstRegistrationYear: number;
  fuelPricePerLiter: number;
  /** jährliche Preisänderung in % */
  fuelPriceGrowthPct: number;
  electricityPriceGrowthPct: number;
  charging: ChargingSource[];
  /** einmalige Kosten für Wallbox inkl. Installation */
  wallboxCost: number;
  /** THG-Prämie pro Jahr (nur E-Auto) */
  thgBonusPerYear: number;
  /** Zinssatz für entgangene Zinsen (Opportunitätskosten) in %; 0 = einfache Summe. Name aus Kompatibilität mit gespeicherten Szenarien */
  discountRatePct: number;
  residual: ResidualSettings;
  insurance: InsuranceSettings;
  ice: IceVehicle;
  ev: EvVehicle;
}

export interface CostBreakdown {
  purchase: number;
  energy: number;
  maintenance: number;
  tyres: number;
  insurance: number;
  motorTax: number;
  thgBonus: number;
  wallbox: number;
  /** negativer Betrag: Erlös aus Wiederverkauf */
  residual: number;
  /** entgangene Zinsen auf das gebundene Geld (Opportunitätskosten) */
  interest: number;
}

export type CostCategory = keyof CostBreakdown;

export interface YearRow {
  /** 0 = Kauf, 1..n = Nutzungsjahre */
  year: number;
  ice: CostBreakdown;
  ev: CostBreakdown;
  iceCumulative: number;
  evCumulative: number;
}

export interface VehicleResult {
  breakdown: CostBreakdown;
  total: number;
  perKm: number;
  /** Energiekosten pro 100 km im ersten Jahr */
  energyPer100Km: number;
  /** effektiver Verbrauch inkl. Realaufschlag (und Ladeverlusten) */
  effectiveConsumption: number;
  motorTaxPerYear: number;
}

export interface TcoResult {
  rows: YearRow[];
  ice: VehicleResult;
  ev: VehicleResult;
  /** ice.total − ev.total: positiv = E-Auto günstiger */
  advantageEv: number;
  /** Zeitpunkt (Jahre, interpoliert), ab dem das E-Auto kumuliert günstiger ist; null = nie */
  breakEvenYear: number | null;
  /** gewichteter Strompreis €/kWh im ersten Jahr */
  blendedElectricityPrice: number;
  warnings: string[];
}
