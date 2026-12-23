globalThis.BeforeDawn = (() => {
  const COLOURS = ['sun', 'moon'];
  const RANKS = [1, 2, 3, 4];
  const COPIES_PER_FACE = 4;
  const GRID_SIZE = 4;
  const CITY_SIZE = GRID_SIZE ** 2;
  const STARTING_EMBERS = 2;
  const HIDDEN_AT_DAWN = 4;
  const EMBERS_PER_UNHELD_SHADOW = 3;

  const beats = (attacker, defender) =>
    attacker.rank < defender.rank || (attacker.rank === defender.rank && attacker.colour === defender.colour);

  /*
   * A game is { seed, city, embers, usedEmbers, stock, unseenStock, phase, debt, result }.
   * city: 16 of { card, state: 'hidden' | 'revealed' | 'light' }
   * usedEmbers: spent Embers, turned face down in the Embers row for the rest of the game
   * stock: the last card is the top, which is the current Lantern
   * unseenStock: how many cards at the top of the stock have never been face up (Lantern included)
   * phase: 'turn' | 'paying' | 'over'
   */
  function createGame(seed) {
    const faces = COLOURS.flatMap((colour) => RANKS.map((rank) => ({ colour, rank })));
    const cards = globalThis.SoloRandom.shuffle(faces.flatMap((face) => Array(COPIES_PER_FACE).fill(face)), seed);
    const stock = cards.slice(CITY_SIZE + STARTING_EMBERS);
    return {
      seed,
      city: cards.slice(0, CITY_SIZE).map((card) => ({ card, state: 'hidden' })),
      embers: cards.slice(CITY_SIZE, CITY_SIZE + STARTING_EMBERS),
      usedEmbers: [],
      stock,
      unseenStock: stock.length,
      phase: 'turn',
      debt: 0,
      result: null,
    };
  }

  const getLantern = (game) => game.stock.at(-1);
  const countHidden = (game) => game.city.filter(({ state }) => state === 'hidden').length;

  function getNeighbours(cell) {
    const row = Math.floor(cell / GRID_SIZE);
    const column = cell % GRID_SIZE;
    return [
      row > 0 && cell - GRID_SIZE,
      row < GRID_SIZE - 1 && cell + GRID_SIZE,
      column > 0 && cell - 1,
      column < GRID_SIZE - 1 && cell + 1,
    ].filter((neighbour) => neighbour !== false);
  }

  /**
   * Holds as many revealed shadows as possible. Each Light holds up to its rank in adjacent
   * shadows of the opposite colour.
   * Returns a Map from each held shadow's cell to the cell of the Light holding it.
   */
  function assignHolders(city) {
    const holders = new Map();
    const getHeldBy = (light) => [...holders.keys()].filter((shadow) => holders.get(shadow) === light);

    // A full Light can still take a shadow if one it already holds can move to another Light.
    function tryToHold(shadow, triedLights) {
      return getNeighbours(shadow).some((light) => {
        const canHold = city[light].state === 'light' && city[light].card.colour !== city[shadow].card.colour;
        if (!canHold || triedLights.has(light)) return false;
        triedLights.add(light);
        const held = getHeldBy(light);
        const hasRoom = held.length < city[light].card.rank || held.some((other) => tryToHold(other, triedLights));
        if (hasRoom) holders.set(shadow, light);
        return hasRoom;
      });
    }

    city.forEach(({ state }, cell) => {
      if (state === 'revealed') tryToHold(cell, new Set());
    });
    return holders;
  }

  const countUnheld = (game) =>
    game.city.filter(({ state }) => state === 'revealed').length - assignHolders(game.city).size;

  const getUnheldCost = (game) => countUnheld(game) * EMBERS_PER_UNHELD_SHADOW;

  function canStrike(game, cell) {
    const { card, state } = game.city[cell];
    if (game.phase !== 'turn') return false;
    return state === 'hidden' || (state === 'revealed' && beats(getLantern(game), card));
  }

  const canCarry = (game, light, target) =>
    game.phase === 'turn' && game.embers.length > 0
    && game.city[light].state === 'light' && getNeighbours(light).includes(target);

  function takeLantern(game) {
    return { ...game, stock: game.stock.slice(0, -1), unseenStock: Math.max(0, game.unseenStock - 1) };
  }

  const returnToStock = (game, card) => ({ ...game, stock: [card, ...game.stock] });

  function spendEmbers(game, indices) {
    const spent = indices.map((index) => game.embers[index]);
    return {
      ...game,
      embers: game.embers.filter((_, index) => !indices.includes(index)),
      usedEmbers: [...game.usedEmbers, ...spent],
    };
  }

  const setCell = (game, cell, contents) => ({ ...game, city: game.city.with(cell, contents) });

  const endGame = (game, result) => ({ ...game, phase: 'over', debt: 0, result });

  function breakDawn(game) {
    const revealed = {
      ...game,
      city: game.city.map((spot) => (spot.state === 'hidden' ? { ...spot, state: 'revealed' } : spot)),
    };
    const cost = getUnheldCost(revealed);
    const score = game.embers.length - cost;
    return endGame(revealed, { isWin: score >= 0, reason: 'dawn', cost, score: Math.max(0, score) });
  }

  function finishTurn(game) {
    if (countHidden(game) === HIDDEN_AT_DAWN) return breakDawn(game);
    if (game.stock.length === 0) return endGame(game, { isWin: false, reason: 'stock', cost: 0, score: 0 });
    return { ...game, phase: 'turn', debt: 0 };
  }

  function demandEmbers(game, debt) {
    if (debt > game.embers.length) return endGame(game, { isWin: false, reason: 'embers', cost: debt, score: 0 });
    if (debt === game.embers.length) return finishTurn(spendEmbers(game, [...game.embers.keys()]));
    return debt === 0 ? finishTurn(game) : { ...game, phase: 'paying', debt };
  }

  /** `fanned` lists the Ember indices burned, each lowering the Lantern's rank by 1; it is only allowed on a hidden shadow. */
  function strike(game, cell, fanned = []) {
    const lantern = getLantern(game);
    const { card: shadow, state } = game.city[cell];
    const isFanLegal = fanned.length === 0
      || (state === 'hidden' && fanned.every((index) => game.embers[index].colour === lantern.colour));
    if (!canStrike(game, cell) || !isFanLegal) throw new Error(`Illegal strike on street ${cell}`);

    const fuelled = spendEmbers(takeLantern(game), fanned);
    const isLit = beats({ ...lantern, rank: lantern.rank - fanned.length }, shadow);
    if (isLit) {
      const lit = setCell(fuelled, cell, { card: lantern, state: 'light' });
      return { game: finishTurn({ ...lit, embers: [...lit.embers, shadow] }), outcome: { isLit, shadow, debt: 0 } };
    }
    const failed = returnToStock(setCell(fuelled, cell, { card: shadow, state: 'revealed' }), lantern);
    const debt = getUnheldCost(failed);
    return { game: demandEmbers(failed, debt), outcome: { isLit, shadow, debt } };
  }

  function payDebt(game, emberIndices) {
    if (game.phase !== 'paying' || emberIndices.length !== game.debt) throw new Error('Wrong number of Embers paid');
    return finishTurn(spendEmbers(game, emberIndices));
  }

  function kindle(game) {
    if (game.phase !== 'turn') throw new Error('Cannot kindle now');
    return finishTurn({ ...takeLantern(game), embers: [...game.embers, getLantern(game)] });
  }

  function carry(game, { light, target, ember }) {
    if (!canCarry(game, light, target)) throw new Error(`Cannot carry from ${light} to ${target}`);
    const paid = spendEmbers(returnToStock(takeLantern(game), getLantern(game)), [ember]);
    return finishTurn({ ...paid, city: paid.city.with(light, game.city[target]).with(target, game.city[light]) });
  }

  /** Cards the player has never seen: the hidden shadows and the untouched part of the stock. */
  function getUnseenCards(game) {
    const hidden = game.city.filter(({ state }) => state === 'hidden').map(({ card }) => card);
    const untouched = game.unseenStock === 0 ? [] : game.stock.slice(-game.unseenStock, -1);
    return [...hidden, ...untouched];
  }

  /** What the player can work out about striking a hidden shadow at `cell`, without knowing its card. */
  function forecastStrike(game, cell, fannedCount) {
    const lantern = getLantern(game);
    const power = { ...lantern, rank: lantern.rank - fannedCount };
    const unseen = getUnseenCards(game);
    const failures = unseen.filter((shadow) => !beats(power, shadow));
    const costs = failures.map((card) => getUnheldCost(setCell(game, cell, { card, state: 'revealed' })));
    const leastCost = Math.min(...costs);
    return {
      success: (unseen.length - failures.length) / unseen.length,
      leastCost,
      greatestCost: Math.max(...costs),
      leastCostChance: costs.filter((cost) => cost === leastCost).length / costs.length,
    };
  }

  return {
    COLOURS, RANKS, HIDDEN_AT_DAWN, EMBERS_PER_UNHELD_SHADOW,
    beats, createGame, getLantern, countHidden, countUnheld, getUnheldCost, assignHolders, getNeighbours, canStrike, canCarry,
    strike, payDebt, kindle, carry, getUnseenCards, forecastStrike,
  };
})();
