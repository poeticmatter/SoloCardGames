// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
require('../shared/random.js');
require('./engine.js');

const engine = globalThis.Weathervane;
const card = (code) => ({
  colour: code[0] === 'o' ? 'orange' : 'blue',
  shape: code[1] === 'c' ? 'circle' : 'square',
  fill: code[2] === 's' ? 'solid' : 'outline',
});
const line = (codes, isBraced = false) => ({ cards: codes.map(card), isBraced });
const gameWith = ({ lines, next, gusts = 0 }) => ({ seed: 1, deck: [...next].reverse().map(card), lines, gusts });

test('a new game has 48 cards, six of each face, and four empty lines', () => {
  const game = engine.createGame(3);
  assert.equal(game.deck.length, 48);
  assert.ok(engine.FACES.every((face) => engine.countRemaining(game, face) === 6));
  assert.ok(game.lines.every(({ cards }) => cards.length === 0));
});

test('an empty line can only be capped', () => {
  const game = engine.createGame(3);
  assert.deepEqual(['cap', 'tuck', 'brace'].map((action) => engine.isLegal(game, { action, line: 0 })), [true, false, false]);
});

test('a line takes only one brace', () => {
  const game = gameWith({ lines: [line(['ocs'], true), line([]), line([]), line([])], next: ['bcs'] });
  assert.equal(engine.isLegal(game, { action: 'brace', line: 0 }), false);
});

test('tucking keeps the showing card and puts the new one just beneath it', () => {
  const game = gameWith({ lines: [line(['ocs', 'oss']), line([]), line([]), line([])], next: ['bco'] });
  assert.deepEqual(engine.playMove(game, { action: 'tuck', line: 0 }).lines[0], line(['ocs', 'bco', 'oss']));
});

test('capping a braced line keeps the brace on top', () => {
  const game = gameWith({ lines: [line(['ocs'], true), line([]), line([]), line([])], next: ['bco'] });
  assert.deepEqual(engine.playMove(game, { action: 'cap', line: 0 }).lines[0], line(['ocs', 'bco'], true));
});

test('four showing cards of the sought colour blow away and the wind turns to shape', () => {
  const game = gameWith({ lines: [line(['ocs']), line(['oso']), line(['bcs']), line(['oco'])], next: ['oss'] });
  const next = engine.playMove(game, { action: 'cap', line: 2 });
  assert.deepEqual(next.lines, [line([]), line([]), line(['bcs']), line([])]);
  assert.equal(engine.soughtFeature(next), 'shape');
});

test('a brace makes its line agree with anything and leaves with the gust', () => {
  const game = gameWith({ lines: [line(['ocs']), line(['oso']), line(['bcs']), line(['oco'])], next: ['bss'] });
  const next = engine.playMove(game, { action: 'brace', line: 2 });
  assert.equal(next.gusts, 1);
  assert.ok(next.lines.every(({ cards, isBraced }) => cards.length === 0 && !isBraced));
});

test('cards uncovered by a gust can set off another at once', () => {
  const lines = [line(['bcs', 'ocs']), line(['oco', 'oso']), line(['bco']), line(['ocs', 'oco'])];
  const next = engine.playMove(gameWith({ lines, next: ['oss'] }), { action: 'cap', line: 2 });
  assert.equal(next.gusts, 2);
});

test('three agreeing lines and an empty one do not gust', () => {
  const game = gameWith({ lines: [line(['ocs']), line(['oso']), line([]), line([])], next: ['oss'] });
  assert.equal(engine.playMove(game, { action: 'cap', line: 2 }).gusts, 0);
});

test('a brace lowers the best score still possible', () => {
  const game = gameWith({ lines: [line(['ocs']), line([]), line([]), line([])], next: ['bcs', 'bcs', 'bcs'] });
  assert.equal(engine.countBestPossibleGusts(game), 1);
  assert.equal(engine.countBestPossibleGusts(engine.playMove(game, { action: 'brace', line: 0 })), 0);
});
