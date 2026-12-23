globalThis.Weathervane = (() => {
  const FEATURES = ['colour', 'shape', 'fill']; // also the order the wind asks for them
  const VALUES = { colour: ['orange', 'blue'], shape: ['circle', 'square'], fill: ['solid', 'outline'] };
  const COPIES_PER_FACE = 6;
  const LINE_COUNT = 4;
  const MAX_GUSTS = 12;
  const GUSTS_TO_WIN = 11;

  const FACES = VALUES.colour.flatMap((colour) =>
    VALUES.shape.flatMap((shape) => VALUES.fill.map((fill) => ({ colour, shape, fill }))));

  function createGame(seed) {
    const cards = FACES.flatMap((face) => Array(COPIES_PER_FACE).fill(face));
    return {
      seed,
      deck: globalThis.SoloRandom.shuffle(cards, seed), // the last card is the top of the deck
      lines: Array.from({ length: LINE_COUNT }, () => ({ cards: [], isBraced: false })), // last card shows
      gusts: 0,
    };
  }

  const currentCard = (game) => game.deck.at(-1);
  const showingCard = (line) => line.cards.at(-1);
  const soughtFeature = (game) => FEATURES[game.gusts % FEATURES.length];
  const isOver = (game) => game.deck.length === 0;

  function isLegal(game, { action, line: lineIndex }) {
    const line = game.lines[lineIndex];
    if (isOver(game)) return false;
    if (action === 'cap') return true;
    return line.cards.length > 0 && (action === 'tuck' || !line.isBraced);
  }

  function addToLine(line, card, action) {
    if (action === 'cap') return { ...line, cards: [...line.cards, card] };
    if (action === 'tuck') return { ...line, cards: line.cards.toSpliced(-1, 0, card) };
    return { ...line, isBraced: true };
  }

  /** Places the current card without resolving gusts, so each gust can be shown on its own. */
  function placeCard(game, move) {
    if (!isLegal(game, move)) throw new Error(`Illegal move: ${move.action} on line ${move.line + 1}`);
    return {
      ...game,
      deck: game.deck.slice(0, -1),
      lines: game.lines.map((line, index) =>
        index === move.line ? addToLine(line, currentCard(game), move.action) : line),
    };
  }

  /** The largest number of lines that agree on the sought feature; braced lines agree with anything. */
  function countAgreeing(game) {
    const feature = soughtFeature(game);
    const filled = game.lines.filter((line) => line.cards.length > 0);
    const countWith = (value) =>
      filled.filter((line) => line.isBraced || showingCard(line)[feature] === value).length;
    return Math.max(...VALUES[feature].map(countWith));
  }

  const isGustReady = (game) => countAgreeing(game) === LINE_COUNT;

  function blowGust(game) {
    return {
      ...game,
      gusts: game.gusts + 1,
      lines: game.lines.map((line) => ({ cards: line.cards.slice(0, -1), isBraced: false })),
    };
  }

  /** The state after a whole turn, with every gust in a chain resolved. */
  function playMove(game, move) {
    let next = placeCard(game, move);
    while (isGustReady(next)) next = blowGust(next);
    return next;
  }

  function countBestPossibleGusts(game) {
    const onTable = game.lines.reduce((total, line) => total + line.cards.length, 0);
    return game.gusts + Math.floor((game.deck.length + onTable) / LINE_COUNT);
  }

  const countRemaining = (game, face) =>
    game.deck.filter((card) => FEATURES.every((feature) => card[feature] === face[feature])).length;

  return {
    FEATURES, FACES, MAX_GUSTS, GUSTS_TO_WIN,
    createGame, currentCard, showingCard, soughtFeature, isOver, isLegal, placeCard, countAgreeing,
    isGustReady, blowGust, playMove, countBestPossibleGusts, countRemaining,
  };
})();
