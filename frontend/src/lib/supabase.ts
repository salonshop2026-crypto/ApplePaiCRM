import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPortalAuthScope } from '@/lib/portalAuthStorage';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
export const supabasePortalScope = getPortalAuthScope();

if (!isSupabaseConfigured) {
  console.warn(
    'Database configuration is missing. Saved salon data cannot be loaded.'
  );
}

function createUnavailableSupabaseClient() {
  const unavailable={message:'Database configuration is missing.',name:'ConfigurationError'};
  const mockBaseClient = createClient('http://localhost', 'mock-anon-key');
  const createQueryBuilder = () => {
    const defaultResult = { data: [], error: unavailable };
    const builder = Promise.resolve(defaultResult);
    let proxy: Promise<typeof defaultResult>;
    proxy = new Proxy(builder, {
      get(target, prop) {
        if (prop in target) {
          const value: unknown = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        }
        return (..._args: unknown[]) => {
          if (prop === 'single' || prop === 'maybeSingle') {
            return Promise.resolve({ data: null, error: unavailable });
          }
          return proxy;
        };
      },
    });

    return proxy;
  };

  const mockChannel = {
    on: function () { return this; },
    subscribe: function () { return this; },
    unsubscribe: () => {},
  };

  const mockAuth = {
      signUp: () => Promise.resolve({ data: { user: null, session: null }, error: unavailable }),
      signInWithPassword: () => Promise.resolve({ data: { user: null, session: null }, error: unavailable }),
      verifyOtp: () => Promise.resolve({ data: { user: null, session: null }, error: unavailable }),
      resend: () => Promise.resolve({ data: { user: null, session: null }, error: unavailable }),
      signOut: () => Promise.resolve({ error: unavailable }),
      getSession: () => Promise.resolve({ data: { session: null }, error: unavailable }),
      getUser: () => Promise.resolve({ data: { user: null }, error: unavailable }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      resetPasswordForEmail: () => Promise.resolve({ data: null, error: unavailable }),
      updateUser: () => Promise.resolve({ data: { user: null }, error: unavailable }),
  };
  const mockStorage = {
      from: () => ({
        upload: () => Promise.resolve({ data: null, error: unavailable }),
        getPublicUrl: () => ({ data: { publicUrl: '' } }),
        download: () => Promise.resolve({ data: null, error: unavailable }),
        remove: () => Promise.resolve({ data: null, error: unavailable }),
      }),
  };

  return new Proxy(mockBaseClient, {
    get(target, prop, receiver) {
      if (prop === 'from') return () => createQueryBuilder();
      if (prop === 'rpc') return () => Promise.resolve({ data: null, error: unavailable });
      if (prop === 'channel') return () => mockChannel;
      if (prop === 'removeChannel') return () => Promise.resolve('ok');
      if (prop === 'auth') return mockAuth;
      if (prop === 'storage') return mockStorage;
      return Reflect.get(target, prop, receiver);
    },
  });
}

export const supabase: SupabaseClient = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storageKey: `applepai-${supabasePortalScope}-auth`,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : createUnavailableSupabaseClient();
