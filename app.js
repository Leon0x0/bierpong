const KEY = 'bierpong-turnier-v1';
const $ = (selector) => document.querySelector(selector);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const dateText = (value) => value ? new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : 'Noch offen';
const timeText = (value) => value ? new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : '–';
const localInput = (date) => { const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
const randomId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;

let state;
try { state = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { state = null; }
if (!state || !Array.isArray(state.teams) || !Array.isArray(state.matches)) state = null;
let selectedMatch = null;
let toastTimer;
let lastNotice = '';
let lastBlocks = '';

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast('Speichern fehlgeschlagen. Prüfe den freien Speicherplatz des Browsers.'); }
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
    id: `m${round + 1}-${index + 1}`, block: round < 2 ? 0 : round < 4 ? 1 : 2,
    round: round + 1, a, b, result: null, tips: [], tipsLocked: false, timer: { remaining: 600000, endAt: null, started: false }
  })));
}
function team(id) { return state.teams.find((item) => item.id === id); }
function timerRemaining(match) { return match.timer.endAt ? Math.max(0, match.timer.endAt - Date.now()) : match.timer.remaining; }
function timerLabel(ms) { const seconds = Math.ceil(ms / 1000); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }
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
    state.final = { id: 'final', a: first.team.id, b: second.team.id, result: null, tips: [], tipsLocked: false, timer: { remaining: 600000, endAt: null, started: false } };
  }
}
function matchById(id) { return id === 'final' ? state.final : state.matches.find((match) => match.id === id); }
function matchStatus(match) {
  if (match.result) return '<span class="pill done">Ergebnis</span>';
  if (match.timer.started && timerRemaining(match) === 0) return '<span class="pill done">Zeit abgelaufen</span>';
  if (match.timer.endAt) return '<span class="pill live">Läuft</span>';
  if (match.timer.started) return '<span class="pill">Pausiert</span>';
  return '<span class="pill">Offen</span>';
}
function matchCard(match, index) {
  const label = match.id === 'final' ? 'Finale' : `Spiel ${index + 1}`;
  return `<article class="match ${match.id === 'final' ? 'final-match' : ''}" data-match="${match.id}">
    <div><div class="match-top"><span class="kicker">${label}</span><span data-status>${matchStatus(match)}</span></div>
    <div class="match-teams"><span>${esc(team(match.a)?.name)}</span><span class="vs">gegen</span><span>${esc(team(match.b)?.name)}</span></div></div>
    <div class="match-actions">${match.result ? `<span class="score">${match.result.a} : ${match.result.b}</span>` : `<span class="timer" data-timer="${match.id}">${timerLabel(timerRemaining(match))}</span>`}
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
  return `<div class="rule"><p><strong>So wird gewertet:</strong> Sieg 3, Unentschieden 1 Spielpunkt. Pro Team ist vor jeder Partie ein Tipp möglich – abgegeben durch das Team oder eine Person aus dem Team. Exakt getippte Becherzahl: +2 Bonuspunkte, um einen Becher daneben: +1. Sonst 0. Die Tipps zählen für das tippende Team, auch wenn es nicht mitspielt. Reihenfolge: Gesamtpunkte, Spielpunkte, Becherdifferenz, getroffene Becher, Teamname. Die besten zwei spielen das Finale.</p></div>
  <div class="table-wrap"><table><thead><tr><th>Platz</th><th>Team</th><th>Sp.</th><th>S / U / N</th><th>Becher</th><th>Spielpkt.</th><th>Bonus</th><th>Gesamt</th></tr></thead><tbody>${rows.map((row, index) => `<tr class="${index < 2 ? 'qualifier' : ''}"><td class="rank">${String(index + 1).padStart(2, '0')}</td><td><strong>${esc(row.team.name)}</strong>${index < 2 ? ' <span class="pill">Finalplatz</span>' : ''}</td><td>${row.played}</td><td>${row.wins} / ${row.draws} / ${row.losses}</td><td>${row.hit} : ${row.conceded}</td><td>${row.gamePoints}</td><td>+${row.bonus}</td><td class="total">${row.total}</td></tr>`).join('')}</tbody></table></div>`;
}
function setupHtml() {
  return `<section class="hero"><div><div class="eyebrow">Turnierabend / Alles an einem Ort</div><h1>Aufstellen.<br>Werfen. Feiern.</h1><p>Teams mischen, drei Vorrunden spielen und die zwei Besten ins Finale schicken. Der Spielstand bleibt auf diesem Gerät gespeichert.</p></div><div class="hero-note"><strong>Heute wird gespielt.</strong>5 oder 6 Teams · 6 Becher · 10 Minuten pro Partie</div></section>
    <section class="section setup-hero" id="verwaltung"><div class="section-head"><div><div class="eyebrow">01 / Vorbereitung</div><h2>Turnier anlegen</h2></div></div>
    <form id="setup-form" class="grid-two"><div class="panel"><div class="field"><label for="players">Spielerinnen und Spieler</label><textarea id="players" name="players" placeholder="Ein Name pro Zeile&#10;Alex&#10;Mika&#10;Sam" required></textarea></div><p class="help">Mindestens eine Person pro Team. Die Verteilung wird zufällig und möglichst gleichmäßig.</p></div>
    <div class="panel alt"><div class="field"><label for="team-count">Anzahl Teams</label><select id="team-count" name="count"><option value="5">5 Teams</option><option value="6">6 Teams</option></select></div><div id="team-fields" class="team-fields"></div><button class="btn" type="submit">Teams auslosen & Turnier starten</button><p class="error" id="setup-error" role="alert"></p></div></form></section>`;
}
function appHtml() {
  const done = state.matches.filter((match) => match.result).length;
  return `<section class="hero"><div><div class="eyebrow">Turnierabend / ${done} von ${state.matches.length} Vorrundenspielen</div><h1>Der nächste<br>Wurf zählt.</h1><p>Alle Partien, Zeiten und Tipps an einem Ort. Ergebnisse eintragen, Rangliste verfolgen und das Finale ausspielen.</p></div><div class="hero-note"><strong>${state.teams.length} Teams sind am Start.</strong>${state.teams.map((item) => esc(item.name)).join(' · ')}</div></section>
  <div id="notice" role="status" aria-live="polite">${noticeHtml()}</div>
  <section class="section" id="spielplan"><div class="section-head"><div><div class="eyebrow">01 / Zeitplan</div><h2>Drei Blöcke. Ein Finale.</h2></div><p>Jedes Team spielt gegen jedes andere.</p></div><div id="block-cards" class="block-grid">${blockCards()}</div>
  ${[0, 1, 2].map((block) => `<div class="round-title">Block ${block + 1} <span>${dateText(state.blockTimes[block])} Uhr</span></div><div class="match-list">${state.matches.filter((match) => match.block === block).map((match, index) => matchCard(match, index)).join('')}</div>`).join('')}
  <div class="round-title">Finale <span>${state.final ? 'Die besten zwei stehen fest' : 'Sobald alle Vorrundenergebnisse vorliegen'}</span></div>${state.final ? matchCard(state.final, 0) : '<div class="empty">Hier erscheinen die beiden besten Teams nach der Vorrunde.</div>'}</section>
  <section class="section" id="rangliste"><div class="section-head"><div><div class="eyebrow">02 / Tabelle</div><h2>Rangliste</h2></div><p>Live nach jedem Ergebnis.</p></div>${standingsHtml()}</section>
  <section class="section" id="verwaltung"><div class="section-head"><div><div class="eyebrow">03 / Organisation</div><h2>Verwaltung</h2></div></div><div class="admin-grid"><div class="panel"><h3>Blockzeiten festlegen</h3><p class="muted">Die Uhrzeiten gelten für den Beginn der drei Vorrundenblöcke.</p><form id="schedule-form"><div class="schedule-fields">${state.blockTimes.map((time, index) => `<div class="field"><label for="block-${index}">Block ${index + 1}</label><input id="block-${index}" name="block-${index}" type="datetime-local" value="${esc(time)}" required></div>`).join('')}</div><button class="btn" type="submit">Zeiten speichern</button><p class="error" id="schedule-error" role="alert"></p></form></div>
  <div class="panel alt"><h3>Hinweise</h3><p>Der nächste Block wird in der App angekündigt. Browser-Benachrichtigungen erscheinen 15 Minuten vorher und zum Start, solange diese Seite geöffnet ist.</p><button class="btn ${state.notifications ? 'secondary' : ''}" data-action="notifications">${state.notifications ? 'Benachrichtigungen ausschalten' : 'Browser-Benachrichtigungen aktivieren'}</button><p class="help">${'Notification' in window ? `Browserstatus: ${Notification.permission === 'granted' ? 'erlaubt' : Notification.permission === 'denied' ? 'blockiert' : 'noch nicht erlaubt'}` : 'Dieser Browser unterstützt keine Benachrichtigungen.'}</p></div></div>
  <div class="panel reset-area"><h3>Teams</h3>${state.teams.map((item) => `<div class="team-chip">${esc(item.name)} · ${item.players.map(esc).join(', ')}</div>`).join('')}<div class="reset-area"><button class="btn ghost danger" data-action="reset">Neues Turnier anlegen</button></div></div></section>
  <div id="match-detail"></div>`;
}
function detailHtml(match) {
  const locked = match.tipsLocked || match.timer.started || !!match.result;
  const options = state.teams.map((item) => `<optgroup label="${esc(item.name)}"><option value="t:${esc(item.id)}">${esc(item.name)} als Team</option>${item.players.map((name, index) => `<option value="p:${esc(item.id)}:${index}">${esc(name)} (${esc(item.name)})</option>`).join('')}</optgroup>`).join('');
  const tipRows = match.tips.map((tip) => {
    const actual = match.result ? (tip.targetId === match.a ? match.result.a : match.result.b) : null;
    const bonus = actual === null ? '' : `+${Math.abs(tip.cups - actual) === 0 ? 2 : Math.abs(tip.cups - actual) === 1 ? 1 : 0}`;
    return `<li><span><strong>${esc(tip.label)}</strong>: ${tip.cups} Becher für ${esc(team(tip.targetId)?.name)}</span><strong>${bonus}</strong></li>`;
  }).join('');
  return `<section class="section detail-section" id="partie"><div class="section-head"><div><div class="eyebrow">Partie / ${match.id === 'final' ? 'Finale' : `Block ${match.block + 1}`}</div><h2>${esc(team(match.a)?.name)} gegen ${esc(team(match.b)?.name)}</h2></div><button class="btn ghost small" data-action="close">Schließen</button></div>
  <div class="detail-layout"><div class="panel alt"><h3>10-Minuten-Timer</h3><div class="timer ${timerRemaining(match) === 0 ? 'expired' : ''}" data-timer="${match.id}">${timerLabel(timerRemaining(match))}</div><p class="help">Der Timer läuft auch nach Neuladen weiter. Beim Start schließen die Tipps.</p><div class="detail-actions">${match.timer.endAt ? `<button class="btn" data-action="pause" data-id="${match.id}">Pause</button>` : `<button class="btn" data-action="start" data-id="${match.id}" ${timerRemaining(match) === 0 ? 'disabled' : ''}>${match.timer.started ? 'Fortsetzen' : 'Timer starten'}</button>`}<button class="btn ghost" data-action="timer-reset" data-id="${match.id}">10:00 zurücksetzen</button></div></div>
  <div class="panel"><h3>Becher tippen</h3><p class="inline-note">Ein Tipp pro Team und Partie. Ein neuer Tipp desselben Teams ersetzt den alten. Tipps schließen beim Timerstart oder Ergebnis.</p>${locked ? '<p class="pill">Tipps geschlossen</p>' : `<form id="tip-form" data-id="${match.id}"><div class="form-row"><div class="field"><label for="tipper">Wer tippt?</label><select id="tipper" name="tipper">${options}</select></div><div class="field"><label for="tip-target">Für welches Team?</label><select id="tip-target" name="target"><option value="${match.a}">${esc(team(match.a)?.name)}</option><option value="${match.b}">${esc(team(match.b)?.name)}</option></select></div><div class="field" style="max-width:90px"><label for="tip-cups">Becher</label><select id="tip-cups" name="cups">${Array.from({ length: 7 }, (_, i) => `<option value="${i}">${i}</option>`).join('')}</select></div><button class="btn" type="submit">Tipp speichern</button></div></form>`}<ul class="bet-list">${tipRows || '<li class="muted">Noch keine Tipps.</li>'}</ul></div></div>
  <div class="panel detail-section"><h3>Ergebnis eintragen</h3><p class="inline-note">Getroffene Becher je Team, jeweils 0 bis 6. Ein geändertes Vorrundenergebnis aktualisiert Rangliste und Finalplätze.</p><form id="result-form" data-id="${match.id}"><div class="result-fields"><div class="field"><label for="score-a">${esc(team(match.a)?.name)}</label><input id="score-a" name="a" type="number" min="0" max="6" step="1" inputmode="numeric" value="${match.result?.a ?? ''}" required></div><span class="divider">:</span><div class="field"><label for="score-b">${esc(team(match.b)?.name)}</label><input id="score-b" name="b" type="number" min="0" max="6" step="1" inputmode="numeric" value="${match.result?.b ?? ''}" required></div><button class="btn" type="submit">Ergebnis speichern</button></div><p class="error" id="result-error" role="alert"></p></form>${match.result ? `<button class="btn ghost danger small" data-action="clear-result" data-id="${match.id}">Ergebnis entfernen</button>` : ''}</div></section>`;
}
function render() {
  $('#app').innerHTML = state ? appHtml() : setupHtml();
  if (!state) renderTeamFields();
  if (state && selectedMatch) {
    const match = matchById(selectedMatch);
    if (match) $('#match-detail').innerHTML = detailHtml(match);
    else selectedMatch = null;
  }
}
function renderTeamFields() {
  const count = Number($('#team-count')?.value || 5);
  const old = [...document.querySelectorAll('.team-name')].map((input) => input.value);
  $('#team-fields').innerHTML = Array.from({ length: count }, (_, index) => `<div class="field"><label for="team-${index}">Team ${index + 1}</label><input class="team-name" id="team-${index}" name="team-${index}" maxlength="28" value="${esc(old[index] || `Team ${index + 1}`)}" required></div>`).join('');
}
function refreshClock() {
  if (!state) return;
  document.querySelectorAll('[data-timer]').forEach((node) => {
    const match = matchById(node.dataset.timer);
    if (!match) return;
    const remaining = timerRemaining(match);
    node.textContent = timerLabel(remaining);
    node.classList.toggle('expired', remaining === 0);
    if (remaining === 0 && match.timer.endAt) { match.timer.endAt = null; match.timer.remaining = 0; save(); }
  });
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
        state.sentNotifications.push(key); save();
      }
    }
  }
}

document.addEventListener('change', (event) => { if (event.target.id === 'team-count') renderTeamFields(); });
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]'); if (!button) return;
  const action = button.dataset.action, id = button.dataset.id;
  if (action === 'open') { selectedMatch = id; render(); $('#partie')?.scrollIntoView({ behavior: 'smooth' }); return; }
  if (action === 'close') { selectedMatch = null; $('#match-detail').innerHTML = ''; return; }
  if (action === 'reset') { if (confirm('Turnier und alle gespeicherten Ergebnisse wirklich löschen?')) { localStorage.removeItem(KEY); state = null; selectedMatch = null; render(); window.scrollTo(0, 0); } return; }
  if (action === 'notifications') {
    if (state.notifications) { state.notifications = false; save(); render(); toast('Benachrichtigungen ausgeschaltet.'); return; }
    if (!('Notification' in window)) { toast('Dieser Browser unterstützt keine Benachrichtigungen.'); return; }
    const permission = await Notification.requestPermission();
    state.notifications = permission === 'granted'; save(); render();
    toast(state.notifications ? 'Benachrichtigungen aktiviert.' : 'Benachrichtigungen wurden nicht erlaubt.'); return;
  }
  const match = matchById(id); if (!match) return;
  if (action === 'start' && timerRemaining(match) > 0) { match.timer.endAt = Date.now() + match.timer.remaining; match.timer.started = true; match.tipsLocked = true; }
  if (action === 'pause' && match.timer.endAt) { match.timer.remaining = timerRemaining(match); match.timer.endAt = null; }
  if (action === 'timer-reset') { match.timer.remaining = 600000; match.timer.endAt = null; }
  if (action === 'clear-result') { match.result = null; syncFinal(); }
  save(); render();
});
document.addEventListener('submit', (event) => {
  event.preventDefault(); const form = event.target;
  if (form.id === 'setup-form') {
    const names = form.elements.namedItem('players').value.split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
    const count = Number(form.elements.namedItem('count').value);
    const teamNames = Array.from({ length: count }, (_, i) => form.elements.namedItem(`team-${i}`).value.trim());
    const error = $('#setup-error');
    if (names.length < count) { error.textContent = `Mindestens ${count} Personen eintragen.`; return; }
    if (teamNames.some((name) => !name) || new Set(teamNames.map((name) => name.toLocaleLowerCase('de'))).size !== count) { error.textContent = 'Bitte unterschiedliche Teamnamen eintragen.'; return; }
    const mixed = shuffle(names);
    const teams = teamNames.map((name, index) => ({ id: randomId(), name, players: mixed.filter((_, playerIndex) => playerIndex % count === index) }));
    const first = new Date(); first.setMinutes(first.getMinutes() + 30, 0, 0);
    state = { teams, matches: makeMatches(teams), final: null, blockTimes: [0, 120, 240].map((minutes) => localInput(new Date(first.getTime() + minutes * 60000))), notifications: false, sentNotifications: [] };
    save(); render(); window.scrollTo(0, 0); toast('Teams ausgelost. Viel Erfolg!'); return;
  }
  if (form.id === 'schedule-form') {
    const values = [0, 1, 2].map((i) => form.elements.namedItem(`block-${i}`).value);
    const dates = values.map((value) => new Date(value).getTime());
    if (dates.some((date) => !Number.isFinite(date)) || dates[0] >= dates[1] || dates[1] >= dates[2]) { $('#schedule-error').textContent = 'Bitte drei gültige, aufsteigende Startzeiten wählen.'; return; }
    state.blockTimes = values; state.sentNotifications = []; save(); render(); toast('Blockzeiten gespeichert.'); return;
  }
  const match = matchById(form.dataset.id); if (!match) return;
  if (form.id === 'tip-form') {
    if (match.tipsLocked || match.timer.started || match.result) { toast('Die Tipps für diese Partie sind geschlossen.'); return; }
    const [kind, teamId, playerIndex] = form.elements.namedItem('tipper').value.split(':');
    const tipTeam = team(teamId); if (!tipTeam) return;
    const label = kind === 'p' ? tipTeam.players[Number(playerIndex)] : tipTeam.name;
    const targetId = form.elements.namedItem('target').value, cups = Number(form.elements.namedItem('cups').value);
    if (![match.a, match.b].includes(targetId) || !Number.isInteger(cups) || cups < 0 || cups > 6) return;
    match.tips = match.tips.filter((tip) => tip.teamId !== teamId);
    match.tips.push({ teamId, label, targetId, cups });
    save(); render(); toast('Tipp gespeichert.'); return;
  }
  if (form.id === 'result-form') {
    const a = Number(form.elements.namedItem('a').value), b = Number(form.elements.namedItem('b').value);
    if (![a, b].every((value) => Number.isInteger(value) && value >= 0 && value <= 6)) { $('#result-error').textContent = 'Bitte je Team 0 bis 6 Becher eintragen.'; return; }
    if (match.id === 'final' && a === b) { $('#result-error').textContent = 'Im Finale muss ein Sieger feststehen.'; return; }
    match.timer.remaining = timerRemaining(match); match.result = { a, b }; match.timer.endAt = null; match.tipsLocked = true;
    if (match.id !== 'final') syncFinal();
    save(); render(); toast(match.id === 'final' ? `Turniersieger: ${team(a > b ? match.a : match.b).name}!` : 'Ergebnis gespeichert. Rangliste aktualisiert.');
  }
});

render();
setInterval(refreshClock, 1000);
