// =====================================================================
// TargetSS configuration - the only file you need to edit to go live.
// Leave SUPABASE_URL empty to run in DEMO MODE (data stays in this browser).
// =====================================================================
export const CONFIG = {
  APP_NAME: 'TargetSS',
  TAGLINE: 'MCh GI Surgery | NEET SS',

  // Supabase -> Project Settings -> API
  SUPABASE_URL: 'https://iogbqkjursqsitzgpepk.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_icIqdBm6UdjKVIU-RMzYeg_oq38usYU',   // publishable key (safe to publish)

  // Student app address (admin website is at https://admintargetss.in)
  APP_URL: 'https://targetss.in/',

  SUPPORT_EMAIL: '',         // shown in the app's Account page
  SUPPORT_WHATSAPP: '',      // digits only, e.g. '919800000000'

  DRILL_SECONDS_PER_Q: 60,   // drill timer; per-question time shown green <= 60, amber <= 70, red > 70
};

export const IS_DEMO = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY;
