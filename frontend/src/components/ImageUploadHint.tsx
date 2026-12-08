import { imageHint, type ImageKind } from '@/services/imageUploadPolicy';

export function ImageUploadHint({ kind, maxCount }: { kind: ImageKind; maxCount?: number }) {
  const hint = imageHint(kind);
  const copy = maxCount == null ? hint : hint.replace(/\d+ images? per item/, `${maxCount} image${maxCount === 1 ? '' : 's'} per item`);
  return <p className="mt-1 text-xs text-muted-foreground">{copy}</p>;
}
