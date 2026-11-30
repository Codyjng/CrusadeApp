// Data layer. Exposes one API to the app; behind it either the real
// Supabase client or, in demo mode, an in-memory dataset that mirrors
// the seeded crusade. The app never talks to Supabase directly.
import { SUPABASE_URL, SUPABASE_ANON_KEY, isDemo } from "./config.js";

let impl = null;

export async function initDb() {
  impl = isDemo() ? await mockImpl() : await realImpl();
}

export const db = {
  session: () => impl.session(),
  onSessionChange: (cb) => impl.onSessionChange(cb),
  signIn: (email, password) => impl.signIn(email, password),
  signUp: (email, password) => impl.signUp(email, password),
  signOut: () => impl.signOut(),

  select: (table, opts = {}) => impl.select(table, opts),
  insert: (table, rows) => impl.insert(table, rows),
  update: (table, changes, eq) => impl.update(table, changes, eq),
  remove: (table, eq) => impl.remove(table, eq),
  uploadImage: (path, file) => impl.uploadImage(path, file),
  publicImageUrl: (path) => impl.publicImageUrl(path),
};

// ---------------------------------------------------------------- real
async function realImpl() {
  const { createClient } = await import(
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm"
  );
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  const applyQuery = (q, opts) => {
    if (opts.eq) for (const [c, v] of Object.entries(opts.eq)) q = q.eq(c, v);
    if (opts.in) for (const [c, vs] of Object.entries(opts.in)) q = q.in(c, vs);
    if (opts.order) q = q.order(opts.order, { ascending: opts.asc !== false });
    return q;
  };

  return {
    session: async () => {
      const { data } = await sb.auth.getSession();
      return data.session?.user ?? null;
    },
    onSessionChange: (cb) =>
      sb.auth.onAuthStateChange((_e, session) => cb(session?.user ?? null)),
    signIn: async (email, password) => {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    signUp: async (email, password) => {
      const { error } = await sb.auth.signUp({ email, password });
      if (error) throw error;
    },
    signOut: () => sb.auth.signOut(),

    select: async (table, opts = {}) => {
      let q = sb.from(table).select(opts.columns ?? "*");
      q = applyQuery(q, opts);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
    insert: async (table, rows) => {
      const { data, error } = await sb.from(table).insert(rows).select();
      if (error) throw error;
      return data;
    },
    update: async (table, changes, eq) => {
      let q = sb.from(table).update(changes);
      for (const [c, v] of Object.entries(eq)) q = q.eq(c, v);
      const { data, error } = await q.select();
      if (error) throw error;
      return data;
    },
    remove: async (table, eq) => {
      let q = sb.from(table).delete();
      for (const [c, v] of Object.entries(eq)) q = q.eq(c, v);
      const { error } = await q;
      if (error) throw error;
    },
    uploadImage: async (path, file) => {
      const { error } = await sb.storage.from(STORY_BUCKET_PLACEHOLDER).upload(path, file, {
        cacheControl: "3600", upsert: false,
      });
      if (error) throw error;
    },
    publicImageUrl: (path) => `${SUPABASE_URL}/storage/v1/object/public/story/${path}`,
  };
}
const STORY_BUCKET_PLACEHOLDER = "story"; // keep bucket name in one place

// ---------------------------------------------------------------- mock
// In-memory dataset shaped like the seeded Supabase data, with a fake
// auth session. Filters run client-side; good enough to demo every view.
async function mockImpl() {
  const { seedMock } = await import("./mock-data.js");
  const store = seedMock(); // { table: [rows] }
  let user = null;
  const listeners = [];

  const matches = (row, eq) => Object.entries(eq ?? {}).every(([c, v]) => row[c] === v);
  const delay = () => new Promise((r) => setTimeout(r, 60)); // tiny latency, feels real

  const me = () => store.players.find((p) => p.supabase_user_id === user?.id) ?? null;

  return {
    session: async () => user,
    onSessionChange: (cb) => listeners.push(cb),
    signIn: async (email) => {
      // demo: any email logs in as that player (or Cody if unknown)
      const p = store.players.find(
        (x) => (x.email ?? "").toLowerCase() === email.toLowerCase()
      ) ?? store.players.find((x) => x.name === "Cody");
      user = { id: p.supabase_user_id, email: p.email ?? "demo@crusade.app" };
      listeners.forEach((cb) => cb(user));
    },
    signUp: async () => {
      throw new Error("Demo mode: sign in with cody@demo.army, austin@demo.army, miles@demo.army or julian@demo.army");
    },
    signOut: async () => {
      user = null;
      listeners.forEach((cb) => cb(null));
    },

    select: async (table, opts = {}) => {
      await delay();
      let rows = store[table] ?? [];
      if (opts.eq) rows = rows.filter((r) => matches(r, opts.eq));
      if (opts.in)
        for (const [c, vs] of Object.entries(opts.in))
          rows = rows.filter((r) => vs.includes(r[c]));
      if (opts.order)
        rows = [...rows].sort((a, b) =>
          (a[opts.order] > b[opts.order] ? 1 : -1) * (opts.asc === false ? -1 : 1));
      return structuredClone(rows);
    },
    insert: async (table, rowsIn) => {
      await delay();
      const rows = Array.isArray(rowsIn) ? rowsIn : [rowsIn];
      const out = rows.map((r) => ({
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
        ...r,
      }));
      (store[table] ??= []).push(...out.map((r) => ({ ...r })));
      return structuredClone(out);
    },
    update: async (table, changes, eq) => {
      await delay();
      const out = [];
      (store[table] ?? []).forEach((r, i) => {
        if (matches(r, eq)) {
          store[table][i] = { ...r, ...changes };
          out.push({ ...store[table][i] });
        }
      });
      return structuredClone(out);
    },
    remove: async (table, eq) => {
      await delay();
      store[table] = (store[table] ?? []).filter((r) => !matches(r, eq));
    },
    uploadImage: async (path, file) => {
      await delay();
      // demo: keep the image only for this session via an object URL
      return URL.createObjectURL(file);
    },
    publicImageUrl: (path) => `demo://storage/${path}`,
  };
}
