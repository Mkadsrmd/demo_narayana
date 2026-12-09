// =====================================================================
// ThangamOS / JewelOS — cloud configuration (CRM + Billing sync)
// ---------------------------------------------------------------------
// 1. In Supabase: Project Settings -> Data API (or API) and copy
//      • Project URL          -> paste into `url` below
//      • publishable / anon key -> paste into `publishableKey` below
// 2. Run the SQL files in /supabase (01 -> 02 -> 03 -> 04) once.
// 3. Reload the app. The Login screen appears automatically.
//
// Leave BOTH values blank to keep running fully offline on this device.
// These two values are safe in the browser because Row-Level Security is on.
// NEVER put a Supabase "secret" or "service_role" key in this file.
// =====================================================================
window.JEWELOS_SUPABASE = {
  url: "",                 // e.g. "https://xxxxxxxx.supabase.co"
  publishableKey: "",      // the publishable / anon key (starts with "sb_publishable_" or "eyJ...")

  // Optional: pin to one shop if an account belongs to several.
  // Leave blank to use the first active shop assigned to the signed-in user.
  preferredShopId: "",

  // Web page and phone: sign in again after this many days (also the offline limit there).
  sessionDays: { owner: 7, staff: 7, admin: 1 },

  // Pendrive (Windows) app: sign in once per pendrive. It can work offline for
  // `offlineDays`; after that it must reach the internet once (no password needed).
  pendrive: { sessionDays: 3650, offlineDays: 7 }
};
