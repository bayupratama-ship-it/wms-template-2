import type {
  AuditEntry,
  Clock,
  FileStorage,
  PasswordHasher,
  RefreshTokenRecord,
  Repos,
  TokenService,
  UnitOfWork,
  UserRecord,
} from '../src';
import type { ProductDto, SampleItemDto, UomCategoryDto, UomDto } from '@wms/contracts';
import { formatUomQty, type MenuAccessFlags, toOdooTypeRatio } from '@wms/domain';

/**
 * Repository palsu (in-memory) untuk unit test use-case — cepat, tanpa DB.
 * Perilaku SQL sungguhan (lock, constraint) diuji di packages/infrastructure/test (Testcontainers).
 */
export class FakeClock implements Clock {
  constructor(public t = new Date('2026-11-01T08:00:00Z')) {}
  now() {
    return new Date(this.t);
  }
  advance(ms: number) {
    this.t = new Date(this.t.getTime() + ms);
  }
}

export const hasher: PasswordHasher = {
  hash: async (p) => `argon:${p}`,
  verify: async (h, p) => ({
    ok: h === `argon:${p}` || h === `bcrypt:${p}`,
    needsRehash: h.startsWith('bcrypt:'),
  }),
  dummyVerify: async () => {},
};

let n = 0;
export const tokens: TokenService = {
  signAccess: async (c) => ({
    token: `access-${c.sub}-${++n}`,
    expiresAt: new Date(Date.now() + 900_000),
  }),
  verifyAccess: async () => null,
  newRefreshToken: () => {
    const raw = `rt-${++n}`;
    return { raw, hash: `h(${raw})` };
  },
  hashRefresh: (raw) => `h(${raw})`,
};

const flags = (v: boolean, c: boolean, e: boolean, d: boolean): MenuAccessFlags => ({
  view: v,
  create: c,
  edit: e,
  delete: d,
});

export type World = {
  users: UserRecord[];
  roles: Record<string, string[]>;
  access: Record<string, Array<{ menuCode: string } & MenuAccessFlags>>;
  settings: Record<string, { value: string | null; dataType: string }>;
  refresh: Array<RefreshTokenRecord & { hash: string }>;
  audit: AuditEntry[];
  items: SampleItemDto[];
  products: ProductDto[];
  uomCategories: UomCategoryDto[];
  uoms: UomDto[];
  /** key → isi file yang "tersimpan" di FakeStorage. */
  files: Map<string, Uint8Array>;
};

const user = (id: string, username: string, passwordHash: string, mcp: boolean): UserRecord => ({
  id,
  username,
  fullName: username,
  passwordHash,
  status: 'ACTIVE',
  mustChangePassword: mcp,
  failedLoginCount: 0,
  lockedUntil: null,
});

