// Übernimmt hochgeladene Endscreens (data/endscreens/*.json) in die Liga:
// Stats je Spieler, automatischer MVP und – falls NeatQueue noch nichts geliefert hat – das Ergebnis.
import { readFile, writeFile, readdir } from 'node:fs/promises';

const liga = JSON.parse(await readFile('data/liga.json', 'utf8'));
const L = liga.ligen.find(l => l.id === 'lol'); if (!L) process.exit(0);
const done = new Set(liga.endscreensVerarbeitet || []);
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, '');

// Riot-ID -> {team, name}
const wer = {};
for (const t of L.teams) for (const p of t.spieler) if (p.riotId) wer[norm(p.riotId)] = { t, p };

const mehrheit = sp => {
  const z = {}; for (const s of sp) { const o = wer[norm(s.riotId)]; if (o) z[o.t.id] = (z[o.t.id] || 0) + 1; }
  const b = Object.entries(z).sort((a, b) => b[1] - a[1])[0]; return b && b[1] * 2 > sp.length ? b[0] : null;
};

let files = []; try { files = (await readdir('data/endscreens')).filter(f => f.endsWith('.json')).sort(); } catch {}
let neu = 0;
for (const f of files) {
  if (done.has(f)) continue;
  const e = JSON.parse(await readFile('data/endscreens/' + f, 'utf8'));
  done.add(f);
  if (e.teams?.length !== 2) continue;
  const [A, B] = e.teams.map(t => mehrheit(t.spieler));
  if (!A || !B || A === B) { console.log(`${f}: keine zwei Liga-Teams erkannt, übersprungen.`); continue; }
  const paar = s => [s.heim, s.gast].sort().join() === [A, B].sort().join();
  // Spiel wählen: zuerst eins, das NeatQueue schon gefüllt hat, aber noch Endscreens braucht, sonst das nächste offene
  const kandidaten = L.spiele.filter(paar).sort((x, y) => String(x.datum).localeCompare(String(y.datum)));
  const bo = s => s.bo || 1;
  const spiel = kandidaten.find(s => (s.ergebnis || s.zwischenstand) && (s.endscreens || []).length < (s.neatqueue || []).length)
    || kandidaten.find(s => !s.ergebnis);
  if (!spiel) { console.log(`${f}: kein passendes Liga-Spiel ${A} gegen ${B}.`); continue; }

  const alle = e.teams.flatMap((t, i) => t.spieler.map(s => ({ ...s, sieg: t.sieg, team: i === 0 ? A : B })));
  const stats = alle.filter(s => wer[norm(s.riotId)]).map(s => ({
    spieler: wer[norm(s.riotId)].p.name, k: s.k, d: s.d, a: s.a, champ: s.champ, dmg: s.dmg, cs: s.cs, vision: s.vision, gold: s.gold, min: e.dauer ? Math.round(e.dauer / 6) / 10 : undefined, spiel: e.gameId
  }));
  spiel.stats = [...(spiel.stats || []).filter(s => s.spiel !== e.gameId), ...stats];
  // MVP automatisch: beste Wertung im Siegerteam (KDA, Kill-Beteiligung, Schaden)
  const sieger = alle.filter(s => s.sieg && wer[norm(s.riotId)]);
  const teamKills = sieger.reduce((x, s) => x + s.k, 0) || 1, maxDmg = Math.max(1, ...sieger.map(s => s.dmg));
  const wert = s => (s.k + s.a) / Math.max(1, s.d) + 3 * (s.k + s.a) / teamKills + 2 * s.dmg / maxDmg;
  const mvp = [...sieger].sort((a, b) => wert(b) - wert(a))[0];
  if (mvp) spiel.mvp = wer[norm(mvp.riotId)].p.name;

  // Ergebnis nur setzen, wenn NeatQueue dieses Spiel nicht schon gezählt hat
  if (!(spiel.neatqueue || []).length) {
    const st = spiel.zwischenstand || { heim: 0, gast: 0 }, w = e.teams.findIndex(t => t.sieg);
    const siegTeam = w === 0 ? A : w === 1 ? B : null;
    if (siegTeam) {
      siegTeam === spiel.heim ? st.heim++ : st.gast++;
      const fertig = bo(spiel) % 2 ? Math.max(st.heim, st.gast) > bo(spiel) / 2 : st.heim + st.gast >= bo(spiel);
      if (fertig) { spiel.ergebnis = st; delete spiel.zwischenstand; } else spiel.zwischenstand = st;
      spiel.quelle = 'league-client';
    }
  }
  (spiel.endscreens ||= []).push(f);
  neu++; console.log(`${f} -> ${spiel.id}, MVP ${spiel.mvp || '–'}`);
}
liga.endscreensVerarbeitet = [...done];
await writeFile('data/liga.json', JSON.stringify(liga, null, 2) + '\n');
console.log(`${neu} Endscreens übernommen.`);
