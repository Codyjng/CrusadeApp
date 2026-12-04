-- Campaign rules link + scoring content, saved per crusade
alter table campaigns
  add column if not exists rules_label text not null default 'Crusade Campaign Rules',
  add column if not exists rules_url text,
  add column if not exists scoring_content text;

-- Seed the Tyrannic War crusade with its rules link and the scoring rules
update campaigns set
  rules_url = 'https://wahapedia.ru/wh40k10ed/the-rules/tyrannic-war/#Tyrannic-War-Campaign',
  scoring_content = $$
Campaign points are scored per battle, and the size of the battle decides how many are on offer. An alliance that loses or draws still earns points, and an alliance scores only once per battle no matter how many of its members took part:

Incursion: 1 point for a loss, 2 for a draw, 3 for a win.
Strike Force: 1 point for a loss, 3 for a draw, 4 for a win.
Onslaught: 1 point for a loss, 4 for a draw, 5 for a win.

At the end of each phase, the alliance with the most Campaign points is the victor of that phase. If two or more alliances are tied, the tiebreak is the most battles won in that phase; if still tied, there is no victor. Campaign points reset to 0 at the start of every phase.

The victor of a phase gains Strategic points equal to the phase number: the Phase 1 victor gains 1, the Phase 2 victor gains 2, and the Phase 3 victor gains 3. Only the victor gains Strategic points; losing or drawing a phase gains nothing.

At the end of the campaign, the alliance with the most Strategic points wins the campaign.$$::text
where scoring_type = 'tyrannic_war'
  and rules_url is null;
