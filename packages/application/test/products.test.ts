import { describe, expect, it } from 'vitest';
import type { DomainError } from '@wms/domain';
import { PRODUCT_IMAGE_MAX_BYTES } from '@wms/contracts';
import { createProduct, listProducts, sniffImageType, type UnitOfWork } from '../src';
import { storage, uow, world } from './fakes';

const reason = (p: Promise<unknown>) =>
  p.then(
    () => 'OK',
    (e: DomainError) => `${e.code}/${e.reason ?? ''}`,
  );

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
const png = (size = PNG.length) => ({ bytes: PNG, size });

const deps = (w = world()) => ({ w, uow: uow(w), storage: storage(w) });
const input = {
  name: 'Air Mineral 600 ml',
  uom_code: 'PCS',
  traceability: 'BATCH' as const,
  barcode: '8991234567890',
};

describe('sniffImageType (magic bytes)', () => {
  it('kenali JPEG/PNG/WebP; tolak lainnya', () => {
    expect(sniffImageType(JPG)?.ext).toBe('jpg');
    expect(sniffImageType(PNG)?.ext).toBe('png');
    expect(sniffImageType(WEBP)?.ext).toBe('webp');
    expect(sniffImageType(new TextEncoder().encode('<svg></svg>'))).toBeNull();
  });
});

describe('createProduct', () => {
  it('admin: simpan + gambar → url tersimpan, audit CREATE', async () => {
    const d = deps();
    const p = await createProduct(d, 'u1', input, png());
    expect(p.code).toBe('PRD-000001');
    expect(p.uom.code).toBe('PCS');
    expect(p.picture_url).toMatch(/^\/api\/v1\/files\/products\/.+\.png$/);
    expect(d.w.files.size).toBe(1);
    expect(d.w.audit.at(-1)).toMatchObject({ entity: 'product', action: 'CREATE' });
  });

  it('tanpa gambar & field opsional kosong → NULL', async () => {
    const d = deps();
    const p = await createProduct(d, 'u1', { ...input, barcode: '', description: '' });
    expect(p).toMatchObject({ picture_url: null, barcode: null, description: null });
  });

  it('RBAC: auditor (lihat saja) & staff (tanpa menu) → 403, file tidak tersimpan', async () => {
    const d = deps();
    expect(await reason(createProduct(d, 'u3', input, png()))).toBe('FORBIDDEN/');
    expect(await reason(createProduct(d, 'u2', input, png()))).toBe('FORBIDDEN/');
    expect(d.w.files.size).toBe(0);
  });

  it('gambar > 2 MB atau bukan gambar → 400 dengan reason', async () => {
    const d = deps();
    expect(await reason(createProduct(d, 'u1', input, png(PRODUCT_IMAGE_MAX_BYTES + 1)))).toBe(
      'VALIDATION_ERROR/IMAGE_TOO_LARGE',
    );
    const svg = new TextEncoder().encode('<svg onload="alert(1)"/>');
    expect(await reason(createProduct(d, 'u1', input, { bytes: svg, size: svg.length }))).toBe(
      'VALIDATION_ERROR/IMAGE_TYPE_INVALID',
    );
  });

  it('UOM tak dikenal → 400; barcode dobel → 409 BARCODE_TAKEN', async () => {
    const d = deps();
    expect(await reason(createProduct(d, 'u1', { ...input, uom_code: 'XX' }))).toBe(
      'VALIDATION_ERROR/UOM_NOT_FOUND',
    );
    await createProduct(d, 'u1', input);
    expect(await reason(createProduct(d, 'u1', input, png()))).toBe('CONFLICT/BARCODE_TAKEN');
    expect(d.w.files.size).toBe(0);
  });

  it('transaksi gagal setelah file tersimpan → file dihapus (kompensasi)', async () => {
    const d = deps();
    const base = uow(d.w);
    const failingCommit: UnitOfWork = {
      run: (fn) =>
        base.run(async (r) => {
          await fn(r);
          throw new Error('commit gagal');
        }),
    };
    await expect(createProduct({ ...d, uow: failingCommit }, 'u1', input, png())).rejects.toThrow(
      'commit gagal',
    );
    expect(d.w.files.size).toBe(0);
  });
});

describe('listProducts', () => {
  it('auditor (lihat saja) boleh melihat daftar; staff (tanpa menu) → 403', async () => {
    const d = deps();
    await createProduct(d, 'u1', input);
    await createProduct(d, 'u1', { ...input, barcode: 'X-2', uom_code: 'KG' });
    const r = await listProducts(d.uow, 'u3', { page: 1, per_page: 10, uom_code: 'KG' });
    expect(r.rows.map((p) => p.uom.code)).toEqual(['KG']);
    expect(await reason(listProducts(d.uow, 'u2', { page: 1, per_page: 10 }))).toBe('FORBIDDEN/');
  });
});
