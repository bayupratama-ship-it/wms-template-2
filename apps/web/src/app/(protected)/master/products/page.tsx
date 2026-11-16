import { can } from '@wms/domain';
import { ProductsFeature } from '@/features/master-products';
import { requirePageAccess } from '@/server/guards';

export const metadata = { title: 'Produk' };

/**
 * Master Data → Products (menu `master_products`) — daftar produk + tambah produk baru.
 * RBAC = wms-template: ADMIN & INV_CONTROLLER penuh; SUPERVISOR & AUDITOR lihat saja
 * (tombol "Tambah produk" tidak tampil); OPERATOR & STAFF tanpa akses (→ /forbidden). Lihat seed.sql §4.
 */
export default async function ProductsPage() {
  const s = await requirePageAccess('master_products');
  return <ProductsFeature canCreate={can(s.permissions, 'master_products', 'create')} />;
}