/** Dunia awal = cermin seed: admin (ADMIN), staff (STAFF, tanpa hak hapus & tanpa master), auditor (lihat master). */
export function world(): World {
  return {
    users: [
      user('u1', 'admin', 'bcrypt:ChangeMe123!', true),
      user('u2', 'staff', 'argon:Secret12345', false),
      user('u3', 'auditor', 'argon:Secret12345', false),
    ],
    roles: { u1: ['ADMIN'], u2: ['STAFF'], u3: ['AUDITOR'] },
    access: {
      u1: [
        { menuCode: 'sample_items', ...flags(true, true, true, true) },
        { menuCode: 'admin_users', ...flags(true, true, true, true) },
        { menuCode: 'master_products', ...flags(true, true, true, true) },
        { menuCode: 'master_uom', ...flags(true, true, true, true) },
      ],
      u2: [{ menuCode: 'sample_items', ...flags(true, true, true, false) }],
      u3: [
        { menuCode: 'master_products', ...flags(true, false, false, false) },
        { menuCode: 'master_uom', ...flags(true, false, false, false) },
      ],
    },
    settings: {
      login_max_failed_attempts: { value: '3', dataType: 'integer' },
      lockout_minutes: { value: '15', dataType: 'integer' },
      enable_sample_items: { value: 'true', dataType: 'boolean' },
    },
    refresh: [],
    audit: [],
    items: [],
    products: [],
    uomCategories: [
      {
        id: 'cat-unit',
        code: 'UNIT',
        name: 'Unit',
        uom_count: 1,
        uoms: [
          {
            id: 'uom-pcs',
            code: 'PCS',
            name: 'Pieces',
            is_reference: true,
            is_active: true,
          },
        ],
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'cat-weight',
        code: 'WEIGHT',
        name: 'Weight',
        uom_count: 1,
        uoms: [
          {
            id: 'uom-kg',
            code: 'KG',
            name: 'Kilogram',
            is_reference: true,
            is_active: true,
          },
        ],
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
    uoms: [
      {
        id: 'uom-pcs',
        code: 'PCS',
        name: 'Pieces',
        category: { id: 'cat-unit', code: 'UNIT', name: 'Unit' },
        ratio_to_ref: '1',
        is_reference: true,
        uom_type: 'reference',
        ratio: '1',
        is_active: true,
        used: false,
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'uom-kg',
        code: 'KG',
        name: 'Kilogram',
        category: { id: 'cat-weight', code: 'WEIGHT', name: 'Weight' },
        ratio_to_ref: '1',
        is_reference: true,
        uom_type: 'reference',
        ratio: '1',
        is_active: true,
        used: false,
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
    files: new Map(),
  };
}

const UOMS: Record<string, { id: string; name: string }> = {
  PCS: { id: 'uom-pcs', name: 'Pieces' },
  KG: { id: 'uom-kg', name: 'Kilogram' },
};

/** FileStorage palsu (in-memory). `failNext` = simulasi kegagalan tulis. */
export function storage(w: World): FileStorage & { failNext?: boolean } {
  return {
    async save(f) {
      if (this.failNext) throw new Error('disk penuh');
      const key = `${f.folder}/f${w.files.size + 1}.${f.ext}`;
      w.files.set(key, f.bytes);
      return { key, url: `/api/v1/files/${key}` };
    },
    async remove(key) {
      w.files.delete(key);
    },
  };
}

export function uow(w: World): UnitOfWork {
  const repos: Repos = {
    users: {
      findByUsername: async (u) => w.users.find((x) => x.username === u) ?? null,
      findById: async (id) => w.users.find((x) => x.id === id) ?? null,
      recordLoginSuccess: async (id, _at, h) => {
        const u = w.users.find((x) => x.id === id)!;
        u.failedLoginCount = 0;
        u.lockedUntil = null;
        if (h) u.passwordHash = h;
      },
      recordLoginFailure: async (id, c, l) => {
        const u = w.users.find((x) => x.id === id)!;
        u.failedLoginCount = c;
        u.lockedUntil = l;
      },
      updatePassword: async (id, h) => {
        w.users.find((x) => x.id === id)!.passwordHash = h;
      },
    },
    access: {
      rolesOf: async (id) => w.roles[id] ?? [],
      menuAccessRows: async (id) =>
        w.users.find((u) => u.id === id)?.status === 'ACTIVE' ? (w.access[id] ?? []) : [],
    },
    settings: { all: async () => w.settings },
    refreshTokens: {
      insert: async (r) => {
        const id = `rt${w.refresh.length + 1}`;
        w.refresh.push({
          id,
          userId: r.userId,
          familyId: r.familyId,
          hash: r.tokenHash,
          replacedBy: null,
          usedAt: null,
          revoked: false,
          expiresAt: r.expiresAt,
        });
        return id;
      },
      lockByHash: async (h) => w.refresh.find((x) => x.hash === h) ?? null,
      markUsed: async (id, by, at) => {
        const r = w.refresh.find((x) => x.id === id)!;
        r.usedAt = at;
        r.replacedBy = by;
      },
      revokeFamily: async (f) => {
        w.refresh.filter((x) => x.familyId === f).forEach((x) => (x.revoked = true));
      },
      revokeAllForUser: async (u) => {
        w.refresh.filter((x) => x.userId === u).forEach((x) => (x.revoked = true));
      },
    },
    audit: {
      log: async (e) => {
        w.audit.push(e);
      },
    },
    // Users admin diuji di integrasi (SQL nyata); unit test tidak memakainya.
    userAdmin: new Proxy({} as Repos['userAdmin'], {
      get: () => () => Promise.reject(new Error('userAdmin tidak di-fake')),
    }),
    sampleItems: {
      list: async (q) => {
        const rows = w.items.filter((i) => !q.status || i.status === q.status);
        return { rows, total: rows.length };
      },
      findById: async (id) => w.items.find((i) => i.id === id) ?? null,
      codeExists: async (code) => w.items.some((i) => i.code === code),
      insert: async (p, by) => {
        const id = `i${w.items.length + 1}`;
        const now = new Date().toISOString();
        w.items.push({
          id,
          code: p.code,
          name: p.name,
          description: p.description ?? null,
          status: 'ACTIVE',
          created_by: { id: by, username: by },
          created_at: now,
          updated_at: now,
        });
        return id;
      },
      update: async (id, p) => {
        const i = w.items.find((x) => x.id === id)!;
        Object.assign(i, p);
      },
      lock: async (id) => w.items.some((i) => i.id === id),
      delete: async (id) => {
        w.items = w.items.filter((i) => i.id !== id);
      },
    },
    products: {
      list: async (q) => {
        const rows = w.products.filter(
          (p) =>
            (!q.uom_code || p.uom.code === q.uom_code) &&
            (!q.traceability || p.traceability === q.traceability),
        );
        return { rows, total: rows.length };
      },
      findById: async (id) => w.products.find((p) => p.id === id) ?? null,
      uomIdByCode: async (code) => UOMS[code]?.id ?? null,
      barcodeExists: async (b) => w.products.some((p) => p.barcode === b),
      insert: async (p, by) => {
        const n = w.products.length + 1;
        const id = `p${n}`;
        const [code, u] = Object.entries(UOMS).find(([, x]) => x.id === p.uomId)!;
        const now = new Date().toISOString();
        w.products.push({
          id,
          code: `PRD-${String(n).padStart(6, '0')}`,
          name: p.name,
          description: p.description ?? null,
          picture_url: p.pictureUrl,
          uom: { id: u.id, code, name: u.name },
          traceability: p.traceability,
          barcode: p.barcode ?? null,
          created_by: { id: by, username: by },
          created_at: now,
          updated_at: now,
        });
        return id;
      },
    },
    uom: {
      listCategories: async () =>
        w.uomCategories.map((c) => {
          const uoms = w.uoms
            .filter((u) => u.category.id === c.id)
            .map((u) => ({
              id: u.id,
              code: u.code,
              name: u.name,
              is_reference: u.is_reference,
              is_active: u.is_active,
            }));
          return { ...c, uom_count: uoms.length, uoms };
        }),
      findCategoryById: async (id) => {
        const c = w.uomCategories.find((x) => x.id === id);
        if (!c) return null;
        const uoms = w.uoms
          .filter((u) => u.category.id === c.id)
          .map((u) => ({
            id: u.id,
            code: u.code,
            name: u.name,
            is_reference: u.is_reference,
            is_active: u.is_active,
          }));
        return { ...c, uom_count: uoms.length, uoms };
      },
      categoryCodeExists: async (code) => w.uomCategories.some((c) => c.code === code),
      insertCategory: async (p) => {
        const id = `cat-${p.code.toLowerCase()}`;
        w.uomCategories.push({
          id,
          code: p.code,
          name: p.name,
          uom_count: 0,
          uoms: [],
          created_at: new Date().toISOString(),
        });
        return id;
      },
      updateCategory: async (id, p) => {
        const c = w.uomCategories.find((x) => x.id === id)!;
        if (p.name !== undefined) c.name = p.name;
      },
      lockCategory: async (id) => w.uomCategories.some((c) => c.id === id),
      deleteCategory: async (id) => {
        w.uomCategories = w.uomCategories.filter((c) => c.id !== id);
      },
      list: async (q) => {
        let rows = [...w.uoms];
        if (q.category_id) rows = rows.filter((u) => u.category.id === q.category_id);
        if (q.active === true) rows = rows.filter((u) => u.is_active);
        if (q.active === false) rows = rows.filter((u) => !u.is_active);
        return { rows, total: rows.length };
      },
      listOptions: async () =>
        w.uoms.filter((u) => u.is_active).map((u) => ({ code: u.code, name: u.name })),
      findById: async (id) => w.uoms.find((u) => u.id === id) ?? null,
      findByCode: async (code) => w.uoms.find((u) => u.code === code) ?? null,
      codeExists: async (code) => w.uoms.some((u) => u.code === code),
      findReferenceInCategory: async (categoryId) => {
        const u = w.uoms.find((x) => x.category.id === categoryId && x.is_reference);
        return u ? { id: u.id, code: u.code } : null;
      },
      countInCategory: async (categoryId) =>
        w.uoms.filter((u) => u.category.id === categoryId).length,
      insert: async (p) => {
        const cat = w.uomCategories.find((c) => c.id === p.category_id)!;
        const id = `uom-${p.code.toLowerCase()}`;
        const odoo = toOdooTypeRatio(p.ratio_to_ref, p.is_reference);
        w.uoms.push({
          id,
          code: p.code,
          name: p.name,
          category: { id: cat.id, code: cat.code, name: cat.name },
          ratio_to_ref: String(p.ratio_to_ref),
          is_reference: p.is_reference,
          uom_type: odoo.uom_type,
          ratio: formatUomQty(odoo.ratio),
          is_active: true,
          used: false,
          created_at: new Date().toISOString(),
        });
        return id;
      },
      update: async (id, p) => {
        const u = w.uoms.find((x) => x.id === id)!;
        if (p.name !== undefined) u.name = p.name;
        if (p.ratio_to_ref !== undefined) u.ratio_to_ref = String(p.ratio_to_ref);
        if (p.is_reference !== undefined) u.is_reference = p.is_reference;
        if (p.is_active !== undefined) u.is_active = p.is_active;
        if (p.category_id !== undefined) {
          const cat = w.uomCategories.find((c) => c.id === p.category_id)!;
          u.category = { id: cat.id, code: cat.code, name: cat.name };
        }
        if (p.ratio_to_ref !== undefined || p.is_reference !== undefined) {
          const odoo = toOdooTypeRatio(Number(u.ratio_to_ref), u.is_reference);
          u.uom_type = odoo.uom_type;
          u.ratio = formatUomQty(odoo.ratio);
        }
      },
      lock: async (id) => w.uoms.some((u) => u.id === id),
      delete: async (id) => {
        w.uoms = w.uoms.filter((u) => u.id !== id);
      },
    },
  };
  return { run: (fn) => fn(repos) };
}
