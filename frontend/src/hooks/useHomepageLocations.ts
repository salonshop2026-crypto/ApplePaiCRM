import { useCallback, useEffect, useState } from 'react';
import { loadHomepageLocations, type HomepageSalonBranch } from '@/services/homepageLocationsService';
import { subscribeTableRefresh } from '@/services/realtimeRefresh';

export function useHomepageLocations() {
  const [mainShopMapUrl, setMainShopMapUrl] = useState('');
  const [branches, setBranches] = useState<HomepageSalonBranch[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await loadHomepageLocations(false);
      setMainShopMapUrl(data.mainShopMapUrl);
      setBranches(data.branches);
    } catch (error) {
      console.warn('[HomepageLocations] Unable to load public locations:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return subscribeTableRefresh(['homepage_location_settings', 'shops'], () => void refresh());
  }, [refresh]);

  return { mainShopMapUrl, branches, isLoading, refresh };
}
