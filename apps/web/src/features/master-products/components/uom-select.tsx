'use client';
import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { Select } from '@/components/ui/input';
import { useUomOptions } from '../services/uom';

/**
 * Dropdown UOM (value = kode UOM, mis. PCS). Sumber data lewat `useUomOptions` — saat ini hardcode,
 * nanti endpoint backend; komponen ini tidak berubah. Props diteruskan ke <select> (cocok untuk
 * `{...register('uom_code')}` react-hook-form; di React 19 `ref` ikut sebagai prop biasa).
 */
export function UomSelect(props: ComponentProps<typeof Select>) {
  const t = useTranslations('products');
  const { data = [], isLoading } = useUomOptions();
  return (
    <Select {...props} disabled={props.disabled || isLoading}>
      <option value="">{t('uomPlaceholder')}</option>
      {data.map((u) => (
        <option key={u.code} value={u.code}>
          {u.code} — {u.name}
        </option>
      ))}
    </Select>
  );
}
