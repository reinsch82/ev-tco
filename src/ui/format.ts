const eur0 = new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2 = new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (d: number) => new Intl.NumberFormat('de-AT', { maximumFractionDigits: d });

export const fmtEur = (x: number) => eur0.format(Math.round(x));
export const fmtEur2 = (x: number) => eur2.format(x);
export const fmtNum = (x: number, digits = 1) => num(digits).format(x);
export const fmtSigned = (x: number) => (x > 0 ? '+' : '') + fmtEur(x);
export const fmtDate = (t: number | string) =>
  new Date(t).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' });
export const fmtDay = (t: string) => new Date(t).toLocaleDateString('de-AT', { dateStyle: 'medium' });
