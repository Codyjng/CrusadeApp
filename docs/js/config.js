// Point these at your Supabase project (Dashboard → Settings → API).
// While they hold the placeholder values below, the app runs in demo
// mode with in-memory data so you can click through every screen.
export const SUPABASE_URL = "https://xqhmfulveukdmtucjyjw.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_z28axpZDUAtD_-DeNBnOgQ_sBscJBDs";

// Storage bucket for story images (create it as a public bucket).
export const STORY_BUCKET = "story";

// Crusade core-rule limits. Adjust here if your group house-rules them.
export const LIMITS = {
  MAX_XP: 50,        // a unit stops earning XP past this
  MAX_HONORS: 3,     // battle honors per unit
  MAX_SCARS: 3,      // battle scars per unit
};

export const isDemo = () => SUPABASE_URL.includes("YOUR-PROJECT");
