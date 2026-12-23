(() => {
  const engine = globalThis.BeforeDawn;
  const { formatPercent, formatEmbers, nameCard, describeForecast, describeStrike, describeResult } = globalThis.BeforeDawnMessages;
  const { createSeed } = globalThis.SoloRandom;
  const { byId, createElement, createStore, createPacer, setUpDialogs, showEndDialog } = globalThis.SoloShell;
  const READ_REVEAL_MS = 900;
  const READ_DAWN_MS = 1200;
  const START_MESSAGE = 'Drag your Lantern onto a dark street to strike it, or onto your Embers to keep it.';

  const store = createStore('before-dawn-game-v5');
  const pacer = createPacer();
  const cellElements = Array.from({ length: 16 }, (_, cell) => createCellElement(cell));
  let game = store.load() ?? engine.createGame(createSeed());
  let isResolving = false;
  let selectedEmbers = []; // fanning during a turn, payment while something is owed
  let pickedLight = null; // chosen by click, waiting for a neighbour to swap with
  let pendingCarry = null; // a chosen swap, waiting for its Ember

  const getOwed = () => (pendingCarry ? 1 : game.debt);
  const isChoosingAction = () => !isResolving && !pendingCarry && game.phase === 'turn';

  function createCellElement(cell) {
    const element = createElement('button', 'cell');
    element.type = 'button';
    element.dataset.cell = cell;
    element.addEventListener('click', (event) => {
      const isAccidentalDoubleClick = event.detail > 1;
      if (!isAccidentalDoubleClick) handleCellClick(cell);
    });
    byId('city').append(element);
    return element;
  }

  function createCardElement(card) {
    const element = createElement('span', `card ${card.colour}`);
    element.append(createElement('span', 'emblem'), createElement('span', 'rank', card.rank));
    return element;
  }

  function createCellTag(cell, holders) {
    const { card, state } = game.city[cell];
    if (state === 'light') {
      const heldCount = [...holders.values()].filter((light) => light === cell).length;
      return createElement('span', 'tag is-capacity', `${heldCount}/${card.rank} ${card.colour === 'sun' ? 'Moon' : 'Sun'}`);
    }
    return holders.has(cell) ? createElement('span', 'tag', 'held') : createElement('span', 'tag is-unheld', `costs ${engine.EMBERS_PER_UNHELD_SHADOW}`);
  }

  function renderCell(element, cell, holders) {
    const { card, state } = game.city[cell];
    const face = state === 'hidden' ? createElement('span', 'card back') : createCardElement(card);
    face.classList.add(`is-${state}`);
    element.replaceChildren(face);
    if (state !== 'hidden') element.append(createCellTag(cell, holders));
    element.classList.toggle('is-picked', cell === pickedLight || cell === pendingCarry?.light);
    element.classList.toggle('can-drop', pickedLight !== null && engine.canCarry(game, pickedLight, cell));
    const descriptions = { hidden: 'dark', revealed: `open shadow ${nameCard(card)}`, light: `Light ${nameCard(card)}` };
    element.setAttribute('aria-label', `Street ${cell + 1}: ${descriptions[state]}`);
  }

  function renderLantern() {
    const isShown = !isResolving && game.phase === 'turn';
    byId('kindle-button').disabled = !isChoosingAction();
    byId('lantern').replaceChildren(...(isShown ? [createCardElement(engine.getLantern(game))] : []));
    byId('stock-count').textContent = `${game.stock.length} cards in the stock`;
    if (!isChoosingAction()) {
      byId('power').textContent = '';
      return;
    }
    const fanned = selectedEmbers.length;
    const { rank } = engine.getLantern(game);
    const { success } = engine.forecastStrike(game, 0, fanned);
    byId('power').textContent = `${fanned > 0 ? `Fanned: ${rank} − ${fanned} = ${rank - fanned}. ` : ''}${formatPercent(success)} to light any dark street.`;
  }

  function getEmbersHint() {
    if (isResolving || game.phase === 'over') return '';
    if (pendingCarry) return 'Choose the Ember to pay for this swap.';
    if (game.phase === 'paying') return `Choose ${formatEmbers(game.debt)} to pay. Some are picked for you; only their colour matters.`;
    const { colour } = engine.getLantern(game);
    return game.embers.some((ember) => ember.colour === colour)
      ? `Click ${colour === 'sun' ? 'Sun' : 'Moon'} Embers to burn them: each lowers your Lantern by 1 when you strike.`
      : 'No Embers match your Lantern, so you cannot fan it.';
  }

  function createUsedEmber() {
    const used = createElement('span', 'card back used-ember');
    used.title = 'Used Ember';
    return used;
  }

  function renderEmbers() {
    const owed = getOwed();
    const isPaying = owed > 0 && !isResolving;
    const order = [...game.embers.keys()].sort((first, second) => {
      const [a, b] = [game.embers[first], game.embers[second]];
      return a.colour.localeCompare(b.colour) || a.rank - b.rank;
    });
    const usedCount = game.usedEmbers.length;
    byId('ember-count').textContent = usedCount > 0 ? `${game.embers.length} (${usedCount} used)` : game.embers.length;
    byId('embers').replaceChildren(...order.map((index) => {
      const ember = createCardElement(game.embers[index]);
      const button = createElement('button', 'ember');
      const isSelected = selectedEmbers.includes(index);
      button.type = 'button';
      button.dataset.ember = index;
      button.disabled = !isPaying && !(isChoosingAction() && game.embers[index].colour === engine.getLantern(game).colour);
      button.setAttribute('aria-pressed', isSelected);
      button.setAttribute('aria-label', `Ember ${nameCard(game.embers[index])}`);
      button.append(ember);
      button.addEventListener('click', () => toggleEmber(index));
      return button;
    }), ...game.usedEmbers.map(createUsedEmber));
    byId('payment').hidden = !isPaying;
    byId('pay-button').textContent = `Pay ${formatEmbers(owed)}`;
    byId('pay-button').disabled = selectedEmbers.length !== owed;
    byId('cancel-button').hidden = !pendingCarry;
    byId('embers-hint').textContent = getEmbersHint();
    byId('embers-area').classList.toggle('is-paying', isPaying);
  }

  function renderUnseen() {
    const unseen = engine.getUnseenCards(game);
    const table = byId('unseen');
    table.replaceChildren();
    const headings = table.insertRow();
    headings.insertCell().textContent = 'Rank';
    engine.RANKS.forEach((rank) => { headings.insertCell().textContent = rank; });
    engine.COLOURS.forEach((colour) => {
      const row = table.insertRow();
      row.insertCell().append(createElement('span', `swatch ${colour}`, colour === 'sun' ? 'Sun' : 'Moon'));
      engine.RANKS.forEach((rank) => {
        row.insertCell().textContent = unseen.filter((card) => card.colour === colour && card.rank === rank).length;
      });
    });
  }

  function render() {
    const holders = engine.assignHolders(game.city);
    cellElements.forEach((element, cell) => renderCell(element, cell, holders));
    renderLantern();
    renderEmbers();
    renderUnseen();
    const isOver = game.phase === 'over';
    const streetsLeft = engine.countHidden(game) - engine.HIDDEN_AT_DAWN;
    byId('dawn-count').textContent = isOver ? 'The game is over.' : `${streetsLeft} more dark street${streetsLeft === 1 ? '' : 's'} to turn over`;
    byId('unheld-count').textContent = `Open shadows not held: ${engine.countUnheld(game)} (${formatEmbers(engine.getUnheldCost(game))})`;
  }

  const showMessage = (text) => { byId('message').textContent = text; };
  const showForecast = (text) => { byId('forecast').textContent = text; };

  // Suggests the colour the player has most of, to keep both colours available for fanning.
  function suggestPayment(count) {
    const countColour = (index) => game.embers.filter(({ colour }) => colour === game.embers[index].colour).length;
    return [...game.embers.keys()].sort((a, b) => countColour(b) - countColour(a)).slice(0, count);
  }

  function toggleEmber(index) {
    const owed = getOwed();
    if (selectedEmbers.includes(index)) selectedEmbers = selectedEmbers.filter((selected) => selected !== index);
    else selectedEmbers = owed > 0 ? [...selectedEmbers, index].slice(-owed) : [...selectedEmbers, index];
    render();
    byId('embers').querySelector(`[data-ember="${index}"]`)?.focus();
  }

  /** Makes `nextGame` current and resets every half-made choice. */
  function commit(nextGame) {
    game = nextGame;
    showForecast('');
    isResolving = false;
    pickedLight = null;
    pendingCarry = null;
    selectedEmbers = game.phase === 'paying' ? suggestPayment(game.debt) : [];
    render();
    if (game.phase === 'over') showResult();
  }

  async function showResult() {
    const { title, summary } = describeResult(game.result);
    if (game.result.reason === 'dawn') {
      showMessage('Dawn breaks. The last four streets are turned over.');
      pacer.startTurn();
      isResolving = true;
      await pacer.pause(READ_DAWN_MS);
      isResolving = false;
    }
    showMessage(`${title}. ${summary}`);
    showEndDialog(title, summary);
  }

  function commitQuietTurn(nextGame, message) {
    store.save(nextGame);
    showMessage(message);
    commit(nextGame);
  }

  async function strike(cell) {
    const isHidden = game.city[cell].state === 'hidden';
    const { game: nextGame, outcome } = engine.strike(game, cell, isHidden ? selectedEmbers : []);
    store.save(nextGame); // saved before the reveal, so reloading cannot take a turn back
    showMessage(describeStrike(outcome));
    if (isHidden) {
      isResolving = true;
      pacer.startTurn();
      render();
      const shadow = createCardElement(outcome.shadow);
      shadow.classList.add('is-revealed', 'is-flipping');
      cellElements[cell].replaceChildren(
        shadow, createElement('span', outcome.isLit ? 'tag' : 'tag is-unheld', outcome.isLit ? 'beaten' : 'too strong'));
      await pacer.pause(READ_REVEAL_MS);
    }
    commit(nextGame);
  }

  function kindle() {
    if (!isChoosingAction()) return;
    const kept = nameCard(engine.getLantern(game));
    commitQuietTurn(engine.kindle(game), `You keep ${kept} as an Ember.`);
  }

  function proposeCarry(light, target) {
    pickedLight = null;
    pendingCarry = { light, target };
    selectedEmbers = suggestPayment(1);
    showMessage(`Swap ${nameCard(game.city[light].card)} with its neighbour: this uses your Lantern and 1 Ember.`);
    render();
  }

  function pay() {
    if (pendingCarry) {
      commitQuietTurn(engine.carry(game, { ...pendingCarry, ember: selectedEmbers[0] }), 'The Light is carried.');
    } else {
      commitQuietTurn(engine.payDebt(game, selectedEmbers), 'Paid. A new Lantern is lit.');
    }
  }

  function clearCarry() {
    pickedLight = null;
    pendingCarry = null;
    selectedEmbers = [];
    showMessage('');
    render();
  }

  function pickLight(cell) {
    if (game.embers.length === 0) {
      showMessage('Carrying a Light costs 1 Ember, and you have none.');
      return;
    }
    pickedLight = cell;
    showMessage('Now choose a card next to this Light to swap with, or click the Light again to cancel.');
    render();
  }

  function handleCellClick(cell) {
    if (!isChoosingAction()) return;
    if (pickedLight !== null) {
      if (engine.canCarry(game, pickedLight, cell)) proposeCarry(pickedLight, cell);
      else clearCarry();
    } else if (game.city[cell].state === 'light') {
      pickLight(cell);
    } else if (engine.canStrike(game, cell)) {
      strike(cell);
    } else {
      showMessage(`Your ${nameCard(engine.getLantern(game))} does not beat ${nameCard(game.city[cell].card)}.`);
    }
  }

  function describeCell(cell) {
    if (game.city[cell].state !== 'hidden') return 'A sure strike: your Lantern beats this shadow.';
    const embersLeft = game.embers.length - selectedEmbers.length;
    return describeForecast(engine.forecastStrike(game, cell, selectedEmbers.length), embersLeft);
  }

  const getDraggedLight = (source) => source.closest('.cell') && Number(source.closest('.cell').dataset.cell);

  function findDropTarget(x, y, source) {
    const pointed = document.elementFromPoint(x, y);
    const cellElement = pointed?.closest('.cell');
    const light = getDraggedLight(source);
    if (light === null) {
      if (pointed?.closest('#embers-area')) return { action: 'kindle' };
      if (!cellElement) return null;
    }
    const cell = Number(cellElement?.dataset.cell ?? NaN);
    if (light !== null) return engine.getNeighbours(light).includes(cell) ? { action: 'carry', light, cell } : null;
    return engine.canStrike(game, cell) ? { action: 'strike', cell } : null;
  }

  function describeDropTarget({ action, cell }) {
    if (action === 'kindle') return 'Keep as Ember';
    if (action === 'carry') return 'Swap (1 Ember)';
    if (game.city[cell].state !== 'hidden') return 'Strike: sure';
    const { success } = engine.forecastStrike(game, cell, selectedEmbers.length);
    return `Strike: ${formatPercent(success)}`;
  }

  function markDropTargets(source) {
    const light = getDraggedLight(source);
    cellElements.forEach((element, cell) => element.classList.toggle('can-drop',
      light === null ? engine.canStrike(game, cell) : engine.canCarry(game, light, cell)));
    byId('embers-area').classList.toggle('can-drop', light === null);
  }

  function clearDropTargets() {
    document.querySelectorAll('.can-drop').forEach((element) => element.classList.remove('can-drop'));
  }

  function highlightDropTarget(target) {
    cellElements.forEach((element, cell) => element.classList.toggle('is-drop-target', target?.cell === cell));
    byId('embers-area').classList.toggle('is-drop-target', target?.action === 'kindle');
    showForecast(target?.action === 'strike' ? describeCell(target.cell) : '');
  }

  function handleDrop({ action, light, cell }) {
    if (!isChoosingAction()) return;
    if (action === 'kindle') kindle();
    else if (action === 'carry') proposeCarry(light, cell);
    else strike(cell);
  }

  function previewCell(event) {
    const cellElement = event.target.closest('.cell');
    if (!cellElement || !isChoosingAction() || pickedLight !== null) return;
    const cell = Number(cellElement.dataset.cell);
    if (game.city[cell].state === 'light') showForecast('Drag this Light onto a neighbour to swap them (uses your Lantern and 1 Ember).');
    else showForecast(engine.canStrike(game, cell) ? describeCell(cell) : 'Your Lantern does not beat this shadow.');
  }

  function startGame(seed) {
    if (isResolving) return;
    commitQuietTurn(engine.createGame(seed), START_MESSAGE);
  }

  globalThis.enableCardDrag({
    selector: '#lantern .card, .cell .is-light',
    canDrag: (source) => isChoosingAction() && (getDraggedLight(source) === null || game.embers.length > 0),
    findTarget: findDropTarget,
    describeTarget: describeDropTarget,
    onStart: markDropTargets,
    onHover: highlightDropTarget,
    onEnd: clearDropTargets,
    onDrop: handleDrop,
  });
  byId('city').addEventListener('pointerover', (event) => {
    if (event.pointerType === 'mouse' && event.buttons === 0) previewCell(event);
  });
  byId('city').addEventListener('pointerleave', () => showForecast(''));
  byId('city').addEventListener('focusin', previewCell);
  byId('kindle-button').addEventListener('click', kindle);
  byId('pay-button').addEventListener('click', pay);
  byId('cancel-button').addEventListener('click', clearCarry);
  setUpDialogs({
    isUnderway: () => game.phase !== 'over' && engine.countHidden(game) < cellElements.length,
    startNewGame: () => startGame(createSeed()),
    replayDeck: () => startGame(game.seed),
  });
  if (game.phase === 'paying') selectedEmbers = suggestPayment(game.debt);
  showMessage(START_MESSAGE);
  render();
})();
