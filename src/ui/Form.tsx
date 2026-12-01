import { Fragment } from 'preact';
import { useEvTypes } from '../data/evTypes';
import type { FuelPriceData } from '../data/fuelPrices';
import { effectiveInsurance, EV_LIABILITY, ICE_LIABILITY, INSURANCE_SOURCES, KASKO_LABELS, KASKO_PCT_OF_PRICE } from '../model/insurance';
import { evMotorTax, iceMotorTax } from '../model/motorTax';
import { effectiveResidualPct, EV_OUTLOOK_LABELS, FIRST_DROP, KM_RATE, MAX_DATA_YEARS, RESIDUAL_SOURCES, YEAR_RATE } from '../model/residual';
import { CATALOG } from '../model/presets';
import { applyEvType, applyVehicle, evTypeName, mid, PRICE_MAX_AGE_MONTHS, priceAgeMonths, vehicleName } from '../model/vehicles';
import type { ChargingSourceId, EvResidualOutlook, EvVehicle, IceVehicle, KaskoType, Scenario, VehicleBase } from '../model/types';
import { Info, NumField, Section, TextField } from './fields';
import { REPO_URL } from './links';
import { fmtDate, fmtDay, fmtEur, fmtEur2, fmtNum } from './format';

type Update = (fn: (draft: Scenario) => void) => void;

const CHARGING_LABELS: Record<ChargingSourceId, { label: string; hint: string }> = {
  home: { label: 'Zu Hause (Netzstrom)', hint: 'Arbeitspreis inkl. Netz, Abgaben, USt' },
  homePv: { label: 'Zu Hause (eigene PV)', hint: 'entgangene Einspeisevergütung' },
  work: { label: 'Beim Arbeitgeber', hint: 'oft 0 € – Sachbezug beachten' },
  publicAc: { label: 'Öffentlich AC', hint: 'mit Ladekarte meist deutlich unter Ad-hoc-Preis' },
  publicDc: { label: 'Öffentlich DC (Schnellladen)', hint: '' },
};

