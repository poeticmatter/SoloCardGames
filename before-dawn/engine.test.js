// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
require('../shared/random.js');
require('./engine.js');

const engine = globalThis.BeforeDawn;
const sun = (rank) => ({ colour: 'sun', rank });
const moon = (rank) => ({ colour: 'moon', rank });
const light = (card) => ({ card, state: 'light' });
const revealed = (card) => ({ card, state: 'revealed' });
const hidden = (card) => ({ card, state: 'hidden' });

function gameWith({ lantern, spots = {}, embers = [], filler = hidden(sun(1)) }) {
  const stock = [sun(1), sun(1), lantern];
  return {
    seed: 1, embers, usedEmbers: [], stock, unseenStock: stock.length, phase: 'turn', debt: 0, result: null,
    city: Array.from({ length: 16 }, (_, cell) => spots[cell] ?? filler),
  };
}

test('a lower rank beats a higher one, and equal ranks beat only in the same colour', () => {
  assert.equal(engine.beats(sun(2), moon(3)), true);
  assert.equal(engine.beats(sun(3), moon(2)), false);
  assert.equal(engine.beats(sun(3), sun(3)), true);
  assert.equal(engine.beats(sun(3), moon(3)), false);
});

test('a new game deals 16 hidden streets, 2 embers and 14 stock cards', () => {
  const game = engine.createGame(5);
  assert.deepEqual([engine.countHidden(game), game.embers.length, game.stock.length], [16, 2, 14]);
});

test('streets on opposite edges are not neighbours', () => {
  assert.deepEqual(engine.getNeighbours(3).toSorted((a, b) => a - b), [2, 7]);
  assert.deepEqual(engine.getNeighbours(5).toSorted((a, b) => a - b), [1, 4, 6, 9]);
});

test('a successful strike turns the lantern into a light and the shadow into an ember', () => {
  const { game } = engine.strike(gameWith({ lantern: sun(2), spots: { 0: hidden(moon(4)) } }), 0);
  assert.deepEqual(game.city[0], light(sun(2)));
  assert.deepEqual(game.embers, [moon(4)]);
});

test('a failed strike puts the lantern at the bottom of the stock and charges 3 embers per unheld shadow', () => {
  const start = gameWith({ lantern: sun(2), spots: { 0: hidden(moon(1)), 9: revealed(moon(3)) }, embers: Array(7).fill(sun(1)) });
  const { game } = engine.strike(start, 0);
  assert.deepEqual(game.stock[0], sun(2));
  assert.deepEqual([game.phase, game.debt], ['paying', 6]);
});

test('a light holds an adjacent shadow it does not beat', () => {
  const start = gameWith({ lantern: sun(4), spots: { 0: hidden(moon(1)), 1: light(sun(4)) }, embers: [sun(1)] });
  const { game, outcome } = engine.strike(start, 0);
  assert.equal(outcome.debt, 0);
  assert.equal(game.phase, 'turn');
});

test('a light holds only as many adjacent shadows as its rank', () => {
  const around = { 1: revealed(sun(1)), 4: revealed(sun(1)), 6: revealed(sun(1)), 9: revealed(sun(1)) };
  assert.equal(engine.countUnheld(gameWith({ lantern: sun(1), spots: { ...around, 5: light(moon(3)) } })), 1);
  assert.equal(engine.countUnheld(gameWith({ lantern: sun(1), spots: { ...around, 5: light(moon(4)) } })), 0);
});

test('a light cannot hold a shadow of its own colour', () => {
  const spots = { 5: light(sun(4)), 1: revealed(sun(2)), 4: revealed(moon(2)) };
  assert.deepEqual([...engine.assignHolders(gameWith({ lantern: sun(1), spots }).city)], [[4, 5]]);
});

test('lights share shadows so that as many as possible are held', () => {
  // Street 1 touches both lights, street 4 only the light on 0; each light can hold just one.
  const spots = { 0: light(sun(1)), 2: light(sun(1)), 1: revealed(moon(4)), 4: revealed(moon(4)) };
  assert.deepEqual([...engine.assignHolders(gameWith({ lantern: sun(1), spots }).city)].toSorted(), [[1, 2], [4, 0]]);
});

test('holding matches an exhaustive search on random cities', () => {
  const holdMost = (city, shadows, room) => {
    if (shadows.length === 0) return 0;
    const [shadow, ...others] = shadows;
    const lights = engine.getNeighbours(shadow).filter((cell) =>
      city[cell].state === 'light' && city[cell].card.colour !== city[shadow].card.colour && room[cell] > 0);
    return Math.max(holdMost(city, others, room),
      ...lights.map((cell) => 1 + holdMost(city, others, { ...room, [cell]: room[cell] - 1 })));
  };
  for (let seed = 0; seed < 200; seed++) {
    const states = ['light', 'hidden', 'revealed', 'revealed'];
    const city = engine.createGame(seed).city.map(({ card }, cell) => ({ card, state: states[(seed * 7 + cell * cell + card.rank) % 4] }));
    const shadows = [...city.keys()].filter((cell) => city[cell].state === 'revealed');
    assert.equal(engine.assignHolders(city).size, holdMost(city, shadows, city.map(({ card }) => card.rank)));
  }
});

test('fanning lowers the rank by one per ember, even below 1, and turns those embers face down', () => {
  const start = gameWith({ lantern: moon(2), spots: { 0: hidden(sun(1)) }, embers: [moon(4), sun(1), moon(1)] });
  const { game, outcome } = engine.strike(start, 0, [0, 2]);
  assert.equal(outcome.isLit, true);
  assert.deepEqual(game.city[0], light(moon(2)));
  assert.deepEqual(game.embers, [sun(1), sun(1)]);
  assert.deepEqual(game.usedEmbers, [moon(4), moon(1)]);
  assert.deepEqual(game.stock, [sun(1), sun(1)]);
});

