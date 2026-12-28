import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Node 26 exposes an unavailable storage getter that Vitest 2 can copy onto
// window. Keep browser storage deterministic and isolated from Node's store.
function testStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: key => values.get(String(key)) ?? null,
    setItem: (key, value) => { values.set(String(key), String(value)); },
    removeItem: key => { values.delete(String(key)); },
    key: index => [...values.keys()][index] ?? null,
  };
}
vi.stubGlobal('localStorage', testStorage());
vi.stubGlobal('sessionStorage', testStorage());

afterEach(cleanup);
