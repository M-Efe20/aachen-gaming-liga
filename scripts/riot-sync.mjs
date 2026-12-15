// Holt für alle LoL-Spieler mit Riot-ID Rang und Form aus der Riot-API
// und schreibt sie nach data/riot.json. Läuft per GitHub Action (Node 20+).
// Benötigt die Umgebungsvariable RIOT_API_KEY (Development- oder Personal-Key).
import { readFile, writeFile } from 'node:fs/promises';

const KEY = process.env.RIOT_API_KEY;
if (!KEY) { console.log('Kein RIOT_API_KEY gesetzt, nichts zu tun.'); process.exit(0); }

const liga = JSON.parse(await readFile('data/liga.json', 'utf8'));
let alt = { spieler: {} };
try { alt = JSON.parse(await readFile('data/riot.json', 'utf8')); } catch {}

const platform = liga.riot?.platform || 'euw1';
const regional = liga.riot?.regional || 'europe';
const ANZAHL = 10; // letzte Spiele je Spieler
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Dev-Key-Limit: 100 Anfragen in 2 Minuten -> eine Anfrage alle 1,3 s
let last = 0;
async function riot(host, path) {
  for (let versuch = 0; versuch < 4; versuch++) {
    const warten = last + 1300 - Date.now(); if (warten > 0) await sleep(warten);
    last = Date.now();
    const r = await fetch(`https://${host}.api.riotgames.com${path}`, { headers: { 'X-Riot-Token': KEY } });
    if (r.status === 429) { await sleep((+r.headers.get('retry-after') || 10) * 1000); continue; }
    if (r.status === 404) return null;
    if (r.status === 401 || r.status === 403) throw new Error('Riot-Key ungültig oder abgelaufen (Dev-Keys laufen nach 24 h ab).');
    if (!r.ok) throw new Error(`Riot ${r.status} für ${path}`);
    return r.json();
  }
  throw new Error('Zu viele 429-Antworten');
}

const TIER = { IRON: 'Eisen', BRONZE: 'Bronze', SILVER: 'Silber', GOLD: 'Gold', PLATINUM: 'Platin', EMERALD: 'Smaragd', DIAMOND: 'Diamant', MASTER: 'Meister', GRANDMASTER: 'Großmeister', CHALLENGER: 'Challenger' };

const lol = liga.ligen.find(l => l.id === 'lol');
const ids = [...new Set((lol?.teams || []).flatMap(t => t.spieler.map(p => p.riotId)).filter(id => /.+#.+/.test(id || '')))];
const neu = { aktualisiert: new Date().toISOString(), spieler: {} };

for (const riotId of ids) {
  const prev = alt.spieler?.[riotId] || {};
  try {
    const [name, tag] = riotId.split('#');
    let puuid = prev.puuid;
    if (!puuid) {
      const acc = await riot(regional, `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`);
      if (!acc) { console.log(`Riot-ID nicht gefunden: ${riotId}`); continue; }
      puuid = acc.puuid;
    }
    const entries = await riot(platform, `/lol/league/v4/entries/by-puuid/${puuid}`) || [];
    const solo = entries.find(e => e.queueType === 'RANKED_SOLO_5x5') || entries.find(e => e.queueType === 'RANKED_FLEX_SR');
    const rang = solo ? `${TIER[solo.tier] || solo.tier}${['MASTER','GRANDMASTER','CHALLENGER'].includes(solo.tier) ? '' : ' ' + solo.rank} · ${solo.leaguePoints} LP${solo.queueType === 'RANKED_FLEX_SR' ? ' (Flex)' : ''}` : null;

    const matchIds = await riot(regional, `/lol/match/v5/matches/by-puuid/${puuid}/ids?start=0&count=${ANZAHL}`) || [];
    const cache = prev.spiele || {}, spiele = {};
    for (const id of matchIds) {
      if (cache[id]) { spiele[id] = cache[id]; continue; }
      const m = await riot(regional, `/lol/match/v5/matches/${id}`);
      const p = m?.info?.participants?.find(x => x.puuid === puuid);
      if (p) spiele[id] = { win: p.win, k: p.kills, d: p.deaths, a: p.assists, champ: p.championName, queue: m.info.queueId, zeit: m.info.gameStartTimestamp };
    }
    const list = Object.values(spiele);
    const sum = k => list.reduce((s, x) => s + x[k], 0);
    const champs = Object.entries(list.reduce((o, x) => (o[x.champ] = (o[x.champ] || 0) + 1, o), {})).sort((a, b) => b[1] - a[1]).slice(0, 3).map(c => c[0]);
    neu.spieler[riotId] = {
      puuid, rang, spiele,
      letzte: list.length ? { anzahl: list.length, winrate: list.filter(x => x.win).length / list.length, kda: (sum('k') + sum('a')) / Math.max(1, sum('d')), champs } : null
    };
    console.log(`${riotId}: ${rang || 'ungerankt'}, ${list.length} Spiele`);
  } catch (e) {
    console.log(`Fehler bei ${riotId}: ${e.message}`);
    if (prev.puuid) neu.spieler[riotId] = prev; // alte Daten behalten
    if (/Key ungültig/.test(e.message)) break;
  }
}

await writeFile('data/riot.json', JSON.stringify(neu, null, 2) + '\n');
console.log('data/riot.json geschrieben.');
