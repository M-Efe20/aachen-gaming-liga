// Übernimmt Liga-Ergebnisse aus NeatQueue (Sieger-Abstimmung in Discord) nach data/liga.json.
// Nutzt die öffentliche, kostenlose NeatQueue-API (ohne Token): GET /api/v1/history/{server_id}
// Zuordnung: Jeder Spieler in liga.json hat eine "discordId". Gehören die Spieler einer
// NeatQueue-Seite mehrheitlich zu Liga-Team A und die der anderen zu Team B, wird das
// nächste offene Liga-Spiel A gegen B mit dem Ergebnis gefüllt.
import { readFile, writeFile } from 'node:fs/promises';

const liga = JSON.parse(await readFile('data/liga.json', 'utf8'));
const nq = liga.neatqueue || {};
if (!nq.server) { console.log('Kein neatqueue.server in data/liga.json, nichts zu tun.'); process.exit(0); }
const done = new Set(nq.verarbeitet || []);

const url = `https://api.neatqueue.com/api/v1/history/${nq.server}?order=asc&page_size=200${nq.queue ? '&queue_name=' + encodeURIComponent(nq.queue) : ''}`;
const res = await fetch(url);
if (!res.ok) { console.log(`NeatQueue antwortet ${res.status}`); process.exit(0); }
const items = (await res.json()).data || [];

const num = m => m.game_num ?? m.game_number ?? m.match_number ?? m.game ?? m.id;
const teamsOf = m => m.teams || m.players_by_team || [];
const winnerOf = m => m.winner ?? m.winning_team_index ?? m.winning_team;
const pid = p => String(p?.id ?? p?.user_id ?? p?.discord_id ?? p ?? '');

// Discord-ID -> {liga, team}
const owner = {};
for (const l of liga.ligen) for (const t of l.teams) for (const p of t.spieler) if (p.discordId) (owner[p.discordId] ||= []).push({ l, t, p });

function mehrheit(players, ligaId) {
  const z = {};
  for (const p of players) for (const o of owner[pid(p)] || []) if (o.l.id === ligaId) z[o.t.id] = (z[o.t.id] || 0) + 1;
  const best = Object.entries(z).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] * 2 > players.length ? best[0] : null;
}

let neu = 0;
for (const m of items) {
  const n = num(m); if (n == null || done.has(String(n))) continue;
  const teams = teamsOf(m), w = +winnerOf(m);
  if (teams.length !== 2 || !(w === 0 || w === 1 || w === 2)) continue; // abgebrochen oder noch offen
  const q = String(m.queue_name || m.queue || '').toLowerCase();
  const ligaId = nq.zuordnung?.[q] || (/val/.test(q) ? 'val' : 'lol');
  const L = liga.ligen.find(l => l.id === ligaId); if (!L) continue;
  const a = mehrheit(teams[0], ligaId), b = mehrheit(teams[1], ligaId);
  done.add(String(n));
  if (!a || !b || a === b) { console.log(`Spiel #${n}: keine eindeutigen Liga-Teams, übersprungen.`); continue; }
  const spiel = L.spiele.filter(s => !s.ergebnis && [s.heim, s.gast].sort().join() === [a, b].sort().join())
    .sort((x, y) => String(x.datum).localeCompare(String(y.datum)))[0];
  if (!spiel) { console.log(`Spiel #${n}: kein offenes Liga-Spiel ${a} gegen ${b}.`); continue; }
  if (w === 2) { console.log(`Spiel #${n}: Unentschieden gemeldet, bitte von Hand eintragen.`); continue; }
  const sieger = w === 0 ? a : b;
  const e = spiel.zwischenstand || { heim: 0, gast: 0 };
  if (sieger === spiel.heim) e.heim++; else e.gast++;
  (spiel.neatqueue ||= []).push(String(n));
  // Bei Bo3/Bo5 erst als Ergebnis werten, wenn die Serie entschieden ist
  const bo = spiel.bo || 1, fertig = bo % 2 ? Math.max(e.heim, e.gast) > bo / 2 : e.heim + e.gast >= bo;
  if (fertig) { spiel.ergebnis = e; delete spiel.zwischenstand; } else spiel.zwischenstand = e;
  spiel.quelle = 'neatqueue';
  neu++; console.log(`Spiel #${n} -> ${spiel.id}: ${e.heim}:${e.gast}${fertig ? '' : ' (läuft noch)'}`);
}

liga.neatqueue = { ...nq, verarbeitet: [...done] };
await writeFile('data/liga.json', JSON.stringify(liga, null, 2) + '\n');
console.log(`${neu} neue Ergebnisse übernommen.`);
