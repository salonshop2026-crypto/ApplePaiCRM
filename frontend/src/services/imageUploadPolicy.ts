export type ImageKind = 'hero' | 'promotion' | 'space' | 'product' | 'inventory' | 'service' | 'profile' | 'logo' | 'style' | 'document';

export const imagePolicies: Record<ImageKind, { ratio: string; maxWidth: number; maxHeight: number; maxCount: number; maxOriginalMb: number }> = {
  hero: { ratio: '16:9', maxWidth: 1920, maxHeight: 1080, maxCount: 1, maxOriginalMb: 5 },
  promotion: { ratio: '16:9', maxWidth: 1600, maxHeight: 900, maxCount: 1, maxOriginalMb: 5 },
  space: { ratio: '4:3', maxWidth: 1600, maxHeight: 1200, maxCount: 1, maxOriginalMb: 5 },
  product: { ratio: '1:1', maxWidth: 1400, maxHeight: 1400, maxCount: 3, maxOriginalMb: 10 },
  inventory: { ratio: '1:1', maxWidth: 1200, maxHeight: 1200, maxCount: 1, maxOriginalMb: 10 },
  service: { ratio: '4:3', maxWidth: 1400, maxHeight: 1050, maxCount: 1, maxOriginalMb: 5 },
  profile: { ratio: '1:1', maxWidth: 640, maxHeight: 640, maxCount: 1, maxOriginalMb: 5 },
  logo: { ratio: 'square or wide, transparent', maxWidth: 1200, maxHeight: 1200, maxCount: 1, maxOriginalMb: 2 },
  style: { ratio: 'square or 16:9', maxWidth: 1600, maxHeight: 1600, maxCount: 2, maxOriginalMb: 5 },
  document: { ratio: 'original document', maxWidth: 2400, maxHeight: 2400, maxCount: 1, maxOriginalMb: 4 },
};

export function imageKindForFolder(folder: string, prefix: string): ImageKind {
  const key = `${folder}/${prefix}`.toLowerCase();
  if (/private-document|aadhaar|pan/.test(key)) return 'document';
  if (/banner|hero/.test(key)) return 'hero';
  if (/promotion|promo/.test(key)) return 'promotion';
  if (/spaces|salon_space/.test(key)) return 'space';
  if (/logo/.test(key)) return 'logo';
  if (/inventory/.test(key)) return 'inventory';
  if (/products|product/.test(key)) return 'product';
  if (/services|service/.test(key)) return 'service';
  if (/styles|style/.test(key)) return 'style';
  return 'profile';
}

export function imageHint(kind: ImageKind): string {
  const policy = imagePolicies[kind];
  return `Recommended ${policy.ratio}, up to ${policy.maxWidth}×${policy.maxHeight}px; max ${policy.maxOriginalMb} MB per image; ${policy.maxCount} image${policy.maxCount === 1 ? '' : 's'} per item. Images are compressed before upload.`;
}

function loadImageElement(file: File): Promise<{ image: HTMLImageElement; release: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, release: () => URL.revokeObjectURL(objectUrl) });
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('The selected image could not be opened.'));
    };
    image.src = objectUrl;
  });
}

export async function prepareImage(file: File, kind: ImageKind): Promise<File> {
  const policy = imagePolicies[kind];
  if (file.size > policy.maxOriginalMb * 1024 * 1024) throw new Error(`Image exceeds the ${policy.maxOriginalMb} MB selection limit.`);
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG, or WebP image.');
  let source: ImageBitmap | HTMLImageElement;
  let release: () => void;
  try {
    if (typeof createImageBitmap !== 'function') throw new Error('ImageBitmap is unavailable.');
    const bitmap = await createImageBitmap(file);
    source = bitmap;
    release = () => bitmap.close();
  } catch {
    try {
      const fallback = await loadImageElement(file);
      source = fallback.image;
      release = fallback.release;
    } catch {
      // Cloudinary can still process a valid image when the tablet's local decoder fails.
      if (file.size <= 4 * 1024 * 1024) return file;
      throw new Error('This device could not read the image for compression. Choose a smaller JPG, PNG, or WebP image.');
    }
  }
  try {
    const scale = Math.min(1, policy.maxWidth / source.width, policy.maxHeight / source.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image compression is unavailable in this browser.');
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', kind === 'document' ? 0.9 : 0.78));
    if (!blob) throw new Error('Image compression failed.');
    const smaller = blob.size < file.size || file.size > 4 * 1024 * 1024;
    const output = smaller ? new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: 'image/webp' }) : file;
    if (output.size > 4 * 1024 * 1024) throw new Error('Compressed image still exceeds the 4 MB upload limit.');
    return output;
  } catch (error) {
    if (file.size <= 4 * 1024 * 1024) return file;
    throw error;
  } finally { release(); }
}
