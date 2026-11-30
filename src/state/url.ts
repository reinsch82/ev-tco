import type { Scenario } from '../model/types';
import { normalizeScenario } from './scenario';

const PREFIX = '#s=';

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function encodeScenarioHash(s: Scenario): string {
  return PREFIX + toBase64Url(JSON.stringify(s));
}

export function decodeScenarioHash(hash: string): Scenario | null {
  if (!hash.startsWith(PREFIX)) return null;
  try {
    return normalizeScenario(JSON.parse(fromBase64Url(hash.slice(PREFIX.length))));
  } catch {
    return null;
  }
}
