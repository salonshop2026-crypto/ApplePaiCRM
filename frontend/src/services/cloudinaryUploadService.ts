import { apiBaseUrl } from '@/config/runtime';
import { resolveCrmSession } from '@/services/crmSession';
import { supabase } from '@/lib/supabase';
import { isSalonCloudinaryUrl } from '@/services/cloudinaryUrl';
import { imageKindForFolder, prepareImage } from '@/services/imageUploadPolicy';

interface CloudinaryUploadPayload {
  secure_url?: unknown;
  public_id?: unknown;
  asset_id?: unknown;
  table_name?: unknown;
  record_id?: unknown;
  asset_role?: unknown;
}

interface CloudinaryUploadResponse {
  success: boolean;
  data: CloudinaryUploadPayload | null;
  error?: string | null;
}

export interface StructuredMediaTarget {
  tableName: string;
  recordId: string;
  assetRole: string;
}

export interface UploadedMedia {
  secureUrl: string;
  publicId: string | null;
  assetId: string | null;
}

export async function uploadStructuredImageToCloudinary(
  file: File,
  target: StructuredMediaTarget,
  prefix: string,
  scope: 'staff' | 'profile' | 'customer' | 'branch-customer' | 'private-document' = 'staff',
): Promise<UploadedMedia> {
  return upload(file, '', prefix, scope, target);
}

export async function uploadImageToCloudinary(
  file: File,
  folder: string,
  prefix: string,
  scope: 'staff' | 'profile' | 'customer' | 'branch-customer' | 'private-document' = 'staff',
): Promise<string> {
  return (await upload(file, folder, prefix, scope)).secureUrl;
}

async function upload(
  file: File,
  folder: string,
  prefix: string,
  scope: 'staff' | 'profile' | 'customer' | 'branch-customer' | 'private-document',
  target?: StructuredMediaTarget,
): Promise<UploadedMedia> {
  if (!file) throw new Error('No file provided for upload.');
  if (!['image/jpeg','image/png','image/webp',...(scope === 'private-document' ? ['application/pdf'] : [])].includes(file.type)) throw new Error('Please select a JPEG, PNG, WebP or PDF document.');
  // Validate the signed-in CRM session before sending a file.
  const auth = scope === 'customer' ? await supabase.auth.getSession().then(({data}) => data.session?.access_token || null) : (await resolveCrmSession())?.token || null;
  if (!auth) throw new Error('A valid signed-in session is required to upload images.');
  const policyPath = target ? `${target.tableName}/${target.assetRole}` : folder;
  const uploadFile = file.type === 'application/pdf' ? file : await prepareImage(file, imageKindForFolder(policyPath, prefix));
  if (uploadFile.size > 4 * 1024 * 1024) throw new Error('File exceeds the 4 MB upload limit.');

  // 1. If an access token is available, attempt the backend Cloudinary endpoint
    try {
      const body = new FormData();
      body.append('file', uploadFile);
      body.append('folder', folder);
      body.append('prefix', prefix);
      body.append('scope', scope);
      if (target) {
        body.append('table_name', target.tableName);
        body.append('record_id', target.recordId);
        body.append('asset_role', target.assetRole);
      }

      const response = await fetch(`${apiBaseUrl}/cloudinary/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${auth}` },
        body,
      });

      if (!response.ok) {
        const failure = await response.json().catch(() => null) as CloudinaryUploadResponse | null;
        throw new Error(failure?.error || `Image upload failed (HTTP ${response.status}).`);
      }
      if (response.headers.get('content-type')?.includes('application/json')) {
        const payload = (await response.json()) as CloudinaryUploadResponse;
        const secureUrl = payload.data?.secure_url;

        if (
          payload.success &&
          typeof secureUrl === 'string' &&
          isSalonCloudinaryUrl(secureUrl)
        ) {
          return {
            secureUrl,
            publicId: typeof payload.data?.public_id === 'string' ? payload.data.public_id : null,
            assetId: typeof payload.data?.asset_id === 'string' ? payload.data.asset_id : null,
          };
        }
      }
      throw new Error('Image upload failed: service returned an invalid confirmation.');
    } catch (err) { throw err instanceof Error ? err : new Error('Cloudinary image upload failed.'); }

  throw new Error('Image upload failed: backend upload service is unavailable.');
}
