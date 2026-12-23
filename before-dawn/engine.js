globalThis.BeforeDawn = (() => {
  const COLOURS = ['sun', 'moon'];
  const RANKS = [1, 2, 3, 4];
  const COPIES_PER_FACE = 4;
  const GRID_SIZE = 4;
  const CITY_SIZE = GRID_SIZE ** 2;
  const STARTING_EMBERS = 2;
  const COST_PER_UNHELD_SHADOW = 3;

  const beats = (attacker, defender) =>
    attacker.rank < defender.rank || (attacker.rank === defender.rank && attacker.colour === defender.colour);

  /*
   * A game is { seed, city, embers, usedEmbers, stock, unseenStock, phase, debt, result }.
   * city: 16 of { card, state: 'hidden' | 'revealed' | 'light' }
   * usedEmbers: spent Embers, turned face down in the Embers row for the rest of the game
   * stock: the last card is the top, which is the current Lantern
   * unseenStock: how many cards at the top of the stock have never been face up (Lantern included)
   * phase: 'turn' | 'paying' | 'over'
   * debt: the worth of Embers owed while paying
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

  const canHold = (light, shadow) => light.colour !== shadow.colour && light.rank >= shadow.rank;

  /** Every group of these shadow cells whose ranks add up to no more than `capacity`. */
  function getHoldableGroups(city, cells, capacity) {
    return cells.reduce((groups, cell) => {
      const withCell = groups
        .filter(({ load }) => load + city[cell].card.rank <= capacity)
        .map((group) => ({ cells: [...group.cells, cell], load: group.load + city[cell].card.rank }));
      return [...groups, ...withCell];
    }, [{ cells: [], load: 0 }]);
  }

  /**
   * Holds as many revealed shadows as possible. A Light holds adjacent shadows of the opposite colour
   * whose ranks add up to its own rank or less.
   * Returns a Map from each held shadow's cell to the cell of the Light holding it.
   */
  function assignHolders(city) {
    const lights = [...city.keys()].filter((cell) => city[cell].state === 'light').map((cell) => ({
      cell,
      candidates: getNeighbours(cell).filter((other) =>
        city[other].state === 'revealed' && canHold(city[cell].card, city[other].card)),
    })).filter(({ candidates }) => candidates.length > 0);
    const solved = new Map();

    // Tries every group for each Light in turn. Only shadows that later Lights could also hold affect the rest.
    function holdMost(index, taken) {
      if (index === lights.length) return [];
      const contested = taken.filter((shadow) => lights.slice(index).some(({ candidates }) => candidates.includes(shadow)));
      const key = `${index}:${contested.toSorted((a, b) => a - b)}`;
      if (!solved.has(key)) {
        const { cell, candidates } = lights[index];
        const free = candidates.filter((shadow) => !contested.includes(shadow));
        const plans = getHoldableGroups(city, free, city[cell].card.rank).map((group) => [
          ...group.cells.map((shadow) => [shadow, cell]),
          ...holdMost(index + 1, [...contested, ...group.cells]),
        ]);
        solved.set(key, plans.reduce((best, plan) => (plan.length > best.length ? plan : best)));
      }
      return solved.get(key);
    }

    return new Map(holdMost(0, []));
  }

  const countUnheld = (game) =>
    game.city.filter(({ state }) => state === 'revealed').length - assignHolders(game.city).size;

  const getUnheldCost = (game) => countUnheld(game) * COST_PER_UNHELD_SHADOW;

  /** An Ember is worth its rank when paying. */
  const getWorth = (cards) => cards.reduce((total, { rank }) => total + rank, 0);

  /** Strikes spread from the Lights: only streets beside one are in reach, or any street before the first. */
  function isInReach(game, cell) {
    const isLight = (other) => game.city[other].state === 'light';
    return getNeighbours(cell).some(isLight) || ![...game.city.keys()].some(isLight);
  }

  function canStrike(game, cell) {
    const { card, state } = game.city[cell];
    if (game.phase !== 'turn' || !isInReach(game, cell)) return false;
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
    const score = getWorth(game.embers) - cost;
    return endGame(revealed, { isWin: score >= 0, reason: 'dawn', cost, score });
  }

  function finishTurn(game) {
    return game.stock.length === 0 ? breakDawn(game) : { ...game, phase: 'turn', debt: 0 };
  }

  function demandEmbers(game, debt) {
    const worth = getWorth(game.embers);
    if (debt > worth) return endGame(game, { isWin: false, reason: 'embers', cost: debt, score: worth - debt });
    if (debt === worth) return finishTurn(spendEmbers(game, [...game.embers.keys()]));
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

  /** Whether these Embers settle the debt. Paying too much is allowed; the excess is lost. */
  const canPay = (game, emberIndices) =>
    game.phase === 'paying' && getWorth(emberIndices.map((index) => game.embers[index])) >= game.debt;

  /** The Embers that settle the debt with the least excess, using as few cards as possible. */
  function suggestPayment(game) {
    const fewestByWorth = new Map([[0, []]]);
    game.embers.forEach(({ rank }, index) => {
      [...fewestByWorth].forEach(([worth, indices]) => {
        const known = fewestByWorth.get(worth + rank);
        if (!known || known.length > indices.length + 1) fewestByWorth.set(worth + rank, [...indices, index]);
      });
    });
    const closestWorth = Math.min(...[...fewestByWorth.keys()].filter((worth) => worth >= game.debt));
    return fewestByWorth.get(closestWorth);
  }

  function payDebt(game, emberIndices) {
    if (!canPay(game, emberIndices)) throw new Error('These Embers do not cover the debt');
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
    COLOURS, RANKS, COST_PER_UNHELD_SHADOW,
    beats, createGame, getLantern, countHidden, countUnheld, getUnheldCost, getWorth, assignHolders, getNeighbours, isInReach, canStrike, canCarry,
    strike, canPay, suggestPayment, payDebt, kindle, carry, getUnseenCards, forecastStrike,
  };
})();
