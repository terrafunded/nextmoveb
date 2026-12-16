/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loader } = require("./load.cjs");

function fixture() {
  const state = { allowed: true, sessions: [], cookies: [], lookups: 0 };
  const client = {
    async rpc(name) {
      assert.equal(name, "nm_allow_pin_attempt");
      return { data: state.allowed };
    },
    from(table) {
      if (table === "nm_members") {
        state.lookups++;
        const filters = {};
        return {
          select() { return this; },
          eq(key, value) { filters[key] = value; return this; },
          maybeSingle() {
            assert.deepEqual(filters, { username: "shared_access", role: "member" });
            return { data: state.guest };
          },
        };
      }
      if (table === "nm_pin_windows") {
        return { delete: () => ({ eq: () => ({}) }) };
      }
      assert.equal(table, "nm_sessions");
      return { insert: (row) => { state.sessions.push(row); return { data: null }; } };
    },
  };
  const load = loader({
    "@/lib/config": { config: { supabaseServiceKey: "test-only" } },
    "@/lib/supabase": { db: () => client, must: (res) => res.data },
    "next/navigation": {},
    "next/headers": {
      headers: () => new Headers(),
      cookies: () => ({ set: (name, value, options) => state.cookies.push({ name, value, options }) }),
    },
    react: { cache: (fn) => fn },
  });
  const auth = load("@/lib/auth");
  state.guest = { id: "guest", password_hash: auth.hashPassword("0812") };
  return { auth, state };
}

test("four digits open a dedicated non-admin session on each device", async () => {
  const { auth, state } = fixture();
  for (let i = 0; i < 2; i++) {
    assert.equal(await auth.signInWithPin("0812"), "ok");
    assert.equal(state.sessions[i].member_id, "guest");
    assert.equal(state.cookies[i].options.httpOnly, true);
    assert.equal(auth.hashToken(state.cookies[i].value), state.sessions[i].token_hash);
  }
  assert.notEqual(state.sessions[0].token_hash, state.sessions[1].token_hash);
});

test("invalid input, blocked attempts or missing shared member never create sessions", async () => {
  const { auth, state } = fixture();
  for (const value of ["", "812", "08123", "a812"]) {
    assert.equal(await auth.signInWithPin(value), "invalid");
  }
  assert.equal(state.lookups, 0);
  assert.equal(await auth.signInWithPin("0813"), "invalid");
  state.allowed = false;
  assert.equal(await auth.signInWithPin("0812"), "locked");
  state.allowed = true;
  state.guest = null;
  assert.equal(await auth.signInWithPin("0812"), "unavailable");
  assert.equal(state.sessions.length + state.cookies.length, 0);
});
