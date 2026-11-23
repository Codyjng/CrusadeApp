# Crusade Data Hub: Notion → Supabase Migration Plan

## Why migrate

The GitHub-hosted site cannot safely use Notion as a backend: the integration token
can't be embedded in a public static page, and Notion's API (~3 requests/second
average) can't absorb the 50–100+ relation lookups a dashboard render needs, let
alone six players refreshing at once. Supabase is called directly from the browser
with the anon key, so GitHub Pages hosting still works with no server of your own.

## Target architecture

- **Data:** Supabase (Postgres) — see `crusade-postgres-schema.sql`
- **Frontend:** static site (React/Vue/plain JS) on GitHub Pages
- **Access:** `supabase-js` in the browser with the anon key; row level security
  allows public reads, writes only for authenticated group members
- **Editing UI:** your own forms/pages replace the Notion tables — this is the
  point of the whole exercise

## Migration phases

### 1. Export from Notion
- Pull every data source via the Notion API or MCP (CSV export per table also
  works from the Notion UI and is faster for the big catalogs: Battle Honors 176
  rows, Agendas 114, Units 73, Requisitions 44, Battle Scars 30, Factions 26).
- Relations export as page URLs/IDs; keep them in the CSVs — they're the join keys.
- Rollups and formulas (Supply Used, Crusade Points, Rank, Strategic Points) do
  **not** need exporting: the schema recomputes them as SQL views.

### 2. Transform
- Map Notion page IDs → new UUIDs with a lookup table per entity.
- Split Notion's multi-relations into junction rows (unit↔honor, unit↔scar,
  participant↔agenda, alliance↔player).
- Normalize option values (Battlefield Role, Table Size, Rank) to the CHECK
  constraints in the schema; anything outside the lists needs a decision.

### 3. Load into Supabase
- Run the schema in the Supabase SQL editor.
- Load in dependency order: factions → players → alliances → campaigns → phases
  → forces → units → catalogs → junctions → battles → participants → trackers.
- Spot-check the views against Notion's numbers (e.g. one force's Supply Used,
  one unit's Crusade Points) before cutting over.

### 4. Build the frontend
- Pages worth building first, in order of how often you'll use them:
  1. Force/Order of Battle view (units with XP, rank, honors, scars)
  2. Battle log + results entry form
  3. Campaign standings (alliances, phases, strategic points)
  4. Faction goal trackers (Tau planets, Custodes endeavours, etc.)
- Reuse the Notion dashboards' logic but design the UI freely — tables where you
  want tables, cards where you want cards.

### 5. Cutover
- Run Notion and Supabase in parallel for one campaign phase if you can.
- Freeze Notion edits on cutover day, do a final delta export, then keep Notion
  read-only as an archive (or export it and close it).

## Stress test results (PostgreSQL 16, 2026-11-20)

The schema loads clean end to end and was verified before delivery:

- **Views correct:** rank boundaries land exactly (5→Battle-ready, 6→Blooded,
  16→Battle-hardened, 31→Heroic, 51→Legendary); crusade points = XP + honors −
  scars verified; supply used and active points sum only active units; alliance
  strategic points score 3/2/1 per phase placement and campaigns_won counts
  winning phases; empty forces and bare units return 0, not NULL.
- **Constraints enforced:** invalid battlefield roles and table sizes rejected;
  junction PKs block awarding the same honor twice.
- **Scale:** with 100k units and 100k junction rows (about 150x the real
  campaign), the rollup views answer in 7–17 ms. Size will never be a problem.
- **Supabase-only pieces:** the `auth.users` FK and the `authenticated` role
  don't exist outside Supabase; stubs for local testing are noted in the SQL
  header. FK-column indexes were added after testing.

## Decisions made

