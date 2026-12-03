import sys
from pathlib import Path

p = Path("docs/js/views/manage.js")
data = p.read_bytes().decode("utf-8")
nl = "\r\n" if "\r\n" in data else "\n"

old = (
    '            if (member) await db.update("campaign_members", row, { campaign_id: state.campaignId, player_id: member.player_id });' + nl +
    '            else await db.insert("campaign_members", { ...row, campaign_id: state.campaignId });'
)
new = nl.join([
    '            if (member) await db.update("campaign_members", row, { campaign_id: state.campaignId, player_id: member.player_id });',
    '            else {',
    '              await db.insert("campaign_members", { ...row, campaign_id: state.campaignId });',
    '              // every player gets an order of battle the moment they join, so',
    '              // leaders can review it right away (empty until they fill it in)',
    '              const existing = await db.select("forces", { eq: { campaign_id: state.campaignId, player_id: player.value } });',
    '              if (!existing.length) {',
    '                const pname = players.find((p) => p.id === player.value)?.name ?? "Player";',
    '                await db.insert("forces", {',
    '                  campaign_id: state.campaignId,',
    '                  player_id: player.value,',
    "                  name: `${pname}'s force`,",
    '                });',
    '              }',
    '            }',
])
count = data.count(old)
if count != 1:
    raise SystemExit(f"expected 1 match, found {count}")
p.write_bytes(data.replace(old, new).encode("utf-8"))
print("spliced OK")
