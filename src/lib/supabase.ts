import { createClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://lncpivjzxechovcrprop.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'sb_publishable_D1h7mKcSjbb_WMM9lcwpUw_qFMvY_Sm';

const supabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ||
  DEFAULT_SUPABASE_URL;

const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  DEFAULT_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});
