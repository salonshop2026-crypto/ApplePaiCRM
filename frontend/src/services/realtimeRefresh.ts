import { supabase, isSupabaseConfigured } from '@/lib/supabase';

/** Refresh data in the background after changes, reconnects, and missed events. */
export function subscribeTableRefresh(
  tables: string[],
  refresh: () => unknown,
  options: { pollIntervalMs?: number } = {},
): () => void {
  if (!isSupabaseConfigured) return () => {};

  let active = true;
  let running = false;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    timer = undefined;
    if (!active || document.visibilityState === 'hidden') return;
    if (running) { dirty = true; return; }
    running = true;
    try { await refresh(); }
    catch (error) { console.warn('Realtime refresh failed; retry on reconnect or focus.', error); }
    finally {
      running = false;
      if (active && dirty) { dirty = false; schedule(); }
    }
  };
  const schedule = () => {
    if (!active || document.visibilityState === 'hidden') return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, 150);
  };
  let channel = supabase.channel('refresh-' + tables.join('-') + '-' + Math.random().toString(36).slice(2));
  for (const table of tables) {
    channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, schedule);
  }
  channel.subscribe(status => { if (status === 'SUBSCRIBED') schedule(); });
  const onVisible = () => { if (document.visibilityState === 'visible') schedule(); };
  window.addEventListener('focus', schedule);
  window.addEventListener('online', schedule);
  document.addEventListener('visibilitychange', onVisible);
  const poll = options.pollIntervalMs
    ? window.setInterval(schedule, options.pollIntervalMs)
    : undefined;

  return () => {
    active = false;
    if (timer) clearTimeout(timer);
    if (poll !== undefined) clearInterval(poll);
    window.removeEventListener('focus', schedule);
    window.removeEventListener('online', schedule);
    document.removeEventListener('visibilitychange', onVisible);
    void supabase.removeChannel(channel);
  };
}
