import { supabase } from '@/lib/supabase';

const enabled = (value: string | undefined) => value?.trim().toLowerCase() === 'true';

export const isSalonV2ApiExposed = enabled(import.meta.env.VITE_SALON_V2_API_EXPOSED);
export const areSalonV2ShadowReadsEnabled = enabled(import.meta.env.VITE_SALON_V2_SHADOW_READS_ENABLED);
export const isSalonV2CutoverRequested = enabled(import.meta.env.VITE_SALON_V2_CUTOVER_ENABLED);

// This changes to true only after every read/write module has a verified salon_v2 adapter.
// Keeping it code-owned prevents an environment-variable typo from switching production early.
export const isSalonV2ApplicationAdapterReady = false;

if (isSalonV2CutoverRequested && !isSalonV2ApiExposed) {
  throw new Error('salon_v2 cutover was requested before the schema was exposed through the Supabase API.');
}

if (isSalonV2CutoverRequested && !isSalonV2ApplicationAdapterReady) {
  throw new Error('salon_v2 cutover was requested before all application adapters were verified.');
}

export const salonV2 = supabase.schema('salon_v2');
