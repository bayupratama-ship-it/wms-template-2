'use client';
import { useQuery } from '@tanstack/react-query';

/**
 * Opsi UOM untuk dropdown produk.
 *
 * SEMENTARA HARDCODE — endpoint `GET /api/v1/master/uom` belum ada. Daftar ini HARUS sama dengan
 * seed `uom` (packages/db/seed/seed.sql §6); dijaga tes `test/uom-sync.test.ts`.
 * Saat endpoint tersedia: ganti isi `fetchUomOptions` dengan
 *   `api<UomOption[]>('/api/v1/master/uom?active=true').then((r) => r.data)`
 * — komponen pemakai (UomSelect) tidak perlu diubah karena sudah lewat useQuery.
 */
export type UomOption = { code: string; name: string };

export const UOM_OPTIONS: readonly UomOption[] = [
  { code: 'PCS', name: 'Pieces' },
  { code: 'BOX', name: 'Box' },
  { code: 'PACK', name: 'Pack' },
  { code: 'KG', name: 'Kilogram' },
  { code: 'G', name: 'Gram' },
  { code: 'L', name: 'Liter' },
  { code: 'ML', name: 'Mililiter' },
  { code: 'M', name: 'Meter' },
];

export const uomKeys = { options: ['uom', 'options'] as const };

const fetchUomOptions = async (): Promise<readonly UomOption[]> => UOM_OPTIONS;

export function useUomOptions() {
  return useQuery({ queryKey: uomKeys.options, queryFn: fetchUomOptions, staleTime: Infinity });
}
