/** Optional browser caches must never invalidate an authoritative database save. */
export function writeBrowserCache(key:string,value:string):boolean{
  try{localStorage.setItem(key,value);return true;}catch{return false;}
}
