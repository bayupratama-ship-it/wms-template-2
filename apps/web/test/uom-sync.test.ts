import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { UOM_OPTIONS } from '@/features/master-products/services/uom';

/**
 * Selama endpoint GET /api/v1/master/uom belum ada, dropdown UOM memakai daftar hardcode FE.
 * Tes ini memastikan daftar itu == seed `uom` (kode yang tak ada di DB → 400 UOM_NOT_FOUND saat simpan).
 * Hapus tes ini setelah dropdown memakai endpoint.
 */
const root = path.resolve(import.meta.dirname, '../../..');
const seed = readFileSync(path.join(root, 'packages/db/seed/seed.sql'), 'utf8');
const section = seed.slice(
  seed.indexOf('INSERT INTO uom'),
  seed.indexOf('ON CONFLICT (code)', seed.indexOf('INSERT INTO uom')),
);
const seedUom = [...section.matchAll(/\('([A-Z0-9_-]+)',\s*'([^']+)'\)/g)].map((m) => ({
  code: m[1]!,
  name: m[2]!,
}));

describe('UOM hardcode FE ↔ seed', () => {
  it('kode & nama sama persis', () => {
    expect(seedUom.length).toBeGreaterThan(0);
    expect([...UOM_OPTIONS]).toEqual(seedUom);
  });
});
