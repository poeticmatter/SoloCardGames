// Estimates how many ways one shuffle can play out, and what share of them win, without walking them all.
// Knuth's method (1975): follow one random path and multiply the number of choices at each step. The average
// of that product over many paths is exactly the number of paths, so weighting by it counts every path fairly.
// Usage: node estimate-paths.js [seed] [seconds]
require('../shared/random.js');
require('./engine.js');

const engine = globalThis.BeforeDawn;
const MAX_KINDLES = 2;
const BATCH_COUNT = 40;
const [seed = 1, seconds = 60] = process.argv.slice(2).map(Number);

const pickOne = (options) => options[Math.floor(Math.random() * options.length)];
const indicesOf = (embers, colour) => [...embers.keys()].filter((index) => embers[index].colour === colour);

// Embers of one colour are interchangeable, so only the number of each colour paid is a real choice.
function getPayments(game) {
  const suns = indicesOf(game.embers, 'sun');
  const moons = indicesOf(game.embers, 'moon');
  return Array.from({ length: game.debt + 1 }, (_, paidSuns) => paidSuns)
    .filter((paidSuns) => paidSuns <= suns.length && game.debt - paidSuns <= moons.length)
    .map((paidSuns) => [...suns.slice(0, paidSuns), ...moons.slice(0, game.debt - paidSuns)]);
}

// Carry is left out, and the Lantern is never fanned below 0 because 0 already beats everything.
function getMoves(game, kindles) {
  const { colour, rank } = engine.getLantern(game);
  const mostFanned = Math.min(rank, indicesOf(game.embers, colour).length);
  const strikes = [...game.city.keys()].filter((cell) => engine.canStrike(game, cell)).flatMap((cell) => {
    const fanChoices = game.city[cell].state === 'hidden' ? mostFanned + 1 : 1;
    return Array.from({ length: fanChoices }, (_, fanned) => ({ cell, fanned }));
  });
  return kindles < MAX_KINDLES ? [...strikes, { isKindle: true }] : strikes;
}

function followRandomPath(start) {
  const path = { weight: 1, turns: 0, kindles: 0, fanned: 0, failures: 0, result: null };
  let game = start;
  while (game.phase !== 'over') {
    const isPaying = game.phase === 'paying';
    const choices = isPaying ? getPayments(game) : getMoves(game, path.kindles);
    const choice = pickOne(choices);
    path.weight *= choices.length;
    if (isPaying) {
      game = engine.payDebt(game, choice);
      continue;
    }
    path.turns++;
    if (choice.isKindle) {
      game = engine.kindle(game);
      path.kindles++;
      continue;
    }
    const fuel = indicesOf(game.embers, engine.getLantern(game).colour).slice(0, choice.fanned);
    const { game: next, outcome } = engine.strike(game, choice.cell, fuel);
    game = next;
    path.fanned += choice.fanned;
    if (!outcome.isLit) path.failures++;
  }
  return { ...path, result: game.result };
}

const addTo = (totals, key, amount) => { totals[key] = (totals[key] ?? 0) + amount; };

function addPath(totals, path) {
  const ending = path.result.isWin ? 'win' : path.result.reason;
  addTo(totals, 'samples', 1);
  addTo(totals, 'all', path.weight);
  addTo(totals, `ending ${ending}`, path.weight);
  addTo(totals, `random play ${ending}`, 1);
  const groups = [`kindles ${path.kindles}`, `fanned ${Math.min(path.fanned, 6)}`, `failures ${Math.min(path.failures, 6)}`];
  groups.forEach((group) => {
    addTo(totals, `all | ${group}`, path.weight);
    if (path.result.isWin) addTo(totals, `win | ${group}`, path.weight);
    if (path.result.isWin) addTo(totals, `sampled wins | ${group}`, 1);
  });
}

/** A ratio with its standard error, from how much it moves when each batch is left out in turn. */
function estimateRatio(batches, numerator, denominator) {
  const sum = (key, skipped) => batches.reduce((total, batch, index) => total + (index === skipped ? 0 : batch[key] ?? 0), 0);
  const estimate = sum(numerator) / sum(denominator);
  const leftOut = batches.map((_, index) => sum(numerator, index) / sum(denominator, index));
  const mean = leftOut.reduce((total, value) => total + value, 0) / batches.length;
  const variance = leftOut.reduce((total, value) => total + (value - mean) ** 2, 0) * (batches.length - 1) / batches.length;
  return { estimate, error: Math.sqrt(variance) };
}

const start = engine.createGame(seed);
const batches = Array.from({ length: BATCH_COUNT }, () => ({}));
const deadline = Date.now() + seconds * 1000;
let samples = 0;
let bestScore = -1;
while (Date.now() < deadline) {
  const path = followRandomPath(start);
  addPath(batches[samples++ % BATCH_COUNT], path);
  if (path.result.isWin) bestScore = Math.max(bestScore, path.result.score);
}

const percent = ({ estimate, error }) => `${(estimate * 100).toFixed(2)}% ± ${(error * 200).toFixed(2)}`;
const total = estimateRatio(batches, 'all', 'samples');
console.log(`Deck ${seed}: ${samples} random paths. Error margins are two standard errors.`);
console.log(`Total paths: ${total.estimate.toExponential(2)} ± ${(2 * total.error).toExponential(1)}`);
['win', 'embers', 'dawn', 'stock'].forEach((ending) => {
  console.log(`${ending.padEnd(7)} share of all paths ${percent(estimateRatio(batches, `ending ${ending}`, 'all')).padEnd(18)}`
    + ` random play ${percent(estimateRatio(batches, `random play ${ending}`, 'samples'))}`);
});
console.log(`Best score seen: ${bestScore}`);
const groups = [...new Set(batches.flatMap(Object.keys))].filter((key) => key.startsWith('all | ')).map((key) => key.slice(6)).sort();
groups.forEach((group) => {
  const wins = batches.reduce((sum, batch) => sum + (batch[`sampled wins | ${group}`] ?? 0), 0);
  console.log(`${group.padEnd(12)} of all paths ${percent(estimateRatio(batches, `all | ${group}`, 'all')).padEnd(18)}`
    + ` win ${percent(estimateRatio(batches, `win | ${group}`, `all | ${group}`)).padEnd(18)} (${wins} sampled wins)`);
});
