import {useEffect,useState} from 'react';
import {getActiveShopIdSync,subscribeToActiveShop} from '@/services/salonDataService';
export function useActiveBranch(){const [branch,setBranch]=useState(getActiveShopIdSync);useEffect(()=>subscribeToActiveShop(setBranch),[]);return branch;}
