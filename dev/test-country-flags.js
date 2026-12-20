const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = {
  URLSearchParams,
  document: { addEventListener() {} },
  location: { search: '' },
  window: {}
};
vm.runInNewContext(fs.readFileSync('app.js', 'utf8'), context);

const { countryForTeam, parseScoreboard } = context.window.TB;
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
console.log('Prove bandiere superate');
