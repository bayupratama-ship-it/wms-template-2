import { NextResponse } from 'next/server';
import { container } from '@/server/container';
import { authed, fail } from '@/server/http';

/**
 * GET /api/v1/files/<folder>/<uuid>.<ext> — melayani file upload (gambar produk) dari FileStorage.
 * Cukup login (gambar produk dipakai di banyak menu, bukan hanya master_products).
 * Nama file UUID acak & tak pernah diubah → boleh di-cache lama oleh browser (private).
 */
export const GET = authed<{ key: string[] }>(async (_ctx, { key }) => {
  const file = await container().files.read(key.join('/'));
  if (!file) return fail(404, { code: 'NOT_FOUND', message: 'File tidak ditemukan' });
  return new NextResponse(new Uint8Array(file.bytes), {
    headers: {
      'content-type': file.contentType,
      'cache-control': 'private, max-age=31536000, immutable',
      'content-security-policy': "default-src 'none'; sandbox",
    },
  });
});
