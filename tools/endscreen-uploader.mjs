// Endscreen-Uploader für den PC des Lobby-Hosts (Windows, Node 20+).
// Liest nach jedem LoL-Custom-Game den Endscreen direkt aus dem League-Client
// (lokale Client-Schnittstelle, nur auf diesem PC) und lädt ihn ins Liga-Repo hoch.
// Die Werte kommen aus dem Spiel selbst, niemand tippt sie ab.
//
// Start:  node endscreen-uploader.mjs
// Einstellungen in endscreen-config.json neben diesem Skript:
//   { "repo": "M-Efe20/aachen-gaming-liga", "token": "github_pat_...", "lolPfad": "C:\\Riot Games\\League of Legends", "nurCustom": true }
import { readFile } from 'node:fs/promises';
import { request } from 'node:https';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const hier = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(await readFile(join(hier, 'endscreen-config.json'), 'utf8'));
const lolPfad = cfg.lolPfad || 'C:\\Riot Games\\League of Legends';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gesendet = new Set();

// Der Client nutzt ein selbst signiertes Zertifikat auf 127.0.0.1, daher nur hier ohne Zertifikatsprüfung.
function lcu(port, pass, path) {
  return new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port, path, rejectUnauthorized: false,
      headers: { Authorization: 'Basic ' + Buffer.from('riot:' + pass).toString('base64'), Accept: 'application/json' } }, res => {
      let d = ''; res.on('data', c => d += c); res.on('end', () => res.statusCode === 200 ? ok(JSON.parse(d)) : ok(null));
    });
    req.on('error', fail); req.end();
  });
}

async function hochladen(name, daten) {
  const url = `https://api.github.com/repos/${cfg.repo}/contents/data/endscreens/${name}`;
  const r = await fetch(url, { method: 'PUT', headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json' },
    body: JSON.stringify({ message: `Endscreen ${name}`, content: Buffer.from(JSON.stringify(daten, null, 2) + '\n').toString('base64') }) });
  if (r.status === 422) return 'schon vorhanden';
  if (!r.ok) throw new Error('GitHub antwortet ' + r.status);
  return 'hochgeladen';
}

const zahl = (s, ...keys) => keys.reduce((sum, k) => sum + (+s?.[k] || 0), 0);

function umwandeln(eog) {
  return {
    quelle: 'league-client',
    gameId: eog.gameId,
    modus: eog.gameMode, typ: eog.gameType, queue: eog.queueType || '',
    dauer: eog.gameLength,
    zeit: new Date().toISOString(),
    teams: (eog.teams || []).map(t => ({
      sieg: !!t.isWinningTeam,
      spieler: (t.players || []).map(p => ({
        riotId: p.riotIdGameName ? `${p.riotIdGameName}#${p.riotIdTagLine}` : (p.summonerName || ''),
        puuid: p.puuid,
        champ: p.championName || p.skinName || String(p.championId ?? ''),
        k: zahl(p.stats, 'CHAMPIONS_KILLED'), d: zahl(p.stats, 'NUM_DEATHS'), a: zahl(p.stats, 'ASSISTS'),
        dmg: zahl(p.stats, 'TOTAL_DAMAGE_DEALT_TO_CHAMPIONS'),
        cs: zahl(p.stats, 'MINIONS_KILLED', 'NEUTRAL_MINIONS_KILLED'),
        vision: zahl(p.stats, 'VISION_SCORE'),
        gold: zahl(p.stats, 'GOLD_EARNED')
      }))
    }))
  };
}

console.log('Endscreen-Uploader läuft. Fenster offen lassen, solange ihr Liga-Spiele spielt.');
for (;;) {
  try {
    const lock = (await readFile(join(lolPfad, 'lockfile'), 'utf8')).split(':'); // name:pid:port:passwort:protokoll
    const eog = await lcu(lock[2], lock[3], '/lol-end-of-game/v1/eog-stats-block');
    if (eog?.gameId && !gesendet.has(eog.gameId)) {
      gesendet.add(eog.gameId);
      const custom = eog.gameType === 'CUSTOM_GAME' || !eog.queueType;
      if (custom || cfg.nurCustom === false) {
        const d = umwandeln(eog);
        console.log(`Spiel ${eog.gameId}: ${await hochladen(`lol-${eog.gameId}.json`, d)}`);
      } else console.log(`Spiel ${eog.gameId} ist kein Custom Game, ignoriert.`);
    }
  } catch (e) {
    if (e.code !== 'ENOENT' && e.code !== 'ECONNREFUSED') console.log('Fehler:', e.message);
  }
  await sleep(10000);
}