test('embers of the other colour cannot fan the lantern', () => {
  assert.throws(() => engine.strike(gameWith({ lantern: moon(2), embers: [sun(1)] }), 0, [0]));
});

test('a revealed shadow can be struck only by a lantern that beats it', () => {
  const game = gameWith({ lantern: moon(2), spots: { 0: revealed(sun(1)), 1: revealed(sun(3)) } });
  assert.deepEqual([engine.canStrike(game, 0), engine.canStrike(game, 1)], [false, true]);
});

test('owing more embers than you have loses the game', () => {
  const { game } = engine.strike(gameWith({ lantern: moon(4) }), 0);
  assert.deepEqual([game.phase, game.result.isWin, game.result.reason], ['over', false, 'embers']);
});

test('owing exactly every ember pays them without asking', () => {
  const { game } = engine.strike(gameWith({ lantern: moon(4), embers: [sun(1), sun(1), sun(1)] }), 0);
  assert.deepEqual([game.phase, game.embers.length], ['turn', 0]);
});

test('carrying swaps a light with a hidden neighbour and pays an ember', () => {
  const start = gameWith({ lantern: moon(1), spots: { 0: light(sun(4)), 1: hidden(moon(2)) }, embers: [sun(2), sun(3)] });
  const game = engine.carry(start, { light: 0, target: 1, ember: 0 });
  assert.deepEqual([game.city[0], game.city[1]], [hidden(moon(2)), light(sun(4))]);
  assert.deepEqual(game.embers, [sun(3)]);
  assert.deepEqual(game.usedEmbers, [sun(2)]);
  assert.deepEqual(game.stock, [moon(1), sun(1), sun(1)]);
});

test('dawn breaks at four hidden shadows and charges for the unheld ones', () => {
  const spots = { 0: hidden(moon(4)), 12: hidden(moon(1)), 13: hidden(moon(1)), 14: hidden(moon(1)), 15: hidden(moon(1)) };
  const embers = [sun(1), sun(1), sun(1), sun(1)];
  const wellLit = engine.strike(gameWith({ lantern: sun(1), spots, embers, filler: light(sun(4)) }), 0).game;
  assert.deepEqual(wellLit.result, { isWin: true, reason: 'dawn', cost: 0, score: 5 });
  const poorlyLit = engine.strike(gameWith({ lantern: sun(1), spots, embers: [], filler: revealed(moon(4)) }), 0).game;
  assert.equal(poorlyLit.result.isWin, false);
});

test('paying a debt turns the chosen embers face down and leaves the stock alone', () => {
  const { game: owing } = engine.strike(gameWith({ lantern: sun(4), embers: [sun(2), moon(3), sun(3), moon(4)] }), 0);
  const paid = engine.payDebt(owing, [1, 2, 3]);
  assert.deepEqual([paid.embers, paid.usedEmbers], [[sun(2)], [moon(3), sun(3), moon(4)]]);
  assert.deepEqual(paid.stock, owing.stock);
});

test('kindling the last stock card loses', () => {
  const start = { ...gameWith({ lantern: sun(1) }), stock: [sun(1)], unseenStock: 0 };
  assert.equal(engine.kindle(start).result.reason, 'stock');
});

test('returned cards no longer count as unseen', () => {
  const start = gameWith({ lantern: sun(4), embers: Array(4).fill(sun(2)) });
  const { game } = engine.strike(start, 0);
  assert.equal(engine.getUnseenCards(engine.payDebt(game, [0, 1, 2])).length, 15 + 1);
});

test('the forecast counts unseen cards and what a failure would cost at that street', () => {
  const start = gameWith({ lantern: sun(1), spots: { 1: light(sun(1)), 8: revealed(sun(2)) }, filler: hidden(moon(1)) });
  const certain = (cost) => ({ success: 2 / 16, leastCost: cost, greatestCost: cost, leastCostChance: 1 });
  assert.deepEqual(engine.forecastStrike(start, 0, 0), certain(3));
  assert.deepEqual(engine.forecastStrike(start, 15, 0), certain(6));
  assert.equal(engine.forecastStrike(start, 0, 1).success, 1);
});

test('the forecast gives a range of costs when only one colour would be held', () => {
  const spots = { 1: light(sun(2)), 2: hidden(moon(1)), 3: hidden(moon(1)), 4: hidden(moon(1)) };
  const start = gameWith({ lantern: sun(4), spots, filler: hidden(sun(1)) });
  assert.deepEqual(engine.forecastStrike(start, 0, 0),
    { success: 0, leastCost: 0, greatestCost: 3, leastCostChance: 3 / 17 });
});

test('no card is lost or duplicated in full games', () => {
  for (let seed = 0; seed < 300; seed++) {
    let game = engine.createGame(seed);
    for (let turn = 0; game.phase !== 'over'; turn++) {
      if (game.phase === 'paying') {
        game = engine.payDebt(game, Array.from({ length: game.debt }, (_, index) => index));
      } else if (turn % 3 === 0) {
        game = engine.kindle(game);
      } else {
        game = engine.strike(game, game.city.findIndex(({ state }) => state === 'hidden')).game;
      }
      assert.equal(game.city.length + game.embers.length + game.usedEmbers.length + game.stock.length, 32);
    }
  }
});