- **Auth: per-player accounts, per-crusade leader.** Each player signs in
  with their own Supabase account, linked via `players.supabase_user_id`.
  The platform model is a company: each crusade has a leader (admin) and
  players (employees). `campaigns.leader_player_id` names the crusade's
  leader; `players.is_organizer` is the platform admin only. The leader
  reads and writes everything for their crusade (all forces, units, phases,
  battles, any record); players write and read only their own things (their
  OoB, their battles) and read the shared crusade records (story, phase
  scores, everyone's battles). RLS helper functions
  (`leads_campaign`, `can_manage_force`, `can_manage_unit`) walk foreign
  keys to existing rows so WITH CHECK works on INSERT. Catalogs
  (factions, honors, scars, agendas, requisitions) are organizer-only.
  Verified with 16 permission tests: leader creates a force for a member,
  adds units, awards honors, creates phases and edits a player's battle;
  cannot touch another crusade; a player founds their own crusade; anon
  reads only.
- **Honor/scar limits** (3 honors, 6 for characters, 3 scars) are enforced
  in the UI using `unit_details.honors_count` / `honors_limit` /
  `scar_count` / `scars_limit`.

## Frontend design (agreed)

- **Homepage = the player's Order of Battle view.** Above the force: a
  queue of battles assigned to them by the campaign leader, and a "New
  battle" card.
- **One shared battle popup.** The player's "New battle" card opens the
  same form the campaign leader uses for creating battle records, with all
  fields (mission, deployment, table size, participants, results, per-unit
  log). The leader doesn't have to pre-create every battle; a player can
  log one and the leader's queue picks it up.
- **Crusade selector on the OoB view.** The player picks which campaign's
  force they're working on; the selection persists so the next load opens
  the same force. Simplest reliable way: `localStorage` in the browser,
  keyed per user. (If you ever want it to follow the player across
  devices, add a `last_force_id uuid` column to `players` and save it
  there instead — one column, no other schema change.)
- **Battle queue source:** battles assigned to the player = rows in
  `battle_participants` whose `battle_id` has no result yet, or a
  `battles.status` column ('scheduled'/'played') added later if you want
  leaders to post challenges without naming participants. Start with the
  participant-based queue; it needs no schema change.

## Repo layout

Create the repo folder wherever you like (e.g. `crusade-hub/`) and tell me
the path; I can write files into it directly. Suggested structure:

    crusade-hub/
      exports/     ← Notion CSV exports go here (one per data source)
      sql/         ← schema + seed scripts
      docs/        ← migration plan
      site/        ← the static frontend (built later)

## Open decisions

- Hosting: plain GitHub Pages works; a GitHub Action can also rebuild the site on
  push if you go the static-generation route.

## Per-campaign scoring (added after review)

Campaigns vary their point values, so nothing is hardcoded in views anymore:

- `campaign_scoring` holds each campaign's battle outcome points per battle size
  (loss/draw/win). Real values: Tyrannic War Incursion 1/2/3, Strike Force 1/3/4,
  Onslaught 1/4/5; Pariah Nexus Incursion 1/2/2, Strike Force 1/2/3, Onslaught 2/3/4.
- `campaign_phases` now carries `strategic_points_victor` and
  `strategic_points_runner_up` per phase, since these vary by campaign AND phase:
  Pariah Nexus pays 2+1, 3+1, 4+0; Tyrannic War pays the victor only, 1/2/3.
- `alliance_details` sums those per-phase values instead of fixed 3/2/1.
- `battle_participants.campaign_points_awarded` logs the points each participant
  earned per the campaign's scoring table, so standings are auditable.
- `campaign_alliances` enrolls each campaign's alliance teams (up to three, two
  is fine, seat 1-3 for display order). `campaign_standings` gives the
  leaderboard within one campaign; `alliance_details` stays career totals.

## Organizer workflow, unit copying, and core-rules compliance (added after the full rules review)

**Per-campaign player assignment.** The organizer picks a crusade, then assigns
each player to one of that campaign's alliances in `campaign_members`
(campaign_id, player_id, alliance_id). A foreign key into `campaign_alliances`
guarantees the alliance is actually enrolled in the same campaign, so a player
can never be filed under a team that isn't fighting. `alliance_members` stays
as the global roster. Forces now carry `campaign_id`: an Order of Battle
belongs to one crusade, and a partial unique index enforces one OoB per player
per campaign. Verified: duplicate OoB rejected, misfiled membership rejected.

**Cross-campaign unit copy.** Units already hang off a force, and a force now
hangs off a campaign, so importing a unit into a new campaign is a plain copy:
insert a new `units` row under the current campaign's force, then copy its
`unit_battle_honors` / `unit_battle_scars` / `unit_battle_requisitions` rows.
The new `units.imported_from_unit_id` column records provenance (and powers an
"imported from Tyrannic War" label). The popup UI the user described — list
the player's campaigns via `campaign_members`, expand to checkboxes per unit —
maps one-to-one onto a single INSERT…SELECT per campaign. Verified end to end:
a Hive Tyrant with an Artificer relic copied between campaigns keeps XP, rank
and honor CP.

**Core-rules compliance, checked against the full Crusade rules:**

- **XP caps.** `units.is_character` (6 honor slots, no XP cap),
  `can_gain_xp` (false for EPIC HERO, FORTIFICATION, SWARM, Summoned and
  Replacement units, which never earn XP), and `xp_cap` (30 for
  non-CHARACTERs; null for no cap; a Legendary Veteran requisition sets it
  back to null). A CHECK constraint blocks XP past the cap at the database
  level. `unit_details.xp_to_cap` shows remaining XP.
- **Out of Action tests.** New `unit_battle_log` table: one row per unit per
  battle with XP gained, kills, whether destroyed, the Out of Action test
  result (2+ passes, 1 fails), and what a failed test cost (lost honor via
  Devastating Blow, or a battle scar). A CHECK keeps result and outcome
  consistent. This is the mandatory per-battle bookkeeping the rules require
  and the old schema had nowhere to put.
- **Honor and scar limits.** 3 battle honors (6 for CHARACTERs), 3 scars.
  `unit_details` exposes `honors_count`, `honors_limit`, `scar_count`,
  `scars_limit` so the UI can grey out the award button; Postgres can't cap a
  junction's row count declaratively, so the app checks before inserting.
- **Relic CP.** `battle_honors.relic_category` now documents the CP values:
  Artificer +1 (any rank), Antiquity +2 (Heroic/Legendary only), Legendary +3
  (Legendary only). Seed the catalogs with those values.
- **Starting values.** Supply limit starts 1000, RP starts 5 and caps at 10
  (CHECK constraint), matching the core rules.

All re-verified on PostgreSQL 16 after these changes: schema loads clean,
constraints fire, the copy flow works, views still aggregate correctly.
