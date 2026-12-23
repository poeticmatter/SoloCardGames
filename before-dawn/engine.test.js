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

test('a failed strike puts the lantern at the bottom of the stock and charges 3 per unheld shadow', () => {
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

test('a light holds shadows adding up to its rank or less', () => {
  const around = { 1: revealed(sun(1)), 4: revealed(sun(3)), 6: revealed(sun(2)) };
  const heldBy = (card) => [...engine.assignHolders(gameWith({ lantern: sun(1), spots: { ...around, 5: light(card) } }).city).keys()];
  assert.equal(heldBy(moon(4)).length, 2);
  assert.deepEqual(heldBy(moon(3)).toSorted(), [1, 6]);
  assert.deepEqual(heldBy(moon(1)), [1]);
});

test('a light cannot hold a shadow of its own colour', () => {
  const spots = { 5: light(sun(4)), 1: revealed(sun(2)), 4: revealed(moon(2)) };
  assert.deepEqual([...engine.assignHolders(gameWith({ lantern: sun(1), spots }).city)], [[4, 5]]);
});

test('lights share shadows so that as many as possible are held', () => {
  // Street 1 touches both lights, street 4 only the light on 0; each light has room for just one.
  const spots = { 0: light(sun(3)), 2: light(sun(3)), 1: revealed(moon(3)), 4: revealed(moon(3)) };
  assert.deepEqual([...engine.assignHolders(gameWith({ lantern: sun(1), spots }).city)].toSorted(), [[1, 2], [4, 0]]);
});

test('holding matches an exhaustive search on random cities', () => {
  const holdMost = (city, shadows, room) => {
    if (shadows.length === 0) return 0;
    const [shadow, ...others] = shadows;
    const { colour, rank } = city[shadow].card;
    const lights = engine.getNeighbours(shadow).filter((cell) =>
      city[cell].state === 'light' && city[cell].card.colour !== colour && room[cell] >= rank);
    return Math.max(holdMost(city, others, room),
      ...lights.map((cell) => 1 + holdMost(city, others, { ...room, [cell]: room[cell] - rank })));
  };
  for (let seed = 0; seed < 300; seed++) {
    const states = ['light', seed % 2 ? 'light' : 'hidden', 'revealed', 'revealed'];
    const city = engine.createGame(seed).city.map(({ card }, cell) => ({ card, state: states[(seed * 7 + cell * cell + card.rank) % 4] }));
    const shadows = [...city.keys()].filter((cell) => city[cell].state === 'revealed');
    const holders = engine.assignHolders(city);
    assert.equal(holders.size, holdMost(city, shadows, city.map(({ card }) => card.rank)));
    city.forEach(({ card }, cell) => {
      const load = engine.getWorth([...holders].filter(([, holder]) => holder === cell).map(([shadow]) => city[shadow].card));
      assert.ok(load <= card.rank);
    });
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

test('any street can be struck until the first light is lit', () => {
  const game = gameWith({ lantern: sun(1) });
  assert.ok([...game.city.keys()].every((cell) => engine.canStrike(game, cell)));
});

test('once there is a light, only streets beside one can be struck', () => {
  const spots = { 5: light(sun(2)), 6: revealed(moon(4)), 7: revealed(moon(4)) };
  const game = gameWith({ lantern: sun(1), spots });
  assert.deepEqual([...game.city.keys()].filter((cell) => engine.canStrike(game, cell)), [1, 4, 6, 9]);
  assert.throws(() => engine.strike(game, 15));
});

test('owing more than your embers are worth loses the game', () => {
  const { game } = engine.strike(gameWith({ lantern: moon(4) }), 0);
  assert.deepEqual([game.phase, game.result.isWin, game.result.reason], ['over', false, 'embers']);
});

test('owing exactly what your embers are worth pays them without asking', () => {
  const { game } = engine.strike(gameWith({ lantern: moon(4), embers: [sun(1), moon(2)] }), 0);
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

test('the game goes on while the stock lasts, even with every street turned over', () => {
  const start = gameWith({ lantern: sun(1), spots: { 0: hidden(moon(4)) }, filler: light(sun(4)) });
  const { game } = engine.strike(start, 0);
  assert.deepEqual([engine.countHidden(game), game.phase], [0, 'turn']);
});

test('dawn breaks when the stock runs out, turning over every hidden street', () => {
  const spots = { 0: hidden(moon(4)), 13: hidden(moon(1)), 15: hidden(moon(1)) };
  const lastCard = { stock: [sun(1)], unseenStock: 0 };
  const wellLit = { ...gameWith({ lantern: sun(1), spots, embers: [sun(1), sun(2)], filler: light(sun(4)) }), ...lastCard };
  assert.deepEqual(engine.strike(wellLit, 0).game.result, { isWin: true, reason: 'dawn', cost: 0, score: 7 });
  const oneUnheld = { ...wellLit, city: wellLit.city.with(15, hidden(sun(1))) };
  assert.deepEqual(engine.strike(oneUnheld, 0).game.result, { isWin: true, reason: 'dawn', cost: 3, score: 4 });
});

test('kindling the last stock card brings dawn', () => {
  const start = { ...gameWith({ lantern: sun(1) }), stock: [sun(1)], unseenStock: 0 };
  const { result, city } = engine.kindle(start);
  assert.deepEqual([result.reason, result.isWin, result.cost], ['dawn', false, 48]);
  assert.ok(city.every(({ state }) => state === 'revealed'));
});

test('embers that do not cover the debt are refused', () => {
  const { game } = engine.strike(gameWith({ lantern: sun(4), embers: [sun(2), moon(3)] }), 0);
  assert.throws(() => engine.payDebt(game, [0]));
});

test('the suggested payment wastes as little as possible, then uses the fewest cards', () => {
  const suggest = (ranks) => engine.suggestPayment({ embers: ranks.map(sun), debt: 3 }).toSorted();
  assert.deepEqual(suggest([4, 1, 2]), [1, 2]);
  assert.deepEqual(suggest([1, 2, 3]), [2]);
  assert.deepEqual(suggest([4, 2, 2]).length, 1);
});

test('paying a debt turns the chosen embers face down and leaves the stock alone', () => {
  const { game: owing } = engine.strike(gameWith({ lantern: sun(4), embers: [sun(2), moon(3), sun(3), moon(4)] }), 0);
  const paid = engine.payDebt(owing, [1]);
  assert.deepEqual([paid.embers, paid.usedEmbers], [[sun(2), sun(3), moon(4)], [moon(3)]]);
  assert.deepEqual(paid.stock, owing.stock);
});

test('returned cards no longer count as unseen', () => {
  const start = gameWith({ lantern: sun(4), embers: Array(4).fill(sun(2)) });
  const { game } = engine.strike(start, 0);
  assert.equal(engine.getUnseenCards(engine.payDebt(game, [0, 1])).length, 15 + 1);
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
        game = engine.payDebt(game, engine.suggestPayment(game));
      } else {
        const target = [...game.city.keys()].find((cell) => engine.canStrike(game, cell));
        game = turn % 3 === 0 || target === undefined ? engine.kindle(game) : engine.strike(game, target).game;
      }
      assert.equal(game.city.length + game.embers.length + game.usedEmbers.length + game.stock.length, 32);
    }
  }
});
