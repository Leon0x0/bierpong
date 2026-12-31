import { PUBLIC_URL } from './config.js';
import { configured, connect, currentUser, signInGuest, signInAdmin, listen, createTournament, saveTournament, saveTip, registerPlayer } from './cloud.js';

const KEY = 'bierpong-turnier-v1';
const ROOM_KEY = 'bierpong-room';
const NAME_KEY = 'bierpong-nickname';
const NOTIFY_KEY = 'bierpong-notifications';
const SENT_KEY = 'bierpong-sent-notifications';
const $ = (selector) => document.querySelector(selector);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const dateText = (value) => value ? new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : 'Noch offen';
const timeText = (value) => value ? new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : '–';
const localInput = (date) => { const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
const randomId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;

let legacyState;
try { legacyState = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { legacyState = null; }
if (!legacyState || !Array.isArray(legacyState.teams) || !Array.isArray(legacyState.matches)) legacyState = null;
let state = null;
let code = localStorage.getItem(ROOM_KEY) || '';
let nickname = localStorage.getItem(NAME_KEY) || '';
let user = null;
let unsubscribe = null;
let remoteTips = [];
let players = [];
let cloudReady = false;
let cloudError = '';
let joinError = '';
let selectedMatch = null;
let activeTab = 'team';
let toastTimer;
let lastNotice = '';
let lastBlocks = '';

function isAdmin() { return !!state && !!user && user.uid === state.adminUid; }
function save() {
  if (!isAdmin()) return Promise.resolve();
  return saveTournament(code, state).catch((error) => { toast(`Speichern fehlgeschlagen: ${error.message}`); throw error; });
}
function publicUrl() {
  try { const url = new URL(PUBLIC_URL); return url.protocol === 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1' ? url.href : null; }
  catch { return null; }
}
function inviteUrl() {
  const url = publicUrl();
  return url ? `${url}${state && code ? `?code=${encodeURIComponent(code)}` : ''}` : null;
}
function shareHtml() {
  const url = inviteUrl();
  if (!url) return '<div class="panel share-panel"><h3>Öffentliche URL fehlt</h3><p>Trage nach dem Deployment die HTTPS-Adresse in <code>config.js</code> als <code>PUBLIC_URL</code> ein. Ein QR-Code zu localhost wäre für Gäste nicht erreichbar.</p></div>';
  let qr = '';
  if (window.qrcode) {
    const maker = window.qrcode(0, 'M'); maker.addData(url); maker.make();
    qr = maker.createSvgTag({ cellSize: 5, margin: 3, scalable: true });
  }
  return `<div class="panel share-panel"><div><div class="eyebrow">Einladung</div><h3>Auf dem Handy öffnen</h3><p>QR-Code scannen oder die öffentliche URL teilen.${code ? ` Turniercode: <strong>${esc(code)}</strong>` : ''}</p><div class="share-link"><input id="share-url" aria-label="Öffentliche Turnier-URL" readonly value="${esc(url)}"><button class="btn" data-action="copy-url">URL kopieren</button></div></div><div class="qr" role="img" aria-label="QR-Code zur öffentlichen Turnierseite">${qr || '<span>QR-Code konnte nicht geladen werden.</span>'}</div></div>`;
}
function applyTips() {
  if (!state) return;
  for (const match of [...state.matches, ...(state.final ? [state.final] : [])]) {
    match.tips = remoteTips.filter((tip) => tip.matchId === match.id && tip.a === match.a && tip.b === match.b);
  }
}
function stopListening() { unsubscribe?.(); unsubscribe = null; }
function openTournament(nextCode) {
  stopListening();
  activeTab = 'team'; selectedMatch = null;
  code = nextCode.toUpperCase();
  localStorage.setItem(ROOM_KEY, code);
  state = null; remoteTips = []; players = []; joinError = '';
  unsubscribe = listen(code, (data) => {
    if (!data) { state = null; joinError = 'Turniercode nicht gefunden.'; render(); return; }
    state = data;
    state.notifications = localStorage.getItem(NOTIFY_KEY) === '1';
    try { state.sentNotifications = JSON.parse(localStorage.getItem(SENT_KEY) || '[]'); } catch { state.sentNotifications = []; }
    applyTips(); render();
  }, (tips) => { remoteTips = tips; applyTips(); if (state) render(); }, (nextPlayers) => { players = nextPlayers; if (state) render(); }, (error) => { cloudError = error.message; render(); });
  render();
}
function makeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8); crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join('');
}
function toast(message) {
  let node = $('#toast');
  if (!node) { node = document.createElement('div'); node.id = 'toast'; node.className = 'toast'; document.body.append(node); }
  node.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.remove(), 4200);
}
function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    const j = bytes[0] % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function makeMatches(teams) {
  const ids = teams.map((team) => team.id);
  if (ids.length % 2) ids.push(null);
  const rounds = [];
  for (let round = 0; round < ids.length - 1; round++) {
    const games = [];
    for (let i = 0; i < ids.length / 2; i++) {
      const a = ids[i], b = ids[ids.length - 1 - i];
      if (a && b) games.push([a, b]);
    }
    rounds.push(games);
    ids.splice(1, 0, ids.pop());
  }
  return rounds.flatMap((games, round) => games.map(([a, b], index) => ({
    id: `m${round + 1}-${index + 1}`, block: Math.min(2, Math.floor(round * 3 / rounds.length)),
    round: round + 1, a, b, result: null, tips: [], tipsLocked: false
  })));
}
function team(id) { return state.teams.find((item) => item.id === id); }
function myTeam() { return state.teams.find((item) => item.memberUids?.includes(user?.uid) || (!item.memberUids && nickname && item.players.includes(nickname))); }
function standings() {
  return state.teams.map((item) => {
    const row = { team: item, played: 0, wins: 0, draws: 0, losses: 0, hit: 0, conceded: 0, gamePoints: 0, bonus: 0 };
    for (const match of state.matches) {
      if (!match.result) continue;
      if (match.a === item.id || match.b === item.id) {
        const ours = match.a === item.id ? match.result.a : match.result.b;
        const theirs = match.a === item.id ? match.result.b : match.result.a;
        row.played++; row.hit += ours; row.conceded += theirs;
        if (ours > theirs) { row.wins++; row.gamePoints += 3; }
        else if (ours === theirs) { row.draws++; row.gamePoints++; }
        else row.losses++;
      }
      for (const tip of match.tips) {
        if (tip.teamId !== item.id) continue;
        const actual = tip.targetId === match.a ? match.result.a : match.result.b;
        const diff = Math.abs(tip.cups - actual);
        row.bonus += diff === 0 ? 2 : diff === 1 ? 1 : 0;
      }
    }
    row.total = row.gamePoints + row.bonus;
    return row;
  }).sort((a, b) => b.total - a.total || b.gamePoints - a.gamePoints || (b.hit - b.conceded) - (a.hit - a.conceded) || b.hit - a.hit || a.team.name.localeCompare(b.team.name, 'de'));
}
function syncFinal() {
  if (!state.matches.every((match) => match.result)) { state.final = null; return; }
  const [first, second] = standings();
  if (!state.final || state.final.a !== first.team.id || state.final.b !== second.team.id) {
    state.final = { id: 'final', a: first.team.id, b: second.team.id, result: null, tips: [], tipsLocked: false };
  }
}
function matchById(id) { return id === 'final' ? state.final : state.matches.find((match) => match.id === id); }
function matchStatus(match) {
  if (match.result) return '<span class="pill done">Ergebnis</span>';
  if (match.tipsLocked) return '<span class="pill live">Läuft</span>';
  return '<span class="pill">Offen</span>';
}
function matchCard(match, index) {
  const label = match.id === 'final' ? 'Finale' : `Spiel ${index + 1}`;
  return `<article class="match ${match.id === 'final' ? 'final-match' : ''}" data-match="${match.id}">
    <div><div class="match-top"><span class="kicker">${label}</span><span data-status>${matchStatus(match)}</span></div>
    <div class="match-teams"><span>${esc(team(match.a)?.name)}</span><span class="vs">gegen</span><span>${esc(team(match.b)?.name)}</span></div></div>
    <div class="match-actions">${match.result ? `<span class="score">${match.result.a} : ${match.result.b}</span>` : ''}
    <button class="btn small ${match.result ? 'secondary' : ''}" data-action="open" data-id="${match.id}">${match.result ? 'Ansehen' : 'Partie öffnen'}</button></div>
  </article>`;
}
function noticeHtml() {
  const now = Date.now();
  if (state.final?.result) {
    const winner = team(state.final.result.a > state.final.result.b ? state.final.a : state.final.b);
    return `<div class="notice"><div><strong>Turniersieger: ${esc(winner?.name)}!</strong><p>Das Finale ist entschieden. Glückwunsch an das Gewinnerteam.</p></div><span class="pill">Finale</span></div>`;
  }
  const blocks = state.blockTimes.map((value, index) => ({ index, time: new Date(value).getTime() }));
  const started = blocks.filter((block) => now >= block.time).at(-1);
  const next = blocks.find((block) => now < block.time);
  if (started && (!next || now < started.time + 60 * 60000)) {
    return `<div class="notice"><div><strong>Block ${started.index + 1} ist gestartet</strong><p>Die Partien dieses Blocks stehen im Spielplan bereit.</p></div><span class="pill">Jetzt spielen</span></div>`;
  }
  if (next) {
    const minutes = Math.ceil((next.time - now) / 60000);
    return `<div class="notice next"><div><strong>Als Nächstes: Block ${next.index + 1} · ${timeText(state.blockTimes[next.index])} Uhr</strong><p>${minutes <= 15 ? `In ${minutes} Minute${minutes === 1 ? '' : 'n'} geht es los.` : 'Zeit für Teams, Tipps und Vorbereitung.'}</p></div><span class="pill">Vorrunde</span></div>`;
  }
  return `<div class="notice next"><div><strong>Alle Vorrundenblöcke sind gestartet</strong><p>Tragt die offenen Ergebnisse ein, damit das Finale feststeht.</p></div></div>`;
}
function blockStatus(index) {
  const now = Date.now(), time = new Date(state.blockTimes[index]).getTime();
  const nextTime = index < 2 ? new Date(state.blockTimes[index + 1]).getTime() : Infinity;
  return now >= time && now < nextTime ? 'current' : now < time ? 'upcoming' : '';
}
function blockCards() {
  return state.blockTimes.map((time, index) => `<div class="block ${blockStatus(index)}"><small>VORRUNDE · BLOCK ${index + 1}</small><b>${dateText(time)} Uhr</b><p>${state.matches.filter((match) => match.block === index).length} Partien · ${state.matches.filter((match) => match.block === index && match.result).length} erledigt</p></div>`).join('');
}
function standingsHtml() {
  const rows = standings();
  return `<div class="rule"><p><strong>So wird gewertet:</strong> Sieg 3, Unentschieden 1 Spielpunkt. Pro Team ist vor jeder Partie ein Tipp möglich, abgegeben mit Spitznamen. Die Teamzugehörigkeit wird nicht geprüft. Exakt getippte Becherzahl: +2 Bonuspunkte, um einen Becher daneben: +1. Sonst 0. Die Tipps zählen für das tippende Team, auch wenn es nicht mitspielt. Reihenfolge: Gesamtpunkte, Spielpunkte, Becherdifferenz, getroffene Becher, Teamname. Die besten zwei spielen das Finale.</p></div>
  <div class="table-wrap"><table><thead><tr><th>Platz</th><th>Team</th><th>Sp.</th><th>S / U / N</th><th>Becher</th><th>Spielpkt.</th><th>Bonus</th><th>Gesamt</th></tr></thead><tbody>${rows.map((row, index) => `<tr class="${index < 2 ? 'qualifier' : ''}"><td class="rank">${String(index + 1).padStart(2, '0')}</td><td><strong>${esc(row.team.name)}</strong>${index < 2 ? ' <span class="pill">Finalplatz</span>' : ''}</td><td>${row.played}</td><td>${row.wins} / ${row.draws} / ${row.losses}</td><td>${row.hit} : ${row.conceded}</td><td>${row.gamePoints}</td><td>+${row.bonus}</td><td class="total">${row.total}</td></tr>`).join('')}</tbody></table></div>`;
}
function setupHtml() {
  return `<section class="hero"><div><div class="eyebrow">Admin / Vorbereitung</div><h1>Turnier<br>startklar machen.</h1><p>Teamanzahl wählen, Einladung teilen und auf die Anmeldungen warten.</p></div></section>${shareHtml()}
  <section class="section" id="verwaltung"><div class="section-head"><h2>Teamanzahl</h2></div><form id="setup-form" class="panel compact-panel"><div class="field"><label for="team-count">Wie viele Teams?</label><select id="team-count" name="count">${Array.from({ length: 9 }, (_, i) => `<option value="${i + 2}">${i + 2} Teams</option>`).join('')}</select></div><button class="btn" type="submit">Turnier anlegen & Code teilen</button><p class="error" id="setup-error" role="alert"></p></form></section>`;
}
function scheduleForm() {
  return `<form id="schedule-form"><div class="schedule-fields">${state.blockTimes.map((time, index) => `<div class="field"><label for="block-${index}">Block ${index + 1}</label><input id="block-${index}" name="block-${index}" type="datetime-local" value="${esc(time)}" required></div>`).join('')}</div><button class="btn" type="submit">Zeiten speichern</button><p class="error" id="schedule-error" role="alert"></p></form>`;
}
function playersHtml() {
  return `<p><strong>${players.length} angemeldet</strong> · ${state.teamCount} Teams geplant</p><div class="player-list">${players.length ? players.map((player) => `<span class="team-chip">${esc(player.nickname)}</span>`).join('') : '<p class="muted">Noch niemand angemeldet.</p>'}</div>`;
}
function teamsHtml() {
  return `<section class="section" id="teams"><div class="section-head"><h2>Ausgeloste Teams</h2></div><div class="team-grid">${state.teams.map((item) => `<div class="panel"><h3>${esc(item.name)}</h3><p>${item.players.map(esc).join(' · ')}</p></div>`).join('')}</div></section>`;
}
function waitingHtml() {
  const registered = players.some((player) => player.uid === user?.uid);
  return `<section class="hero"><div><div class="eyebrow">${isAdmin() ? 'Admin / Anmeldung' : 'Turnier / Anmeldung'}</div><h1>Alle an Bord?</h1><p>Turniercode: <strong>${esc(code)}</strong>. Die Auslosung startet, sobald alle ihren Namen eingetragen haben.</p></div></section>${shareHtml()}
  <section class="section"><div class="section-head"><h2>Anmeldungen</h2></div><div class="panel">${playersHtml()}${!registered ? `<form id="player-form"><div class="field"><label for="player-name">Dein Name (falls du mitspielst)</label><input id="player-name" name="name" maxlength="24" value="${esc(nickname)}" required></div><button class="btn" type="submit">Jetzt anmelden</button><p class="error" id="player-error" role="alert"></p></form>` : '<p class="pill live">Du bist angemeldet</p>'}</div></section>
  ${isAdmin() ? `<section class="section" id="verwaltung"><div class="section-head"><h2>Verwaltung</h2></div><div class="admin-grid"><div class="panel"><h3>Teamanzahl</h3><p>${state.teamCount} Teams</p><h3>Auslosung</h3><p>Alle Namen da? Dann Spieler zufällig verteilen.</p><button class="btn draw-button" data-action="draw" ${players.length < state.teamCount ? 'disabled' : ''}>${players.length < state.teamCount ? `Noch ${state.teamCount - players.length} Anmeldungen nötig` : 'Teams jetzt auslosen'}</button><p class="error" id="draw-error" role="alert"></p></div><div class="panel alt"><h3>Zeitplan</h3>${scheduleForm()}</div></div></section>` : ''}`;
}
function lobbyHtml() {
  return `<section class="hero"><div><div class="eyebrow">Turnierabend / Gemeinsam spielen</div><h1>Der nächste<br>Wurf zählt.</h1><p>Trag deinen Namen selbst ein und komm ins Turnier. Zeitplan, Tipps und Rangliste sind auf allen Handys live.</p></div><div class="hero-note"><strong>Heute wird gespielt.</strong>2 bis 10 Teams · 10 Becher pro Team</div></section>${shareHtml()}
  ${!configured ? '<div class="notice next"><div><strong>Gemeinsamer Datenspeicher noch nicht eingerichtet</strong><p>Der Admin muss die Firebase-Web-App-Konfiguration in <code>config.js</code> eintragen und die Firestore-Regeln veröffentlichen. Bis dahin ist der Beitritt nicht möglich.</p></div></div>' : ''}
  ${cloudError ? `<div class="notice next"><div><strong>Verbindung fehlgeschlagen</strong><p>${esc(cloudError)}</p></div></div>` : ''}
  <section class="section"><div class="section-head"><div><div class="eyebrow">01 / Beitritt</div><h2>Turnier beitreten</h2></div></div><div class="grid-two"><div class="panel"><form id="join-form"><div class="field"><label for="nickname">Dein Name</label><input id="nickname" name="nickname" maxlength="24" autocomplete="name" value="${esc(nickname)}" placeholder="z. B. Alex" required></div><div class="field detail-section"><label for="join-code">Turniercode</label><input id="join-code" name="code" maxlength="8" autocapitalize="characters" value="${esc(new URLSearchParams(location.search).get('code') || code)}" placeholder="8 Zeichen" required></div><button class="btn detail-section" type="submit" ${!cloudReady ? 'disabled' : ''}>Anmelden</button><p class="error" role="alert">${esc(joinError)}</p></form></div><div class="panel alt"><h3>Für den Admin</h3><p>Mit Google anmelden, Teamanzahl wählen und den Turniercode teilen.</p><button class="btn secondary" data-action="admin-login" ${!cloudReady ? 'disabled' : ''}>Als Admin anmelden</button><p class="help">Name und Turniercode sind kein starker Zugriffsschutz. Teile den Code nur mit Gästen.</p></div></div></section>`;
}
function appHtml() {
  if (!state.teams.length) return waitingHtml();
  if (activeTab === 'team') {
    const mine = myTeam();
    return `<section class="team-home"><div class="eyebrow">Deine Auslosung</div><h1>${mine ? `Du bist in ${esc(mine.name)}` : 'Die Teams stehen fest'}</h1>${mine ? `<h2>Deine Teammitglieder</h2><ul class="member-list">${mine.players.map((name) => `<li>${esc(name)}</li>`).join('')}</ul>` : '<p>Du bist keinem Team zugeteilt. Den Spielplan und die Rangliste kannst du trotzdem ansehen.</p>'}<div id="notice" role="status" aria-live="polite">${noticeHtml()}</div></section><details class="other-teams"><summary>Alle Teams ansehen</summary>${teamsHtml()}</details>`;
  }
  if (activeTab === 'plan') return `<section class="section" id="spielplan"><div class="section-head"><h1>Spielplan</h1><p>Drei Vorrundenblöcke · 10 Becher pro Team</p></div><div id="block-cards" class="block-grid">${blockCards()}</div>${[0, 1, 2].map((block) => `<div class="round-title">Block ${block + 1} <span>${dateText(state.blockTimes[block])} Uhr</span></div><div class="match-list">${state.matches.filter((match) => match.block === block).map((match, index) => matchCard(match, index)).join('')}</div>`).join('')}<div class="round-title">Finale <span>${state.final ? 'Die besten zwei stehen fest' : 'Nach allen Vorrundenergebnissen'}</span></div>${state.final ? matchCard(state.final, 0) : '<div class="empty">Die Finalteams erscheinen nach der Vorrunde.</div>'}</section><div id="match-detail"></div>`;
  if (activeTab === 'ranking') return `<section class="section" id="rangliste"><div class="section-head"><h1>Rangliste</h1><p>Live nach jedem Ergebnis</p></div>${standingsHtml()}</section>`;
  if (activeTab === 'admin' && isAdmin()) return `<section class="section" id="verwaltung"><div class="section-head"><h1>Admin</h1></div><div class="admin-grid"><div class="panel"><h2>Zeitplan</h2>${scheduleForm()}</div><div class="panel alt"><h2>Einladung</h2><p>Turniercode: <strong>${esc(code)}</strong></p>${shareHtml()}</div></div><div class="panel"><h2>Hinweise</h2><button class="btn secondary" data-action="notifications">${state.notifications ? 'Benachrichtigungen ausschalten' : 'Browser-Benachrichtigungen aktivieren'}</button><p class="help">Hinweise erscheinen bei geöffneter Seite.</p></div><button class="btn ghost" data-action="leave">Anderes Turnier öffnen</button></section>`;
  activeTab = 'team'; return appHtml();
}
function detailHtml(match) {
  const locked = match.tipsLocked || !!match.result;
  const options = state.teams.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('');
  const tipRows = match.tips.map((tip) => {
    const actual = match.result ? (tip.targetId === match.a ? match.result.a : match.result.b) : null;
    const bonus = actual === null ? '' : `+${Math.abs(tip.cups - actual) === 0 ? 2 : Math.abs(tip.cups - actual) === 1 ? 1 : 0}`;
    return `<li><span><strong>${esc(tip.nickname || tip.label)}</strong> (${esc(team(tip.teamId)?.name)}): ${tip.cups} Becher für ${esc(team(tip.targetId)?.name)}</span><strong>${bonus}</strong></li>`;
  }).join('');
  return `<section class="section detail-section" id="partie"><div class="section-head"><div><div class="eyebrow">Partie / ${match.id === 'final' ? 'Finale' : `Block ${match.block + 1}`}</div><h2>${esc(team(match.a)?.name)} gegen ${esc(team(match.b)?.name)}</h2></div><button class="btn ghost small" data-action="close">Schließen</button></div>
  <div class="detail-layout"><div class="panel alt"><h3>Spielbeginn</h3><p class="help">Vor Spielbeginn sind Tipps möglich. Der Admin schließt sie mit dem Startknopf.</p>${isAdmin() && !match.result ? `<button class="btn" data-action="start" data-id="${match.id}" ${match.tipsLocked ? 'disabled' : ''}>${match.tipsLocked ? 'Partie läuft' : 'Partie starten & Tipps schließen'}</button>` : `<span class="pill ${locked ? 'live' : ''}">${locked ? 'Partie läuft' : 'Noch offen'}</span>`}</div>
  <div class="panel"><h3>Becher tippen</h3><p class="inline-note">Ein Tipp pro Team und Partie. Nur die Person, die ihn abgegeben hat, kann ihn vor dem Start ändern.</p>${locked ? '<p class="pill">Tipps geschlossen</p>' : `<form id="tip-form" data-id="${match.id}"><div class="form-row"><div class="field"><label for="tipper">Für welches Team tippst du?</label><select id="tipper" name="tipper">${options}</select></div><div class="field"><label for="tip-target">Wessen Treffer?</label><select id="tip-target" name="target"><option value="${match.a}">${esc(team(match.a)?.name)}</option><option value="${match.b}">${esc(team(match.b)?.name)}</option></select></div><div class="field" style="max-width:90px"><label for="tip-cups">Becher</label><select id="tip-cups" name="cups">${Array.from({ length: 11 }, (_, i) => `<option value="${i}">${i}</option>`).join('')}</select></div><button class="btn" type="submit">Tipp speichern</button></div><p class="error" id="tip-error" role="alert"></p></form>`}<ul class="bet-list">${tipRows || '<li class="muted">Noch keine Tipps.</li>'}</ul></div></div>
  ${isAdmin() ? `<div class="panel detail-section"><h3>Ergebnis eintragen</h3><p class="inline-note">Getroffene Becher je Team, jeweils 0 bis 10. Ein geändertes Vorrundenergebnis aktualisiert Rangliste und Finalplätze.</p><form id="result-form" data-id="${match.id}"><div class="result-fields"><div class="field"><label for="score-a">${esc(team(match.a)?.name)}</label><input id="score-a" name="a" type="number" min="0" max="10" step="1" inputmode="numeric" value="${match.result?.a ?? ''}" required></div><span class="divider">:</span><div class="field"><label for="score-b">${esc(team(match.b)?.name)}</label><input id="score-b" name="b" type="number" min="0" max="10" step="1" inputmode="numeric" value="${match.result?.b ?? ''}" required></div><button class="btn" type="submit">Ergebnis speichern</button></div><p class="error" id="result-error" role="alert"></p></form>${match.result ? `<button class="btn ghost danger small" data-action="clear-result" data-id="${match.id}">Ergebnis entfernen</button>` : ''}</div>` : ''}</section>`;
}
function render() {
  $('#app').innerHTML = state ? appHtml() : user && !user.isAnonymous && cloudReady ? setupHtml() : lobbyHtml();
  const nav = $('.topbar nav');
  if (nav) {
    nav.hidden = !state?.teams.length;
    nav.innerHTML = nav.hidden ? '' : [['team', 'Mein Team'], ['plan', 'Spielplan'], ['ranking', 'Rangliste'], ...(isAdmin() ? [['admin', 'Admin']] : [])].map(([tab, label]) => `<button type="button" data-tab="${tab}" ${activeTab === tab ? 'aria-current="page"' : ''}>${label}</button>`).join('');
  }
  if (state && selectedMatch) {
    const match = matchById(selectedMatch);
    if (match) $('#match-detail').innerHTML = detailHtml(match);
    else selectedMatch = null;
  }
}
function refreshClock() {
  if (!state) return;
  document.querySelectorAll('[data-match]').forEach((node) => {
    const match = matchById(node.dataset.match);
    if (match) node.querySelector('[data-status]').innerHTML = matchStatus(match);
  });
  const notice = $('#notice'), nextNotice = noticeHtml();
  if (notice && nextNotice !== lastNotice) { notice.innerHTML = nextNotice; lastNotice = nextNotice; }
  const cards = $('#block-cards'), nextBlocks = blockCards();
  if (cards && nextBlocks !== lastBlocks) { cards.innerHTML = nextBlocks; lastBlocks = nextBlocks; }
  checkNotifications();
}
function checkNotifications() {
  if (!state?.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  const now = Date.now();
  for (let i = 0; i < 3; i++) {
    const time = new Date(state.blockTimes[i]).getTime();
    for (const [kind, from, to, title, body] of [
      ['soon', time - 15 * 60000, time, `Block ${i + 1} beginnt bald`, `Start um ${timeText(state.blockTimes[i])} Uhr. Teams und Tipps vorbereiten!`],
      ['start', time, time + 2 * 60000, `Block ${i + 1} startet jetzt`, 'Die nächsten Partien können beginnen.']
    ]) {
      const key = `${i}-${kind}-${state.blockTimes[i]}`;
      if (now >= from && now < to && !state.sentNotifications.includes(key)) {
        try { new Notification(title, { body, tag: key }); } catch { return; }
        state.sentNotifications.push(key); localStorage.setItem(SENT_KEY, JSON.stringify(state.sentNotifications));
      }
    }
  }
}

document.addEventListener('click', async (event) => {
  const tab = event.target.closest('[data-tab]');
  if (tab) { activeTab = tab.dataset.tab; selectedMatch = null; render(); window.scrollTo(0, 0); return; }
  const button = event.target.closest('[data-action]'); if (!button) return;
  const action = button.dataset.action, id = button.dataset.id;
  if (action === 'copy-url') {
    try { await navigator.clipboard.writeText(inviteUrl()); toast('Öffentliche URL kopiert.'); }
    catch { toast('Kopieren nicht möglich. Die URL kann im Feld markiert werden.'); }
    return;
  }
  if (action === 'admin-login') {
    try { await signInAdmin(); toast('Als Admin angemeldet.'); }
    catch (error) { toast(`Anmeldung fehlgeschlagen: ${error.message}`); }
    return;
  }
  if (action === 'leave') {
    stopListening(); state = null; code = ''; nickname = ''; selectedMatch = null;
    localStorage.removeItem(ROOM_KEY); localStorage.removeItem(NAME_KEY);
    history.replaceState(null, '', location.pathname);
    render(); window.scrollTo(0, 0); return;
  }
  if (action === 'migrate') {
    if (!legacyState || !user || user.isAnonymous) return;
    const old = legacyState, nextCode = makeCode();
    try {
      await createTournament(nextCode, old);
      for (const match of [...old.matches, ...(old.final ? [old.final] : [])]) {
        for (const tip of match.tips || []) {
          await saveTip(nextCode, match, { nickname: String(tip.label || 'Team').slice(0, 24), teamId: tip.teamId, targetId: tip.targetId, cups: tip.cups });
        }
      }
      legacyState = null; openTournament(nextCode); toast('Lokales Turnier übernommen. Code jetzt teilen.');
    } catch (error) { toast(`Übernahme fehlgeschlagen: ${error.message}`); }
    return;
  }
  if (action === 'open') { selectedMatch = id; render(); $('#partie')?.scrollIntoView({ behavior: 'smooth' }); return; }
  if (action === 'close') { selectedMatch = null; $('#match-detail').innerHTML = ''; return; }
  if (action === 'notifications') {
    if (!isAdmin()) return;
    if (state.notifications) { state.notifications = false; localStorage.removeItem(NOTIFY_KEY); render(); toast('Benachrichtigungen ausgeschaltet.'); return; }
    if (!('Notification' in window)) { toast('Dieser Browser unterstützt keine Benachrichtigungen.'); return; }
    const permission = await Notification.requestPermission();
    state.notifications = permission === 'granted';
    if (state.notifications) localStorage.setItem(NOTIFY_KEY, '1');
    render();
    toast(state.notifications ? 'Benachrichtigungen aktiviert.' : 'Benachrichtigungen wurden nicht erlaubt.'); return;
  }
  if (!isAdmin()) return;
  if (action === 'draw' && !state.teams.length) {
    if (players.length < state.teamCount) { $('#draw-error').textContent = `Mindestens ${state.teamCount} Anmeldungen nötig.`; return; }
    const mixed = shuffle(players);
    state.teams = Array.from({ length: state.teamCount }, (_, index) => {
      const members = mixed.filter((_, position) => position % state.teamCount === index);
      return { id: randomId(), name: `Team ${index + 1}`, players: members.map((person) => person.nickname), memberUids: members.map((person) => person.uid) };
    });
    state.matches = makeMatches(state.teams);
    try { await save(); toast('Teams ausgelost. Spielplan ist bereit!'); } catch { state.teams = []; state.matches = []; }
    render(); return;
  }
  const match = matchById(id); if (!match) return;
  if (action === 'start') match.tipsLocked = true;
  if (action === 'clear-result') { match.result = null; syncFinal(); }
  render(); await save().catch(() => {});
});
document.addEventListener('submit', async (event) => {
  event.preventDefault(); const form = event.target;
  if (form.id === 'join-form') {
    if (!cloudReady) return;
    const nextName = form.elements.namedItem('nickname').value.trim();
    const nextCode = form.elements.namedItem('code').value.trim().toUpperCase();
    if (!nextName || nextName.length > 24 || !/^[A-Z0-9]{8}$/.test(nextCode)) { joinError = 'Spitzname und achtstelligen Turniercode eingeben.'; render(); return; }
    nickname = nextName;
    localStorage.setItem(NAME_KEY, nickname);
    try { if (!currentUser()) await signInGuest(); await registerPlayer(nextCode, nextName); openTournament(nextCode); }
    catch (error) { joinError = `Beitritt fehlgeschlagen: ${error.message}`; render(); }
    return;
  }
  if (form.id === 'player-form') {
    const name = form.elements.namedItem('name').value.trim();
    if (!name || name.length > 24) { $('#player-error').textContent = 'Bitte Namen eingeben.'; return; }
    try { await registerPlayer(code, name); nickname = name; localStorage.setItem(NAME_KEY, name); toast('Du bist angemeldet.'); }
    catch (error) { $('#player-error').textContent = error.message; }
    return;
  }
  if (form.id === 'setup-form') {
    if (!cloudReady || !user || user.isAnonymous) return;
    const count = Number(form.elements.namedItem('count').value);
    const error = $('#setup-error');
    if (!Number.isInteger(count) || count < 2 || count > 10) { error.textContent = 'Bitte 2 bis 10 Teams wählen.'; return; }
    const first = new Date(); first.setMinutes(first.getMinutes() + 30, 0, 0);
    const fresh = { teamCount: count, teams: [], matches: [], final: null, blockTimes: [0, 120, 240].map((minutes) => localInput(new Date(first.getTime() + minutes * 60000))) };
    const nextCode = makeCode();
    try { await createTournament(nextCode, fresh); openTournament(nextCode); window.scrollTo(0, 0); toast('Turnier erstellt. Code jetzt teilen!'); }
    catch (problem) { error.textContent = `Turnier konnte nicht erstellt werden: ${problem.message}`; }
    return;
  }
  if (form.id === 'schedule-form') {
    if (!isAdmin()) return;
    const values = [0, 1, 2].map((i) => form.elements.namedItem(`block-${i}`).value);
    const dates = values.map((value) => new Date(value).getTime());
    if (dates.some((date) => !Number.isFinite(date)) || dates[0] >= dates[1] || dates[1] >= dates[2]) { $('#schedule-error').textContent = 'Bitte drei gültige, aufsteigende Startzeiten wählen.'; return; }
    state.blockTimes = values; state.sentNotifications = []; localStorage.removeItem(SENT_KEY);
    render(); await save().catch(() => {}); toast('Blockzeiten gespeichert.'); return;
  }
  const match = matchById(form.dataset.id); if (!match) return;
  if (form.id === 'tip-form') {
    if (match.tipsLocked || match.result) { toast('Die Tipps für diese Partie sind geschlossen.'); return; }
    const teamId = form.elements.namedItem('tipper').value;
    if (!team(teamId)) return;
    const existing = match.tips.find((tip) => tip.teamId === teamId);
    if (existing && existing.uid !== user?.uid) { $('#tip-error').textContent = 'Für dieses Team wurde schon getippt. Nur die tippende Person kann den Tipp ändern.'; return; }
    const targetId = form.elements.namedItem('target').value, cups = Number(form.elements.namedItem('cups').value);
    if (![match.a, match.b].includes(targetId) || !Number.isInteger(cups) || cups < 0 || cups > 10) return;
    try { await saveTip(code, match, { nickname: nickname || 'Admin', teamId, targetId, cups }); toast('Tipp gespeichert.'); }
    catch (error) { $('#tip-error').textContent = `Tipp konnte nicht gespeichert werden: ${error.message}`; }
    return;
  }
  if (form.id === 'result-form') {
    if (!isAdmin()) return;
    const a = Number(form.elements.namedItem('a').value), b = Number(form.elements.namedItem('b').value);
    if (![a, b].every((value) => Number.isInteger(value) && value >= 0 && value <= 10)) { $('#result-error').textContent = 'Bitte je Team 0 bis 10 Becher eintragen.'; return; }
    if (match.id === 'final' && a === b) { $('#result-error').textContent = 'Im Finale muss ein Sieger feststehen.'; return; }
    match.result = { a, b }; match.tipsLocked = true;
    if (match.id !== 'final') syncFinal();
    render(); await save().catch(() => {}); toast(match.id === 'final' ? `Turniersieger: ${team(a > b ? match.a : match.b).name}!` : 'Ergebnis gespeichert. Rangliste aktualisiert.');
  }
});

render();
setInterval(refreshClock, 1000);
if (configured) {
  connect(async (nextUser) => {
    user = nextUser;
    cloudReady = true;
    if (code && user && !unsubscribe) openTournament(code);
    else if (code && nickname && !user) {
      try { await signInGuest(); } catch (error) { cloudError = error.message; render(); }
    } else render();
  }).catch((error) => { cloudError = error.message; render(); });
}
