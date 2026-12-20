const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = {
  URLSearchParams,
  document: { addEventListener() {} },
  location: { search: '' },
  window: {}
};
let encodedQr = '';
context.window.qrcodegen = {
  QrCode: {
    Ecc: { MEDIUM: {} },
    encodeText(text) {
      encodedQr = text;
      return { size: 1, getModule: () => true };
    }
  }
};
vm.runInNewContext(fs.readFileSync('app.js', 'utf8'), context);

const { countryForTeam, parseScoreboard, readTicketCode, ticketSheetLayout, ticketGridPosition, ticketHtml } = context.window.TB;
assert.equal(countryForTeam('Team senza dati', null), '');
assert.equal(countryForTeam('Team senza dati', null, 'IT'), 'IT');
assert.equal(countryForTeam('FC Andorra', 'esp.2'), 'AD');

const events = parseScoreboard({
  events: [{
    id: 'test',
    competitions: [{
      competitors: [
        { homeAway: 'home', team: { displayName: 'Swansea City' } },
        { homeAway: 'away', team: { displayName: 'Arsenal' } }
      ]
    }]
  }]
}, 'eng.2');

assert.equal(events[0].homeCountry, 'WAL');
assert.equal(events[0].awayCountry, 'ENG');

const oldCode = readTicketCode('TOTOBAR|2026-12-20|08|4');
assert.equal(oldCode.perPage, 4);
assert.equal(oldCode.orientation, null);
const portraitCode = readTicketCode('TOTOBAR|2026-12-20|08|4|P');
assert.equal(portraitCode.orientation, 'portrait');
const landscapeCode = readTicketCode('TOTOBAR|2026-12-20|08|4|L');
assert.equal(landscapeCode.orientation, 'landscape');

for (const orientation of ['portrait', 'landscape']) {
  for (const perPage of [1, 2, 4, 8]) {
    const layout = ticketSheetLayout(perPage, orientation);
    const usedWidth = layout.columns * layout.cardWidth + (layout.columns - 1) * layout.gap;
    const usedHeight = layout.rows * layout.cardHeight + (layout.rows - 1) * layout.gap;
    const maximumScale = Math.max(...Array.from({ length: perPage }, (_, i) => {
      const columns = i + 1, rows = Math.ceil(perPage / columns);
      return Math.floor(Math.min(
        (layout.pageWidth - 2 * layout.margin - layout.gap * (columns - 1)) / (95 * columns),
        (layout.pageHeight - 2 * layout.margin - layout.gap * (rows - 1)) / (68 * rows)
      ) * 10000) / 10000;
    }));
    assert.ok(usedWidth <= layout.pageWidth - 2 * layout.margin + 0.001);
    assert.ok(usedHeight <= layout.pageHeight - 2 * layout.margin + 0.001);
    assert.equal(layout.scale, maximumScale);
    assert.ok(Math.abs(layout.cardWidth / layout.cardHeight - 95 / 68) < 0.000001);
    const positions = Array.from({ length: perPage }, (_, i) => ticketGridPosition(layout, i, perPage));
    assert.equal(new Set(positions.map(p => `${p.column}|${p.row}`)).size, perPage);
  }
}
const landscapeEight = ticketSheetLayout(8, 'landscape');
assert.equal(ticketGridPosition(landscapeEight, 6, 8).column, 1);
assert.equal(ticketGridPosition(landscapeEight, 7, 8).column, 3);
assert.equal(ticketGridPosition(landscapeEight, 0, 1).column, 2);

const landscapeHtml = ticketHtml({
  id: '2026-12-20', number: 1, date: '2026-12-20',
  fixtures: [{ home: 'Roma', away: 'Milan', leagueCode: 'ita.1' }]
}, 8, 4, 'landscape');
assert.match(landscapeHtml, /transform:scale\(/);
assert.equal(encodedQr, 'TOTOBAR|2026-12-20|008|4|L');
console.log('Prove bandiere e layout di stampa superate');
