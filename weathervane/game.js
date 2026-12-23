(() => {
  const engine = globalThis.Weathervane;
  const { createSeed } = globalThis.SoloRandom;
  const { byId, createElement, createStore, createPacer, setUpDialogs, showEndDialog } = globalThis.SoloShell;
  const ACTION_NAMES = { cap: 'Cap', tuck: 'Tuck', brace: 'Brace' };
  const FEATURE_NAMES = { colour: 'Colour', shape: 'Shape', fill: 'Fill' };
  const DECK_SIZE = 48;
  const NOTICE_GUST_MS = 450;
  const BLOW_AWAY_MS = 350;
  const START_MESSAGE = 'Drag this card onto a line, or use the buttons under it.';
  const RESULTS = [
    { atLeast: 12, title: 'Clear sky: a perfect game!' },
    { atLeast: 11, title: 'You win!' },
    { atLeast: 10, title: 'Stiff breeze: so close' },
    { atLeast: 8, title: 'Light airs' },
    { atLeast: 0, title: 'Becalmed' },
  ];

  const store = createStore('weathervane-game-v1');
  const pacer = createPacer();
  const lineElements = Array.from({ length: 4 }, (_, index) => createLineElement(index));
  let game = store.load() ?? engine.createGame(createSeed());
  let isResolving = false;

  function createCardElement({ colour, shape, fill }) {
    const card = createElement('div', `card ${colour} ${shape} ${fill}`);
    card.setAttribute('role', 'img');
    card.setAttribute('aria-label', `${fill} ${colour} ${shape}`);
    card.append(createElement('span', 'symbol'));
    return card;
  }

  function createLineElement(index) {
    const line = byId('line-template').content.cloneNode(true).firstElementChild;
    line.setAttribute('aria-label', `Line ${index + 1}`);
    line.querySelectorAll('button').forEach((button) => {
      button.addEventListener('click', (event) => {
        const isAccidentalDoubleClick = event.detail > 1;
        if (!isAccidentalDoubleClick) playTurn({ action: button.dataset.action, line: index });
      });
    });
    byId('lines').append(line);
    return line;
  }

  function describeGusts(move) {
    const gusts = engine.playMove(game, move).gusts - game.gusts;
    if (gusts === 0) return '';
    return gusts === 1 ? 'gust!' : `${gusts} gusts!`;
  }

  function renderLine(element, index) {
    const line = game.lines[index];
    const showing = engine.showingCard(line);
    element.querySelector('.buried').replaceChildren(...line.cards.slice(0, -1).map(createCardElement));
    const showingSlot = element.querySelector('.showing');
    showingSlot.replaceChildren(...(showing ? [createCardElement(showing)] : []));
    if (line.isBraced) showingSlot.append(createElement('div', 'brace back', 'braced'));
    const value = showing?.[engine.soughtFeature(game)] ?? 'empty';
    element.querySelector('.value').textContent = line.isBraced ? 'any' : value;
    element.querySelectorAll('button').forEach((button) => {
      const move = { action: button.dataset.action, line: index };
      const isAvailable = !isResolving && engine.isLegal(game, move);
      const gusts = isAvailable ? describeGusts(move) : '';
      button.disabled = !isAvailable;
      button.classList.toggle('causes-gust', gusts !== '');
      button.replaceChildren(ACTION_NAMES[move.action], createElement('strong', '', gusts));
    });
  }

  function renderWind() {
    const sought = engine.soughtFeature(game);
    byId('wind-order').replaceChildren(...engine.FEATURES.map((feature) => {
      const item = createElement('li', feature === sought ? 'is-sought' : '', FEATURE_NAMES[feature]);
      if (feature === sought) item.setAttribute('aria-current', 'step');
      return item;
    }));
    byId('agreement').textContent = `${engine.countAgreeing(game)} of 4 lines agree`;
  }

  function renderRemaining() {
    byId('remaining').replaceChildren(...engine.FACES.map((face) => {
      const count = engine.countRemaining(game, face);
      const entry = createElement('div', count === 0 ? 'remaining-face is-gone' : 'remaining-face');
      entry.append(createCardElement(face), createElement('span', '', count));
      return entry;
    }));
  }

  function render() {
    lineElements.forEach(renderLine);
    renderWind();
    renderRemaining();
    byId('gust-count').textContent = `${game.gusts} of ${engine.MAX_GUSTS}`;
    const best = engine.countBestPossibleGusts(game);
    byId('best-possible').textContent = `Best still possible: ${best}. You need ${engine.GUSTS_TO_WIN}.`;
    byId('best-possible').classList.toggle('is-lost', best < engine.GUSTS_TO_WIN);
    const hasCurrentCard = !isResolving && !engine.isOver(game);
    byId('current-card').replaceChildren(...(hasCurrentCard ? [createCardElement(engine.currentCard(game))] : []));
    byId('deck-count').textContent = engine.isOver(game)
      ? 'The deck is empty.'
      : `${game.deck.length} cards left, counting this one`;
  }

  const showMessage = (text) => { byId('message').textContent = text; };

  async function showGust() {
    const feature = engine.soughtFeature(game);
    showMessage(`Gust! All four agree on ${feature}.`);
    byId('lines').classList.add('is-agreeing');
    await pacer.pause(NOTICE_GUST_MS);
    byId('lines').classList.add('is-blowing');
    await pacer.pause(BLOW_AWAY_MS);
    byId('lines').classList.remove('is-agreeing', 'is-blowing');
  }

  async function playTurn(move) {
    if (isResolving || !engine.isLegal(game, move)) return;
    isResolving = true;
    pacer.startTurn();
    const gustsBefore = game.gusts;
    store.save(engine.playMove(game, move)); // saved before the reveal, so reloading cannot take a turn back
    showMessage('');
    game = engine.placeCard(game, move);
    render();
    while (engine.isGustReady(game)) {
      await showGust();
      game = engine.blowGust(game);
      render();
    }
    isResolving = false;
    const wind = FEATURE_NAMES[engine.soughtFeature(game)].toLowerCase();
    if (game.gusts > gustsBefore) showMessage(`Gust! The wind now wants ${wind}.`);
    render();
    if (engine.isOver(game)) showResult();
  }

  function showResult() {
    const { title } = RESULTS.find(({ atLeast }) => game.gusts >= atLeast);
    showEndDialog(title, `You made ${game.gusts} of ${engine.MAX_GUSTS} gusts. ${engine.GUSTS_TO_WIN} wins.`);
  }

  function startGame(seed) {
    if (isResolving) return;
    game = engine.createGame(seed);
    store.save(game);
    showMessage(START_MESSAGE);
    render();
  }

  function findDropTarget(x, y) {
    const pointed = document.elementFromPoint(x, y);
    const line = lineElements.indexOf(pointed?.closest('.line'));
    if (line < 0) return null;
    const action = pointed.closest('[data-action]')?.dataset.action ?? 'cap';
    const move = { action, line };
    if (engine.isLegal(game, move)) return move;
    return action === 'tuck' ? { action: 'cap', line } : null; // an empty line has nothing to tuck under
  }

  function describeDropTarget(move) {
    const gusts = describeGusts(move);
    return `Line ${move.line + 1}: ${ACTION_NAMES[move.action]}${gusts && ` → ${gusts}`}`;
  }

  function highlightDropTarget(target) {
    lineElements.forEach((element, index) => {
      element.dataset.dropAction = target?.line === index ? target.action : '';
    });
  }

  globalThis.enableCardDrag({
    selector: '#current-card .card',
    canDrag: () => !isResolving,
    findTarget: findDropTarget,
    describeTarget: describeDropTarget,
    onStart: () => {},
    onHover: highlightDropTarget,
    onEnd: () => {},
    onDrop: playTurn,
  });

  setUpDialogs({
    isUnderway: () => !engine.isOver(game) && game.deck.length < DECK_SIZE,
    startNewGame: () => startGame(createSeed()),
    replayDeck: () => startGame(game.seed),
  });
  showMessage(START_MESSAGE);
  render();
})();
