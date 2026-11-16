'use client';
import { PRODUCT_IMAGE_MAX_BYTES, PRODUCT_IMAGE_TYPES } from '@wms/contracts';
import { ImagePlus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/input';
import { cn } from '@/lib/cn';

const mb = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/**
 * Pilih gambar produk + pratinjau. Validasi klien (≤ 2 MB, JPEG/PNG/WebP) hanya untuk umpan balik
 * cepat — server tetap memeriksa ukuran & isi file (magic bytes) sendiri.
 */
export function PictureInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: File | null;
  onChange: (f: File | null) => void;
}) {
  const t = useTranslations('products');
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const preview = useMemo(() => (value ? URL.createObjectURL(value) : null), [value]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  // Form di-reset dari luar (value → null) → kosongkan juga <input type=file>.
  useEffect(() => {
    if (!value && ref.current) ref.current.value = '';
  }, [value]);

  const pick = (f: File | undefined) => {
    setError(undefined);
    if (!f) return;
    if (!(PRODUCT_IMAGE_TYPES as readonly string[]).includes(f.type)) {
      setError(t('pictureBadType'));
    } else if (f.size > PRODUCT_IMAGE_MAX_BYTES) {
      setError(t('pictureTooLarge', { size: mb(f.size) }));
    } else {
      onChange(f);
      return;
    }
    if (ref.current) ref.current.value = '';
  };

  return (
    <div className="space-y-2">
      <input
        ref={ref}
        id={id}
        type="file"
        accept={PRODUCT_IMAGE_TYPES.join(',')}
        className="sr-only"
        aria-describedby={`${id}-hint ${id}-e`}
        onChange={(e) => pick(e.target.files?.[0])}
      />
      <label
        htmlFor={id}
        className={cn(
          'relative grid aspect-square w-full cursor-pointer place-items-center overflow-hidden rounded-xl border border-dashed border-border-strong bg-surface-1 text-muted-foreground transition-colors hover:border-ring hover:text-foreground',
          error && 'border-danger-fg',
          preview && 'border-solid',
        )}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="size-full object-contain" />
        ) : (
          <span className="flex flex-col items-center gap-2 px-4 text-center text-sm">
            <ImagePlus className="size-6" aria-hidden />
            {t('pictureChoose')}
          </span>
        )}
      </label>
      {value ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 flex-1 truncate" title={value.name}>
            {value.name} · {mb(value.size)}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('pictureRemove')}
            onClick={() => onChange(null)}
          >
            <X />
          </Button>
        </div>
      ) : (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {t('pictureHint')}
        </p>
      )}
      <FieldError id={`${id}-e`} message={error} />
    </div>
  );
}