export function Form({ s, update, fuel }: { s: Scenario; update: Update; fuel: FuelPriceData | null }) {
  const shareSum = s.charging.reduce((a, c) => a + c.sharePct, 0);
  const fuelStats = fuel?.fuels[s.ice.fuel];

  return (
    <div class="form">
      <Section title="Nutzung">
        <div class="grid">
          <NumField label="Fahrleistung" unit="km/Jahr" step={1000} value={s.kmPerYear} onChange={(v) => update((d) => void (d.kmPerYear = v))} />
          <NumField label="Haltedauer" unit="Jahre" min={1} value={s.years} onChange={(v) => update((d) => void (d.years = Math.max(1, Math.round(v))))} />
          <NumField
            label="Erstzulassung"
            unit="Jahr"
            min={2020}
            value={s.firstRegistrationYear}
            onChange={(v) => update((d) => void (d.firstRegistrationYear = Math.round(v)))}
            hint="bestimmt die Steuerabzüge beim Verbrenner"
          />
        </div>
      </Section>

      <div class="vehicles">
        <VehicleForm kind="ice" s={s} update={update} />
        <VehicleForm kind="ev" s={s} update={update} />
      </div>

      <ResidualSection s={s} update={update} />
      <InsuranceSection s={s} update={update} />

      <Section title="Energiepreise">
        <div class="grid">
          <NumField
            label={s.ice.fuel === 'diesel' ? 'Dieselpreis' : 'Benzinpreis (Super)'}
            unit="€/l"
            step={0.01}
            value={s.fuelPricePerLiter}
            onChange={(v) => update((d) => void (d.fuelPricePerLiter = v))}
            hint={
              fuelStats && (
                <>
                  Median {fmtEur2(fuelStats.median)} ({fmtDate(fuel!.updatedAt)}){' '}
                  <button
                    type="button"
                    class="link"
                    onClick={() => update((d) => void (d.fuelPricePerLiter = Math.round(fuelStats.median * 1000) / 1000))}
                  >
                    übernehmen
                  </button>
                </>
              )
            }
          />
          <NumField label="Preisänderung Treibstoff" unit="%/Jahr" min={-50} step={0.5} value={s.fuelPriceGrowthPct} onChange={(v) => update((d) => void (d.fuelPriceGrowthPct = v))} />
          <NumField label="Preisänderung Strom" unit="%/Jahr" min={-50} step={0.5} value={s.electricityPriceGrowthPct} onChange={(v) => update((d) => void (d.electricityPriceGrowthPct = v))} />
        </div>
        {fuel && <p class="small muted">{fuel.note}</p>}
      </Section>

      <Section title="Laden: Wo und zu welchem Preis?">
        <table class="charging">
          <thead>
            <tr>
              <th>Ladeart</th>
              <th>Anteil %</th>
              <th>€/kWh</th>
            </tr>
          </thead>
          <tbody>
            {s.charging.map((c, i) => (
              <tr key={c.id}>
                <td>
                  {CHARGING_LABELS[c.id].label}
                  {CHARGING_LABELS[c.id].hint && <div class="hint">{CHARGING_LABELS[c.id].hint}</div>}
                </td>
                <td>
                  <NumField label="" value={c.sharePct} onChange={(v) => update((d) => void (d.charging[i]!.sharePct = v))} />
                </td>
                <td>
                  <NumField label="" step={0.01} value={c.pricePerKwh} onChange={(v) => update((d) => void (d.charging[i]!.pricePerKwh = v))} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr class={Math.abs(shareSum - 100) > 0.5 ? 'warn' : ''}>
              <td>Summe</td>
              <td>{fmtNum(shareSum, 0)} %</td>
              <td />
            </tr>
          </tfoot>
        </table>
        <div class="grid">
          <NumField label="Wallbox inkl. Installation" unit="€ einmalig" step={100} value={s.wallboxCost} onChange={(v) => update((d) => void (d.wallboxCost = v))} />
          <NumField label="THG-Prämie" unit="€/Jahr" value={s.thgBonusPerYear} onChange={(v) => update((d) => void (d.thgBonusPerYear = v))} />
        </div>
      </Section>

      <Section title="Finanzielles" open={false}>
        <div class="grid">
          <NumField
            label={
              <>
                Zinssatz (entgangene Zinsen)
                <Info title="Warum Zinsen?">
                  <InterestExplainer />
                </Info>
              </>
            }
            unit="% pro Jahr"
            step={0.5}
            value={s.discountRatePct}
            onChange={(v) => update((d) => void (d.discountRatePct = v))}
            hint="Sparzins, erwartete Rendite oder Kreditzins. 0 = einfache Summe ohne Zinsen"
          />
        </div>
      </Section>
    </div>
  );
}

function InterestExplainer() {
  return (
    <>
      <p>
        E-Auto und Verbrenner kosten ihr Geld zu verschiedenen Zeitpunkten: Das E-Auto meist mehr beim Kauf, dafür weniger im Betrieb.
        Geld, das im Auto steckt, bringt keine Zinsen – oder kostet Kreditzinsen, wenn man finanziert.
      </p>
      <p>
        Gerechnet wird jedes Jahr der Zinssatz auf alles, was bis dahin für das Auto ausgegeben wurde (Kaufpreis plus laufende Kosten),
        als Kostenzeile „Entgangene Zinsen“. Die Summe ist also das, was am Ende der Haltedauer auf dem Konto fehlt.
      </p>
      <p>
        Umgekehrt tragen auch die jährlichen Ersparnisse Zinsen. Unterm Strich verschiebt ein höherer Zinssatz den Break-even des Autos,
        das beim Kauf teurer ist, nach hinten. Der Vorteil in Euro am Ende kann trotzdem wachsen, weil alle Beträge Euro am Ende der
        Haltedauer sind, nicht heutige.
      </p>
    </>
  );
}

function VehicleForm({ kind, s, update }: { kind: 'ice' | 'ev'; s: Scenario; update: Update }) {
  const v: IceVehicle | EvVehicle = s[kind];
  const set = (fn: (d: VehicleBase) => void) => update((d) => fn(d[kind]));
  const computedTax =
    v.kind === 'ice' ? iceMotorTax(v.powerKw, v.co2GPerKm, s.firstRegistrationYear) : evMotorTax(v.powerKw, v.curbWeightKg);
  const computed = v.motorTax.mode === 'computed';

  return (
    <Section title={kind === 'ice' ? 'Verbrenner' : 'E-Auto'}>
      <div class={`vehicle vehicle-${kind}`}>
        <CatalogPicker kind={kind} name={v.name} update={update} />
        <TextField label="Modell" value={v.name} onChange={(t) => set((d) => void (d.name = t))} />
        {v.kind === 'ice' && (
          <label class="field">
            <span class="field-label">Kraftstoff</span>
            <select value={v.fuel} onChange={(e) => update((d) => void (d.ice.fuel = (e.target as HTMLSelectElement).value as 'diesel' | 'super'))}>
              <option value="super">Benzin (Super)</option>
              <option value="diesel">Diesel</option>
            </select>
          </label>
        )}
        <NumField label="Kaufpreis inkl. NoVA" unit="€" step={100} value={v.purchasePrice} onChange={(x) => set((d) => void (d.purchasePrice = x))} hint="Listenpreis abzüglich Rabatt" />
        {s.residual.mode === 'manual' ? (
          <NumField
            label={
              <>
                Restwert am Ende
                <Info title="Restwert">
                  <ResidualExplainer />
                </Info>
              </>
            }
            unit="% vom Kaufpreis"
            value={v.residualValuePct}
            onChange={(x) => set((d) => void (d.residualValuePct = Math.min(x, 100)))}
            hint="Größter Unsicherheitsfaktor. 0 = Auto ist am Ende nichts wert"
          />
        ) : (
          <div class="field">
            <span class="field-label">
              Restwert am Ende
              <Info title="So wird der Restwert berechnet">
                <ResidualExplainer />
              </Info>
            </span>
            <span class="computed">
              {fmtNum(effectiveResidualPct(s, kind), 0)} % = {fmtEur((v.purchasePrice * effectiveResidualPct(s, kind)) / 100)}
            </span>
            <span class="hint">berechnet, siehe Abschnitt „Restwert“</span>
          </div>
        )}
        <NumField
          label="Verbrauch WLTP"
          unit={kind === 'ice' ? 'l/100 km' : 'kWh/100 km'}
          step={0.1}
          value={v.consumptionWltp}
          onChange={(x) => set((d) => void (d.consumptionWltp = x))}
        />
        <NumField
          label="Mehrverbrauch real"
          unit="%"
          value={v.realWorldSurchargePct}
          onChange={(x) => set((d) => void (d.realWorldSurchargePct = x))}
          hint={kind === 'ev' ? 'Winter, Autobahn, Vorklimatisieren' : 'Kurzstrecke, Autobahn, Fahrstil'}
        />
        {v.kind === 'ev' && (
          <NumField
            label="Zusätzliche Ladeverluste"
            unit="%"
            value={v.extraChargingLossPct}
            onChange={(x) => update((d) => void (d.ev.extraChargingLossPct = x))}
            hint="WLTP enthält AC-Ladeverluste bereits. Nur bei Bordcomputer-Werten setzen."
          />
        )}
        <NumField label="Wartung/Service" unit="€/Jahr" step={50} value={v.maintenancePerYear} onChange={(x) => set((d) => void (d.maintenancePerYear = x))} />
        <NumField label="Reifen" unit="€/Jahr" step={50} value={v.tyresPerYear} onChange={(x) => set((d) => void (d.tyresPerYear = x))} />
        {s.insurance.mode === 'manual' ? (
          <NumField
            label={
              <>
                Versicherungsprämie
                <Info title="Versicherung">
                  <InsuranceExplainer />
                </Info>
              </>
            }
            unit="€/Jahr"
            step={50}
            value={v.insurancePerYear}
            onChange={(x) => set((d) => void (d.insurancePerYear = x))}
            hint="ohne motorbezogene Versicherungssteuer"
          />
        ) : (
          <div class="field">
            <span class="field-label">
              Versicherungsprämie
              <Info title="So wird die Prämie geschätzt">
                <InsuranceExplainer />
              </Info>
            </span>
            <span class="computed">{fmtEur(effectiveInsurance(s, kind))}/Jahr</span>
            <span class="hint">
              typischer Wert, {KASKO_LABELS[s.insurance.kasko]}, siehe Abschnitt „Versicherung“
            </span>
          </div>
        )}

        <fieldset class="tax">
          <legend>Motorbezogene Versicherungssteuer</legend>
          <label class="radio">
            <input type="radio" checked={computed} onChange={() => set((d) => void (d.motorTax = { mode: 'computed' }))} /> berechnen
          </label>
          <label class="radio">
            <input
              type="radio"
              checked={!computed}
              onChange={() => set((d) => void (d.motorTax = { mode: 'manual', perYear: computedTax.perYear }))}
            />{' '}
            manuell
          </label>
          {computed ? (
            <>
              <NumField
                label={kind === 'ice' ? 'Leistung Verbrennungsmotor' : 'Nenndauerleistung'}
                unit="kW"
                value={v.powerKw}
                onChange={(x) => set((d) => void (d.powerKw = x))}
                hint={kind === 'ev' ? 'Zulassungsschein, nicht die Spitzenleistung' : undefined}
              />
              {v.kind === 'ice' ? (
                <NumField label="CO₂ (WLTP)" unit="g/km" value={v.co2GPerKm} onChange={(x) => update((d) => void (d.ice.co2GPerKm = x))} />
              ) : (
                <NumField label="Eigengewicht" unit="kg" step={10} value={v.curbWeightKg} onChange={(x) => update((d) => void (d.ev.curbWeightKg = x))} />
              )}
              <p class="small">
                = {fmtEur2(computedTax.perMonth)}/Monat, {fmtEur(computedTax.perYear)}/Jahr
              </p>
            </>
          ) : (
            <NumField
              label="Betrag"
              unit="€/Jahr"
              value={v.motorTax.mode === 'manual' ? v.motorTax.perYear : 0}
              onChange={(x) => set((d) => void (d.motorTax = { mode: 'manual', perYear: x }))}
              hint="0, wenn bereits in der Prämie enthalten"
            />
          )}
        </fieldset>
      </div>
    </Section>
  );
}

/**
 * Modell wählen: Katalog mit Listenpreis (Herstellerdaten) und – beim E-Auto – alle Typen aus den
 * niederländischen Zulassungsdaten (nur Steuerdaten, Preis und Verbrauch selbst eintragen).
 */
/** Zulassungszeitraum „2022–2025“ bzw. „2026“ */
const years = ([from, to]: [string, string]) => (from.slice(0, 4) === to.slice(0, 4) ? from.slice(0, 4) : `${from.slice(0, 4)}–${to.slice(0, 4)}`);

function CatalogPicker({ kind, name, update }: { kind: 'ice' | 'ev'; name: string; update: Update }) {
  const options = CATALOG.vehicles.filter((x) => x.kind === kind).sort((a, b) => vehicleName(a).localeCompare(vehicleName(b), 'de'));
  const current = options.find((x) => vehicleName(x) === name);
  // Hook immer aufrufen; für Verbrenner gibt es keine Typenliste
  const evData = useEvTypes();
  const evTypes = kind === 'ev' && evData && evData !== 'error' ? evData.types : [];
  const currentType = current ? undefined : evTypes.find((t) => evTypeName(t) === name);
  const makes = [...new Set(evTypes.map((t) => t.make))];

  return (
    <label class="field">
      <span class="field-label">Modell aus Liste</span>
      <select
        value={current?.id ?? (currentType ? `type:${currentType.id}` : '')}
        onChange={(e) => {
          const value = (e.target as HTMLSelectElement).value;
          const x = options.find((o) => o.id === value);
          if (x) return update((d) => Object.assign(d, applyVehicle(d, x)));
          const t = evTypes.find((o) => `type:${o.id}` === value);
          if (t) update((d) => Object.assign(d, applyEvType(d, t)));
        }}
      >
        <option value="">eigene Eingabe …</option>
        <optgroup label="Mit Listenpreis (Herstellerangaben)">
          {options.map((x) => (
            <option key={x.id} value={x.id}>
              {vehicleName(x)} ({fmtEur(x.priceEur)})
            </option>
          ))}
        </optgroup>
        {kind === 'ev' && !evData && <option disabled>Weitere E-Autos werden geladen …</option>}
        {makes.map((m) => (
          <optgroup key={m} label={`${m} – Zulassungsdaten, ohne Preis`}>
            {evTypes
              .filter((t) => t.make === m)
              .map((t) => (
                <option key={t.id} value={`type:${t.id}`}>
                  {m} {t.name} – {fmtNum(t.maxPowerKw)} kW, 30 min {fmtNum(t.ratedPowerKw)} kW{t.registered && ` (${years(t.registered)})`}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <span class="hint">
        {current ? (
          <>
            {priceAgeMonths(current, new Date()) >= PRICE_MAX_AGE_MONTHS && (
              <strong class="stale">
                Preis möglicherweise veraltet: Preisliste {priceAgeMonths(current, new Date())} Monate alt.{' '}
              </strong>
            )}
            Herstellerangaben, Mittelwert bei Spannen
            {current.sources.map((src) => (
              <Fragment key={src.url}>
                {' · '}
                <a href={src.url} target="_blank" rel="noopener">
                  {src.title}
                </a>{' '}
                (Stand {fmtDay(src.date)})
              </Fragment>
            ))}
            {current.note && <> · {current.note}</>}
          </>
        ) : currentType && evData && evData !== 'error' ? (
          <>
            30-Minuten-Leistung {fmtNum(currentType.ratedPowerKw)} kW{currentType.ratedSummed && ' (Summe der Motoren)'}, Masse{' '}
            {fmtNum(currentType.massEuKg[0], 0)}–{fmtNum(currentType.massEuKg[1], 0)} kg inkl. Fahrer laut{' '}
            <a href={evData.source.url} target="_blank" rel="noopener">
              {evData.source.title}
            </a>{' '}
            (Stand {fmtDay(evData.updatedAt)}
            {currentType.registrations && currentType.registered && (
              <>
                , {fmtNum(currentType.registrations, 0)} Fahrzeuge zugelassen {years(currentType.registered)}
              </>
            )}
            ). Ausführungen mit gleichem Namen können abweichen (Baujahr, Batterie, Motor) – maßgeblich ist die Nenndauerleistung im Zulassungsschein.{' '}
            <strong>Kaufpreis und WLTP-Verbrauch laut Hersteller selbst eintragen.</strong>
            {currentType.consumptionWltp && (
              <>
                {' '}
                WLTP-Verbrauch der zugelassenen Fahrzeuge {fmtNum(mid(currentType.consumptionWltp))} kWh/100 km, oft über der Herstellerangabe:{' '}
                <button type="button" class="link" onClick={() => update((d) => Object.assign(d, applyEvType(d, currentType, true)))}>
                  trotzdem übernehmen
                </button>
              </>
            )}
          </>
        ) : (
          <>
            {kind === 'ev'
              ? `${options.length} Modelle mit Listenpreis, dazu ${evTypes.length || 'alle'} E-Autos aus den niederländischen Zulassungsdaten (nur Steuerdaten).`
              : 'Übernimmt Preis, WLTP-Verbrauch und Steuerdaten.'}{' '}
            Modell fehlt?{' '}
            <a href={`${REPO_URL}#fahrzeugdaten-ergänzen`} target="_blank" rel="noopener">
              Auf GitHub ergänzen
            </a>
          </>
        )}
      </span>
    </label>
  );
}

/** Restwert für beide Antriebe gemeinsam: aus Alter/km berechnen (residual.ts) oder je Fahrzeug eingeben. */
function ResidualSection({ s, update }: { s: Scenario; update: Update }) {
  const computed = s.residual.mode === 'computed';
  const years = Math.max(1, Math.round(s.years));
  return (
    <Section title="Restwert">
      <div class="residual">
        <label class="radio">
          <input type="radio" checked={computed} onChange={() => update((d) => void (d.residual.mode = 'computed'))} /> aus Haltedauer und km
          berechnen
        </label>
        <label class="radio">
          <input
            type="radio"
            checked={!computed}
            onChange={() =>
              update((d) => {
                // aktuelle Werte übernehmen, damit der Wechsel nichts verändert
                d.ice.residualValuePct = Math.round(effectiveResidualPct(d, 'ice'));
                d.ev.residualValuePct = Math.round(effectiveResidualPct(d, 'ev'));
                d.residual.mode = 'manual';
              })
            }
          />{' '}
          je Fahrzeug eingeben
        </label>
        {computed && (
          <>
            <label class="field">
              <span class="field-label">Aussicht E-Auto</span>
              <select
                value={s.residual.evOutlook}
                onChange={(e) => update((d) => void (d.residual.evOutlook = (e.target as HTMLSelectElement).value as EvResidualOutlook))}
              >
                {(Object.keys(EV_OUTLOOK_LABELS) as EvResidualOutlook[]).map((o) => (
                  <option key={o} value={o}>
                    {EV_OUTLOOK_LABELS[o]}
                  </option>
                ))}
              </select>
            </label>
            <p class="small">
              Nach {years} Jahren und {fmtNum(s.kmPerYear * years, 0)} km: Verbrenner {fmtNum(effectiveResidualPct(s, 'ice'), 0)} %, E-Auto{' '}
              {fmtNum(effectiveResidualPct(s, 'ev'), 0)} % des Kaufpreises.
              {years > MAX_DATA_YEARS && <strong> Über {MAX_DATA_YEARS} Jahre gibt es keine Marktdaten – das ist eine Fortschreibung.</strong>}
            </p>
            <p class="small muted">
              Wie wird gerechnet?
              <Info title="So wird der Restwert berechnet">
                <ResidualExplainer />
              </Info>
            </p>
          </>
        )}
      </div>
    </Section>
  );
}

const pct = (x: number) => `${fmtNum(x * 100, 1)} %`;
const perYear = (k: number) => `≈ ${fmtNum((1 - Math.exp(-k)) * 100, 0)} % pro Jahr`;

function SourceLink({ src }: { src: { title: string; url: string } }) {
  return (
    <a href={src.url} target="_blank" rel="noopener">
      {src.title}
    </a>
  );
}

/** Erklärung zum Restwert-Modell; Zahlen kommen direkt aus residual.ts. */
function ResidualExplainer() {
  return (
    <>
      <strong>Restwert = {pct(FIRST_DROP)} × e^(−k × Jahre) × e^(−{fmtNum(KM_RATE, 3)} × km / 10.000)</strong>
      <br />
      Ein Abschlag bei der Zulassung, dann ein gleichmäßiger Wertverlust pro Jahr und pro gefahrenem Kilometer. Diese Form verwenden auch
      Studien zum Wertverlust. Abschlag und km-Einfluss sind für beide Antriebe gleich, nach <SourceLink src={RESIDUAL_SOURCES.roberson} />.
      <table>
        <thead>
          <tr>
            <th />
            <th>k</th>
            <th>kalibriert auf</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Verbrenner</td>
            <td>{fmtNum(YEAR_RATE.ice, 3)}</td>
            <td>
              {perYear(YEAR_RATE.ice)}; Ø 39 % nach 5 Jahren / 75.000 km laut <SourceLink src={RESIDUAL_SOURCES.oeamtc} />
            </td>
          </tr>
          <tr>
            <td>E-Auto mittel</td>
            <td>{fmtNum(YEAR_RATE.ev.base, 3)}</td>
            <td>{perYear(YEAR_RATE.ev.base)}; Ø 31 %, gleiche Quelle (iX1, Kona, ID.3, e-208)</td>
          </tr>
          <tr>
            <td>E-Auto pessimistisch</td>
            <td>{fmtNum(YEAR_RATE.ev.pessimistic, 3)}</td>
            <td>
              {perYear(YEAR_RATE.ev.pessimistic)}; 36,7 % nach 3 Jahren / 60.000 km in Österreich laut <SourceLink src={RESIDUAL_SOURCES.autovista} />
            </td>
          </tr>
          <tr>
            <td>E-Auto optimistisch</td>
            <td>{fmtNum(YEAR_RATE.ev.optimistic, 3)}</td>
            <td>
              {perYear(YEAR_RATE.ev.optimistic)}; nur 2,6 Prozentpunkte unter dem Benziner nach 3 Jahren laut <SourceLink src={RESIDUAL_SOURCES.te} />
            </td>
          </tr>
        </tbody>
      </table>
      <strong>Grenzen:</strong> Marktdaten gibt es bis {MAX_DATA_YEARS} Jahre, längere Haltedauern sind Fortschreibung. Die Quellen beziehen sich auf
      den Listenpreis und auf Händlerwerte; privat verkauft man oft besser. Beim E-Auto kommt ein Teil des Wertverlusts von sinkenden
      Neupreisen und Förderungen, nicht vom Verschleiß. Ein eigenes Modell aus Gebrauchtwageninseraten ist nicht möglich, weil die Börsen das
      Auswerten verbieten.{' '}
      <a href={`${REPO_URL}#restwert`} target="_blank" rel="noopener">
        Details
      </a>
    </>
  );
}

/** Versicherung für beide Antriebe gemeinsam: typische Prämie schätzen (insurance.ts) oder je Fahrzeug eingeben. */
function InsuranceSection({ s, update }: { s: Scenario; update: Update }) {
  const computed = s.insurance.mode === 'computed';
  return (
    <Section title="Versicherung">
      <div class="residual">
        <label class="radio">
          <input type="radio" checked={computed} onChange={() => update((d) => void (d.insurance.mode = 'computed'))} /> typische Prämie schätzen
        </label>
        <label class="radio">
          <input
            type="radio"
            checked={!computed}
            onChange={() =>
              update((d) => {
                d.ice.insurancePerYear = Math.round(effectiveInsurance(d, 'ice'));
                d.ev.insurancePerYear = Math.round(effectiveInsurance(d, 'ev'));
                d.insurance.mode = 'manual';
              })
            }
          />{' '}
          eigenes Angebot eingeben
        </label>
        {computed && (
          <>
            <label class="field">
              <span class="field-label">Umfang</span>
              <select value={s.insurance.kasko} onChange={(e) => update((d) => void (d.insurance.kasko = (e.target as HTMLSelectElement).value as KaskoType))}>
                {(Object.keys(KASKO_LABELS) as KaskoType[]).map((k) => (
                  <option key={k} value={k}>
                    {KASKO_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
            <p class="small">
              Verbrenner {fmtEur(effectiveInsurance(s, 'ice'))}, E-Auto {fmtEur(effectiveInsurance(s, 'ev'))} pro Jahr, ohne motorbezogene
              Steuer. Die eigene Prämie hängt stark von Bonus-Malus, Wohnort und Versicherer ab – ein Angebot einzuholen lohnt sich.
            </p>
            <p class="small muted">
              Wie wird geschätzt?
              <Info title="So wird die Prämie geschätzt">
                <InsuranceExplainer />
              </Info>
            </p>
          </>
        )}
      </div>
    </Section>
  );
}

/** Erklärung zur Prämienschätzung; Zahlen kommen direkt aus insurance.ts. */
function InsuranceExplainer() {
  return (
    <>
      <strong>Typische Jahresprämie für einen Neuwagen</strong> mit niedriger Bonus-Malus-Stufe, inkl. 11 % Versicherungssteuer, ohne
      motorbezogene Versicherungssteuer (die wird separat berechnet).
      <table>
        <tbody>
          <tr>
            <td>Haftpflicht Verbrenner</td>
            <td>
              {fmtEur(ICE_LIABILITY.base)} × (1 + {fmtNum(ICE_LIABILITY.perKwAbove100 * 100, 1)} % je kW über 100), −
              {fmtNum(ICE_LIABILITY.ecoDiscount * 100, 0)} % unter {ICE_LIABILITY.ecoCo2Below} g CO₂/km; begrenzt auf {fmtEur(ICE_LIABILITY.clamp[0])}–
              {fmtEur(ICE_LIABILITY.clamp[1])}
            </td>
          </tr>
          <tr>
            <td>Haftpflicht E-Auto</td>
            <td>
              {fmtEur(EV_LIABILITY.base)} + {fmtEur2(EV_LIABILITY.perKgAbove1500)} je kg Eigengewicht über 1.500 kg; begrenzt auf{' '}
              {fmtEur(EV_LIABILITY.clamp[0])}–{fmtEur(EV_LIABILITY.clamp[1])}. E-Autos werden nach Gewicht eingestuft, nicht nach kW.
            </td>
          </tr>
          <tr>
            <td>Vollkasko</td>
            <td>{fmtNum(KASKO_PCT_OF_PRICE.full, 1)} % des Kaufpreises pro Jahr, für beide Antriebe gleich</td>
          </tr>
          <tr>
            <td>Teilkasko</td>
            <td>{fmtNum(KASKO_PCT_OF_PRICE.partial, 2)} % des Kaufpreises pro Jahr (grob)</td>
          </tr>
        </tbody>
      </table>
      <strong>Quellen:</strong> Haftpflicht kalibriert auf acht Modelle im <SourceLink src={INSURANCE_SOURCES.oeamtcTco} /> (Generali-Tarif,
      Steuer herausgerechnet), Einstufung nach <SourceLink src={INSURANCE_SOURCES.oeamtcTariff} />, Gegenprobe Ø 293 € je Fahrzeug laut{' '}
      <SourceLink src={INSURANCE_SOURCES.vvo} />. Kasko nach <SourceLink src={INSURANCE_SOURCES.vki} />: Ø der fünf günstigsten Angebote 2,2–3,3 %
      des Listenpreises.
      <br />
      <strong>Grenzen:</strong> Die E-Auto-Formel stützt sich auf nur vier Modelle. Zwischen Versicherern liegt beim selben Auto oft mehr als
      Faktor 3; mit Bonus-Malus und Wohnort streut die eigene Prämie etwa zwischen 60 % und 200 % dieses Werts. Ob E-Autos in der Kasko
      teurer sind, ist mangels Daten offen.
    </>
  );
}
