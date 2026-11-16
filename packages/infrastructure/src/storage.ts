import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FileStorage } from '@wms/application';

/**
 * Adapter FileStorage: disk lokal (folder UPLOAD_DIR, di Docker = volume `uploads`).
 * Cocok untuk deploy satu server. Bila nanti butuh multi-server / CDN, buat adapter S3
 * (MinIO / Cloudflare R2 / AWS S3) dengan interface yang sama — use-case tidak berubah.
 *
 * Nama file = UUID acak (bukan nama asli dari user) → tak bisa ditebak, tak bentrok, aman path.
 * URL yang disimpan di DB: `${urlPrefix}/<folder>/<uuid>.<ext>`, dilayani route GET /api/v1/files/…
 */
const KEY = /^[a-z0-9-]+\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
const CONTENT_TYPE: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export class LocalFileStorage implements FileStorage {
  readonly dir: string;
  constructor(
    dir: string,
    private readonly urlPrefix = '/api/v1/files',
  ) {
    this.dir = path.resolve(dir);
  }

  /** key tervalidasi ketat (anti path traversal: tanpa `..`, `/` di awal, dll.). */
  private pathOf(key: string) {
    if (!KEY.test(key)) return null;
    return path.join(this.dir, key);
  }

  async save(f: { folder: string; ext: string; bytes: Uint8Array }) {
    const key = `${f.folder}/${randomUUID()}.${f.ext}`;
    const p = this.pathOf(key);
    if (!p) throw new Error(`key file tidak valid: ${key}`);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, f.bytes, { flag: 'wx' }); // wx = gagal bila sudah ada (tak menimpa)
    return { key, url: `${this.urlPrefix}/${key}` };
  }

  async remove(key: string) {
    const p = this.pathOf(key);
    if (p) await rm(p, { force: true });
  }

  /** Untuk route GET file (bukan bagian port — use-case tak perlu membaca file). */
  async read(key: string): Promise<{ bytes: Buffer; contentType: string } | null> {
    const p = this.pathOf(key);
    if (!p) return null;
    try {
      return { bytes: await readFile(p), contentType: CONTENT_TYPE[path.extname(p).slice(1)]! };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }
}
