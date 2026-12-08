import { supabase } from '@/lib/supabase';
import {
  areSalonV2ShadowReadsEnabled,
  isSalonV2ApiExposed,
  salonV2,
} from '@/lib/salonV2';

type CountPair = {
  legacyTable: string;
  targetTable: string;
};

export type SalonV2ShadowReadResult = {
  checkedAt: string;
  matches: boolean;
  comparisons: Array<CountPair & { legacyCount: number; targetCount: number; matches: boolean }>;
};

const publicCountPairs: CountPair[] = [
  { legacyTable: 'shops', targetTable: 'branches' },
  { legacyTable: 'services', targetTable: 'services' },
  { legacyTable: 'hero_banners', targetTable: 'hero_banners' },
  { legacyTable: 'homepage_promotional_banners', targetTable: 'promotional_banners' },
  { legacyTable: 'homepage_salon_spaces', targetTable: 'salon_spaces' },
  { legacyTable: 'homepage_director_content', targetTable: 'director_profiles' },
  { legacyTable: 'styles_showcase', targetTable: 'style_showcase_items' },
  { legacyTable: 'store_products', targetTable: 'store_products' },
];

type CountClient = { from: (tableName: string) => {
  select: (columns: string, options: { count: 'exact'; head: true }) => PromiseLike<{ count: number | null; error: { message: string } | null }>;
} };

async function countRows(client: CountClient, tableName: string) {
  const { count, error } = await client.from(tableName).select('*', { count: 'exact', head: true });
  if (error) throw new Error(`${tableName}: ${error.message}`);
  return count ?? 0;
}

export async function runSalonV2ShadowReadAudit(): Promise<SalonV2ShadowReadResult | null> {
  if (!areSalonV2ShadowReadsEnabled) return null;
  if (!isSalonV2ApiExposed) {
    throw new Error('salon_v2 shadow reads are enabled but VITE_SALON_V2_API_EXPOSED is not true.');
  }

  const comparisons = await Promise.all(publicCountPairs.map(async pair => {
    const [legacyCount, targetCount] = await Promise.all([
      countRows(supabase, pair.legacyTable),
      countRows(salonV2, pair.targetTable),
    ]);
    return { ...pair, legacyCount, targetCount, matches: legacyCount === targetCount };
  }));

  return {
    checkedAt: new Date().toISOString(),
    matches: comparisons.every(comparison => comparison.matches),
    comparisons,
  };
}
