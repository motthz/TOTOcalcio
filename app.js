/* Toto Bar - funzioni comuni a tutte le pagine */
(function () {
  'use strict';

  const LEAGUES = [
    { code: 'ita.1', name: 'Serie A', italian: true, weight: 1.3 },
    { code: 'ita.2', name: 'Serie B', italian: true, weight: 1 },
    { code: 'eng.1', name: 'Premier League', weight: 1.25, core: true },
    { code: 'esp.1', name: 'La Liga', weight: 1.2, core: true },
    { code: 'ger.1', name: 'Bundesliga', weight: 1.05 },
    { code: 'fra.1', name: 'Ligue 1', weight: 1 },
    { code: 'por.1', name: 'Primeira Liga', weight: .95, niche: true },
    { code: 'ned.1', name: 'Eredivisie', weight: .95, niche: true },
    { code: 'tur.1', name: 'Süper Lig', weight: .8, niche: true },
    { code: 'eng.2', name: 'Championship', weight: .85, niche: true },
    { code: 'esp.2', name: 'Segunda División', weight: .75, niche: true },
    { code: 'ger.2', name: '2. Bundesliga', weight: .75, niche: true }
  ];
  const LEAGUE_BY_CODE = Object.fromEntries(LEAGUES.map(l => [l.code, l]));

  const COUNTRIES = [
    { code: 'IT', name: 'Italia', svg: '<rect width="8" height="16" fill="#009246"/><rect x="8" width="8" height="16" fill="#fff"/><rect x="16" width="8" height="16" fill="#ce2b37"/>' },
    { code: 'ENG', name: 'Inghilterra', svg: '<rect width="24" height="16" fill="#fff"/><path d="M12 0v16M0 8h24" stroke="#c8102e" stroke-width="4"/>' },
    { code: 'WAL', name: 'Galles', svg: '<rect width="24" height="8" fill="#fff"/><rect y="8" width="24" height="8" fill="#00ab39"/><path d="m8 14 1-3-2-2 3 1 1-4 2 3 3-2-1 3 4 1-3 2 2 3-4-1-2 2-1-3-3 1z" fill="#d30731"/>' },
    { code: 'ES', name: 'Spagna', svg: '<rect width="24" height="4" fill="#aa151b"/><rect y="4" width="24" height="8" fill="#f1bf00"/><rect y="12" width="24" height="4" fill="#aa151b"/>' },
    { code: 'AD', name: 'Andorra', svg: '<rect width="8" height="16" fill="#10069f"/><rect x="8" width="8" height="16" fill="#fedd00"/><rect x="16" width="8" height="16" fill="#d0103a"/>' },
    { code: 'DE', name: 'Germania', svg: '<rect width="24" height="5.34" fill="#000"/><rect y="5.33" width="24" height="5.34" fill="#dd0000"/><rect y="10.66" width="24" height="5.34" fill="#ffce00"/>' },
    { code: 'FR', name: 'Francia', svg: '<rect width="8" height="16" fill="#002395"/><rect x="8" width="8" height="16" fill="#fff"/><rect x="16" width="8" height="16" fill="#ed2939"/>' },
    { code: 'PT', name: 'Portogallo', svg: '<rect width="10" height="16" fill="#006600"/><rect x="10" width="14" height="16" fill="#ff0000"/>' },
    { code: 'NL', name: 'Paesi Bassi', svg: '<rect width="24" height="5.34" fill="#ae1c28"/><rect y="5.33" width="24" height="5.34" fill="#fff"/><rect y="10.66" width="24" height="5.34" fill="#21468b"/>' },
    { code: 'TR', name: 'Turchia', svg: '<rect width="24" height="16" fill="#e30a17"/><circle cx="9" cy="8" r="5" fill="#fff"/><circle cx="11" cy="8" r="4" fill="#e30a17"/><path d="m16 5 .8 2.2 2.3.1-1.8 1.4.7 2.2-2-1.3-1.9 1.3.7-2.2-1.8-1.4 2.3-.1z" fill="#fff"/>' }
  ];
  const COUNTRY_BY_CODE = Object.fromEntries(COUNTRIES.map(country => [country.code, country]));
  const LEAGUE_COUNTRY = {
    'ita.1': 'IT', 'ita.2': 'IT', 'eng.1': 'ENG', 'eng.2': 'ENG',
    'esp.1': 'ES', 'esp.2': 'ES', 'ger.1': 'DE', 'ger.2': 'DE',
    'fra.1': 'FR', 'por.1': 'PT', 'ned.1': 'NL', 'tur.1': 'TR'
  };
  const CLUB_COUNTRY = {
    'cardiff city': 'WAL', 'swansea city': 'WAL', 'wrexham': 'WAL',
    'newport county': 'WAL', 'merthyr town': 'WAL', 'fc andorra': 'AD'
  };

  function countryForTeam(team, leagueCode, selectedCountry) {
    const selected = COUNTRY_BY_CODE[String(selectedCountry || '').toUpperCase()];
    if (selected) return selected.code;
    const name = (typeof team === 'string' ? team : teamName(team)).trim().toLocaleLowerCase('it');
    return (leagueCode && CLUB_COUNTRY[name]) || LEAGUE_COUNTRY[leagueCode] || '';
  }

  function countryFlag(countryCode) {
    const country = COUNTRY_BY_CODE[countryCode];
    return country ? `<svg class="t-flag" viewBox="0 0 24 16" role="img" aria-label="${esc(country.name)}" title="${esc(country.name)}">${country.svg}</svg>` : '';
  }

  // Nomi come li conosce un cliente italiano.
  const TEAM_ALIASES = {
    'Internazionale': 'Inter', 'Inter Milan': 'Inter', 'AC Milan': 'Milan', 'AS Roma': 'Roma', 'SS Lazio': 'Lazio',
    'Hellas Verona': 'Verona', 'SSC Napoli': 'Napoli', 'Juventus FC': 'Juventus', 'ACF Fiorentina': 'Fiorentina',
    'Bayern Munich': 'Bayern Monaco', 'Bayern München': 'Bayern Monaco', 'Borussia Dortmund': 'Borussia Dortmund',
    'Paris Saint-Germain': 'PSG', 'Paris Saint Germain': 'PSG', 'Olympique de Marseille': 'Marsiglia', 'Marseille': 'Marsiglia',
    'Lyon': 'Lione', 'Olympique Lyonnais': 'Lione', 'Sporting CP': 'Sporting Lisbona', 'Sporting': 'Sporting Lisbona',
    'Tottenham Hotspur': 'Tottenham', 'Wolverhampton Wanderers': 'Wolverhampton', 'Brighton & Hove Albion': 'Brighton',
    'Atletico Madrid': 'Atlético Madrid', 'Atlético de Madrid': 'Atlético Madrid', 'Sevilla': 'Siviglia', 'Sevilla FC': 'Siviglia',
    'Real Betis': 'Betis', 'Bayer Leverkusen': 'Leverkusen', 'Bayer 04 Leverkusen': 'Leverkusen'
  };

  // Squadre piu' seguite: hanno piu' probabilita' di finire in schedina.
  const TEAM_WEIGHT = {
    'Inter': 12, 'Milan': 12, 'Juventus': 12, 'Napoli': 11, 'Roma': 10, 'Lazio': 9, 'Atalanta': 9, 'Fiorentina': 8, 'Bologna': 7, 'Torino': 6,
    'Genoa': 5, 'Udinese': 5, 'Cagliari': 5, 'Sassuolo': 5, 'Parma': 5, 'Como': 5, 'Verona': 4, 'Lecce': 4, 'Cremonese': 4, 'Pisa': 4,
    'Palermo': 7, 'Sampdoria': 7, 'Bari': 6, 'Venezia': 5, 'Monza': 5, 'Empoli': 5, 'Spezia': 5, 'Modena': 4,
    'Real Madrid': 12, 'Barcelona': 12, 'Atlético Madrid': 10, 'Manchester City': 12, 'Manchester United': 11, 'Liverpool': 12, 'Arsenal': 11,
    'Chelsea': 11, 'Tottenham': 9, 'Newcastle United': 8, 'Aston Villa': 7, 'Bayern Monaco': 12, 'Borussia Dortmund': 10, 'Leverkusen': 8,
    'PSG': 11, 'Marsiglia': 7, 'Benfica': 9, 'Porto': 9, 'Sporting Lisbona': 9, 'Ajax': 9, 'PSV Eindhoven': 8, 'Feyenoord': 8,
    'Galatasaray': 8, 'Fenerbahce': 8, 'Fenerbahçe': 8, 'Besiktas': 7, 'Beşiktaş': 7
  };

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const pad = (n, size = 3) => String(n).padStart(size, '0');
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  /* ---------- Date ---------- */
  const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
  const parseIso = iso => { const [y, m, d] = String(iso).split('-').map(Number); return new Date(y, m - 1, d); };
  function nextSunday(from = new Date()) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
    return isoDate(d);
  }
  const addDays = (iso, days) => { const d = parseIso(iso); d.setDate(d.getDate() + days); return isoDate(d); };
  const compact = iso => String(iso).replace(/-/g, '');
  const longDate = iso => parseIso(iso).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const shortDate = iso => parseIso(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
  const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
  function kickoffLabel(fixture, roundDate) {
    if (!fixture.kickoff) return fixture.time || '--:--';
    const d = new Date(fixture.kickoff);
    const time = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    if (roundDate && isoDate(d) !== roundDate) return d.toLocaleDateString('it-IT', { weekday: 'short' }).replace('.', '') + ' ' + time;
    return time;
  }

  /* ---------- Sessione e salvataggio ---------- */
  const params = new URLSearchParams(location.search);
  const phoneCode = params.get('t') || '';
  let session = null;
  let version = 0;

  async function request(path, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (phoneCode) headers['X-TotoBar-Codice'] = phoneCode;
    const response = await fetch(path, Object.assign({ cache: 'no-store' }, options, { headers }));
    return response;
  }

  async function loadSession() {
    const response = await request('/api/session');
    if (!response.ok) throw new Error(response.status === 403 ? 'Accesso non autorizzato: riapri il QR dal PC del bar.' : 'Toto Bar non risponde.');
    session = await response.json();
    return session;
  }

  const firstRoundNumber = state => Number.isInteger(state && state.firstRound) && state.firstRound >= 1 && state.firstRound <= 999 ? state.firstRound : 1;

  function emptyState() {
    return { schema: 2, participants: [], rounds: [], currentRoundId: null, createdAt: new Date().toISOString() };
  }

  function normalizeState(raw) {
    const state = raw && typeof raw === 'object' && raw.schema === 2 ? raw : emptyState();
    state.participants = Array.isArray(state.participants) ? state.participants.filter(p => p && Number.isInteger(p.id)) : [];
    state.rounds = Array.isArray(state.rounds) ? state.rounds.filter(r => r && r.id) : [];
    state.rounds.forEach(r => {
      r.fixtures = Array.isArray(r.fixtures) ? r.fixtures : [];
      r.tickets = r.tickets && typeof r.tickets === 'object' ? r.tickets : {};
      r.status = r.status === 'closed' ? 'closed' : 'open';
    });
    state.rounds.sort((a, b) => a.date.localeCompare(b.date));
    // Numero della prima giornata: si cambia da Impostazioni (per totocalci gia' iniziati).
    const first = firstRoundNumber(state);
    state.rounds.forEach((r, i) => { r.number = first + i; });
    return state;
  }

  async function loadState() {
    const response = await request('/api/state');
    if (!response.ok) throw new Error('Impossibile leggere i dati di Toto Bar.');
    version = Number(response.headers.get('X-Versione') || 0);
    return normalizeState(await response.json());
  }

  class ConflictError extends Error {}

  async function saveState(state) {
    const body = JSON.stringify(state);
    const response = await request('/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TotoBar': '1', 'X-Versione-Base': String(version) }, body });
    if (response.status === 409) throw new ConflictError('I dati sono stati modificati da un\'altra finestra.');
    if (!response.ok) throw new Error('Salvataggio non riuscito (' + response.status + ').');
    version = Number((await response.json()).version || version + 1);
    return version;
  }

  // Salvataggio con indicatore visibile al posto dei vecchi avvisi bloccanti.
  function createSaver(getState, onConflict) {
    let timer = null, running = false, again = false, waiting = [];
    const show = (text, kind) => { const badge = $('#saveState'); if (badge) { badge.textContent = text; badge.dataset.kind = kind; } };
    async function run() {
      timer = null;
      if (running) { again = true; return; }
      running = true; show('Salvataggio…', 'busy');
      const answer = (list, ok) => list.forEach(resolve => resolve(ok));
      const included = waiting; waiting = [];
      try { await saveState(getState()); show('Salvato', 'ok'); answer(included, true); }
      catch (error) {
        if (error instanceof ConflictError) { show('Aggiornato da un\'altra finestra', 'warn'); if (onConflict) await onConflict(); answer(included.concat(waiting), false); waiting = []; }
        else { waiting = included.concat(waiting); show('Non salvato · riprovo', 'error'); setTimeout(schedule, 4000); }
      }
      finally { running = false; if (again) { again = false; schedule(); } }
    }
    function schedule() { clearTimeout(timer); show('Modifiche da salvare', 'busy'); timer = setTimeout(run, 250); }
    // Salva subito: true quando i dati sono su disco, false se un'altra finestra li ha cambiati (gia' ricaricati).
    function save() { return new Promise(resolve => { waiting.push(resolve); clearTimeout(timer); run(); }); }
    return { schedule, now: run, save, get pending() { return !!timer || running || again; } };
  }

  /* ---------- Dati partite (ESPN, gratuito) ---------- */
  function teamName(team) {
    const name = String((team && (team.displayName || team.name)) || '').trim();
    return TEAM_ALIASES[name] || name;
  }

  // Sigla di 3 lettere per la stampa (es. JUV, INT). Se manca, la ricavo dal nome.
  const PREFIXES = /^(FC|AC|AS|SS|SSC|US|ACF|AFC|CF|SC|SV|VFB|VFL|TSG|RC|RCD|CD|UD|SD|OGC|SL|SK|FK)\s+/i;
  function makeCode(name) {
    const clean = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(PREFIXES, '').replace(/[^A-Za-z0-9 ]/g, '').trim();
    const words = clean.split(/\s+/).filter(Boolean);
    const base = words.length > 1 && words[0].length <= 2 ? words[1] : (words[0] || clean);
    return (base || 'XXX').slice(0, 3).toUpperCase().padEnd(3, 'X');
  }
  const cleanCode = code => { const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3); return c.length >= 2 ? c : ''; };
  const teamCode = (fixture, side) => cleanCode(fixture[side + 'Code']) || makeCode(fixture[side]);

  function parseScoreboard(json, code) {
    const league = LEAGUE_BY_CODE[code];
    const events = Array.isArray(json && json.events) ? json.events : [];
    return events.map(event => {
      const competition = (event.competitions || [])[0] || {};
      const competitors = competition.competitors || [];
      const home = competitors.find(c => c.homeAway === 'home') || competitors[0];
      const away = competitors.find(c => c.homeAway === 'away') || competitors[1];
      if (!home || !away) return null;
      const status = (competition.status || event.status || {}).type || {};
      const name = String(status.name || '');
      const postponed = /POSTPONED|CANCELED|CANCELLED|SUSPENDED|ABANDONED|FORFEIT/.test(name);
      const final = !postponed && (status.completed === true || /FINAL|FULL_TIME|END_OF/.test(name));
      const live = !final && !postponed && status.state === 'in';
      const score = [Number.parseInt(home.score, 10), Number.parseInt(away.score, 10)];
      const hasScore = score.every(Number.isInteger);
      return {
        eventId: String(event.id),
        leagueCode: code,
        league: league ? league.name : code,
        home: teamName(home.team),
        away: teamName(away.team),
        homeCountry: countryForTeam(home.team, code),
        awayCountry: countryForTeam(away.team, code),
        homeCode: cleanCode(home.team && home.team.abbreviation) || makeCode(teamName(home.team)),
        awayCode: cleanCode(away.team && away.team.abbreviation) || makeCode(teamName(away.team)),
        kickoff: event.date || competition.date || null,
        state: postponed ? 'postponed' : final ? 'final' : live ? 'live' : 'scheduled',
        detail: status.shortDetail || status.detail || '',
        score: (final || live) && hasScore ? score : null
      };
    }).filter(Boolean);
  }

  async function fetchLeague(code, dates, fresh) {
    const response = await request(`/api/sport?league=${encodeURIComponent(code)}&dates=${encodeURIComponent(dates)}${fresh ? '&fresh=1' : ''}`);
    if (!response.ok) throw new Error(await response.text() || 'Dati non disponibili');
    const source = response.headers.get('X-Dati') || 'online';
    return { source, events: parseScoreboard(await response.json(), code) };
  }

  /* ---------- Punteggi ---------- */
  // Regole: ogni segno indovinato (1, X o 2) = 1 punto.
  // Bonus con risultato esatto = 1 punto per ogni gol segnato (lo 0-0 esatto vale 0).
  // Le partite rinviate non danno punti a nessuno.
  const outcome = score => score[0] === score[1] ? 'X' : score[0] > score[1] ? '1' : '2';
  const validScore = s => Array.isArray(s) && s.length === 2 && s.every(v => Number.isInteger(v) && v >= 0 && v <= 30);

  function ticketScore(round, ticket) {
    const result = { points: 0, hits: 0, decided: 0, bonusPoints: 0, bonusHit: false, perMatch: [] };
    if (!round || !ticket) return result;
    round.fixtures.forEach((f, i) => {
      const pick = ticket.picks && ticket.picks[i];
      let points = 0, state = 'pending';
      if (f.postponed) state = 'void';
      else if (validScore(f.result)) {
        result.decided++;
        const actual = outcome(f.result);
        if (pick === actual) { points = 1; result.hits++; state = 'hit'; } else state = 'miss';
        if (ticket.bonus === i && validScore(ticket.score) && ticket.score[0] === f.result[0] && ticket.score[1] === f.result[1]) {
          result.bonusPoints = f.result[0] + f.result[1];
          result.bonusHit = true;
        }
      }
      result.points += points;
      result.perMatch.push({ points, state });
    });
    result.points += result.bonusPoints;
    return result;
  }

  function totals(state) {
    return state.participants.map(p => {
      const rounds = state.rounds.map(r => ({ round: r, score: r.tickets[p.id] ? ticketScore(r, r.tickets[p.id]) : null }));
      const initial = Number.isInteger(p.initialPoints) && p.initialPoints > 0 ? p.initialPoints : 0;
      return { participant: p, initial, total: initial + rounds.reduce((s, x) => s + (x.score ? x.score.points : 0), 0), rounds };
    }).sort((a, b) => b.total - a.total || a.participant.id - b.participant.id);
  }

  function rankPositions(list, key) {
    let last = null, position = 0;
    return list.map((item, index) => { const value = key(item); if (value !== last) { position = index + 1; last = value; } return position; });
  }

  /* ---------- Popup: uno alla volta, chiusura con Esc o tocco fuori ---------- */
  let activeModal = null, lastFocus = null;
  function closeModal() {
    if (!activeModal) return;
    const { element, onClose } = activeModal;
    activeModal = null;
    element.remove();
    document.body.classList.remove('modal-open');
    if (onClose) onClose();
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }
  function openModal(html, options = {}) {
    closeModal();
    lastFocus = document.activeElement;
    const element = document.createElement('div');
    element.className = 'modal-backdrop';
    element.innerHTML = `<div class="modal ${options.wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modalTitle">${html}</div>`;
    element.addEventListener('mousedown', e => { if (e.target === element && options.dismissable !== false) closeModal(); });
    element.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeModal(); });
    document.body.appendChild(element);
    document.body.classList.add('modal-open');
    activeModal = { element, onClose: options.onClose };
    const focusTarget = element.querySelector('[autofocus]') || element.querySelector('button, input, select');
    if (focusTarget) setTimeout(() => focusTarget.focus(), 0);
    return element;
  }
  document.addEventListener('keydown', e => {
    if (!activeModal) return;
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
    if (e.key === 'Tab') {
      const items = $$('button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href]', activeModal.element);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  function confirmModal({ title, text, confirm = 'Conferma', cancel = 'Annulla', danger = false }) {
    return new Promise(resolve => {
      let answered = false;
      const el = openModal(`<h2 id="modalTitle">${esc(title)}</h2><p class="modal-text">${esc(text)}</p><div class="modal-actions"><button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-yes autofocus>${esc(confirm)}</button><button type="button" class="btn btn-ghost" data-close>${esc(cancel)}</button></div>`, { onClose: () => { if (!answered) resolve(false); } });
      el.querySelector('[data-yes]').addEventListener('click', () => { answered = true; resolve(true); closeModal(); });
    });
  }

  let toastTimer = null;
  function toast(text, kind = 'ok') {
    let el = $('#toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = text; el.dataset.kind = kind; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 4200);
  }

  /* ---------- Collegamento in tempo reale PC <-> telefono ---------- */
  function connectSync(onMessage, onStatus) {
    let socket = null, closed = false;
    const url = `ws://${location.host}/sync${phoneCode ? '?t=' + encodeURIComponent(phoneCode) : ''}`;
    function open() {
      if (closed) return;
      try { socket = new WebSocket(url); } catch { setTimeout(open, 3000); return; }
      socket.onopen = () => onStatus && onStatus(true);
      socket.onclose = () => { onStatus && onStatus(false); setTimeout(open, 2500); };
      socket.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m && typeof m.type === 'string') onMessage(m); };
    }
    open();
    return {
      send(message) { if (socket && socket.readyState === WebSocket.OPEN) { socket.send(JSON.stringify(message)); return true; } return false; },
      get ready() { return !!socket && socket.readyState === WebSocket.OPEN; },
      close() { closed = true; if (socket) socket.close(); }
    };
  }

  /* ---------- QR ---------- */
  function qrSvg(text, { border = 2, label = 'Codice QR' } = {}) {
    const Q = window.qrcodegen.QrCode, qr = Q.encodeText(text, Q.Ecc.MEDIUM), size = qr.size + border * 2;
    let d = '';
    for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.getModule(x, y)) d += `M${x + border} ${y + border}h1v1h-1z`;
    return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(label)}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }
  function ticketSheetLayout(perPage, orientation = 'portrait', fixedScale) {
    const count = [1, 2, 4, 8].includes(Number(perPage)) ? Number(perPage) : 1;
    const direction = orientation === 'landscape' ? 'landscape' : 'portrait';
    const pageWidth = direction === 'landscape' ? 297 : 210;
    const pageHeight = direction === 'landscape' ? 210 : 297;
    const margin = 8, gap = 3, baseWidth = 95, baseHeight = 68;
    const availableWidth = pageWidth - margin * 2, availableHeight = pageHeight - margin * 2;
    let best = null;
    for (let columns = 1; columns <= count; columns++) {
      const rows = Math.ceil(count / columns);
      const scale = Math.floor(Math.min(
        (availableWidth - gap * (columns - 1)) / (baseWidth * columns),
        (availableHeight - gap * (rows - 1)) / (baseHeight * rows)
      ) * 10000) / 10000;
      if (!best || scale > best.scale) best = { columns, rows, scale };
    }
    const scale = Number.isFinite(fixedScale) && fixedScale > 0 ? fixedScale : best.scale;
    return {
      perPage: count, orientation: direction, pageWidth, pageHeight, margin, gap,
      columns: best.columns, rows: best.rows, scale,
      cardWidth: baseWidth * scale, cardHeight: baseHeight * scale
    };
  }

  function ticketSheetStyle(layout) {
    return `width:${layout.pageWidth}mm;height:${layout.pageHeight}mm;padding:${layout.margin}mm;grid-template-columns:repeat(${layout.columns},${layout.cardWidth.toFixed(4)}mm);grid-auto-rows:${layout.cardHeight.toFixed(4)}mm;gap:${layout.gap}mm;justify-content:center;align-content:center`;
  }

  function ticketGridPosition(layout, index, count) {
    const row = Math.floor(index / layout.columns);
    const firstIndex = row * layout.columns;
    const inRow = Math.min(layout.columns, count - firstIndex);
    const isLastRow = row === Math.ceil(count / layout.columns) - 1;
    const columnIndex = index - firstIndex;
    let column = columnIndex + 1;
    if (isLastRow && inRow < layout.columns) {
      column = inRow === 1
        ? Math.floor((layout.columns - 1) / 2) + 1
        : Math.round(columnIndex * (layout.columns - 1) / (inRow - 1)) + 1;
    }
    return { column, row: row + 1 };
  }

  // Il QR comunica anche orientamento e numero di schedine per foglio al lettore OMR.
  const ticketCode = (roundId, number, perPage, orientation = 'portrait') => `TOTOBAR|${roundId}|${pad(number)}` + (perPage ? `|${perPage}|${orientation === 'landscape' ? 'L' : 'P'}` : '');
  function readTicketCode(text) {
    const m = /^TOTOBAR\|(\d{4}-\d{2}-\d{2}(?:-\d{1,3})?)\|(\d{1,4})(?:\|(1|2|4|8)(?:\|(P|L))?)?$/.exec(String(text || '').trim());
    return m ? { roundId: m[1], number: Number(m[2]), perPage: m[3] ? Number(m[3]) : null, orientation: m[4] === 'L' ? 'landscape' : m[4] === 'P' ? 'portrait' : null } : null;
  }

  /* ---------- Schedina stampata (usata dalla stampa e dal telefono per misurarla) ---------- */
  function ticketHtml(round, number, perPage, orientation = 'portrait', options = {}) {
    const layout = ticketSheetLayout(perPage, orientation, options.scale);
    const position = options.position;
    const gridPosition = position ? `grid-column:${position.column};grid-row:${position.row};` : '';
    const rows = round.fixtures.map((f, i) => {
      const homeFlag = countryFlag(countryForTeam(f.home, f.leagueCode, f.homeCountry));
      const awayFlag = countryFlag(countryForTeam(f.away, f.leagueCode, f.awayCountry));
      return `<div class="t-row"><span class="t-n">${pad(i + 1, 2)}</span><span class="t-m">${homeFlag}${esc(f.home)}<i>–</i>${awayFlag}${esc(f.away)}</span><span class="t-p"><span class="t-b">1</span><span class="t-b">X</span><span class="t-b">2</span></span><span class="t-s"><span>☆</span> __ : __</span></div>`;
    }).join('');
    return `<article class="t" style="width:95mm;height:68mm;transform:scale(${layout.scale});transform-origin:top left;justify-self:start;align-self:start;${gridPosition}"><i class="t-f t-f1"></i><i class="t-f t-f2"></i><i class="t-f t-f3"></i><i class="t-f t-f4"></i><header class="t-head"><div><div class="t-title">TOTO BAR</div><div class="t-date">Giornata ${round.number} · ${esc(parseIso(round.date).toLocaleDateString('it-IT'))}</div></div><div class="t-no">N. ${pad(number)}</div><div class="t-qr">${qrSvg(ticketCode(round.id, number, perPage, orientation), { label: 'Codice schedina ' + pad(number) })}</div></header>${rows}<footer class="t-foot">Segna 1, X o 2 · Bonus: scrivi il risultato esatto accanto alla ☆ di una sola partita</footer></article>`;
  }

  window.TB = {
    LEAGUES, LEAGUE_BY_CODE, TEAM_WEIGHT, COUNTRIES, countryForTeam, esc, pad, $, $$,
    isoDate, parseIso, nextSunday, addDays, compact, longDate, shortDate, capital, kickoffLabel,
    get session() { return session; }, get version() { return version; }, phoneCode, loadSession, loadState, saveState, createSaver, emptyState, normalizeState, firstRoundNumber, ConflictError,
    fetchLeague, parseScoreboard, makeCode, cleanCode, teamCode, outcome, validScore, ticketScore, totals, rankPositions,
    openModal, closeModal, confirmModal, toast, connectSync, qrSvg, ticketCode, readTicketCode,
    ticketSheetLayout, ticketSheetStyle, ticketGridPosition, ticketHtml
  };
})();
