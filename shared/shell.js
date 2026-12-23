// Page plumbing every game shares: elements, saving, reveal pacing, header buttons and dialogs.
globalThis.SoloShell = (() => {
  const byId = (id) => document.getElementById(id);

  function createElement(tag, className, text = '') {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  }

  function createStore(key) {
    return {
      load: () => JSON.parse(localStorage.getItem(key)),
      save: (value) => localStorage.setItem(key, JSON.stringify(value)),
    };
  }

  /** Pauses between animation steps. The player's next press cuts the rest of the turn short. */
  function createPacer() {
    let isSkipping = false;
    let endCurrentPause = null;

    function skip() {
      isSkipping = true;
      endCurrentPause?.();
    }

    // Capture phase, so the reveal is over before the press itself is handled.
    document.addEventListener('pointerdown', skip, true);
    document.addEventListener('keydown', (event) => {
      if (event.repeat && event.key === 'Enter') event.preventDefault(); // holding Enter must not play turns
      else skip();
    }, true);

    return {
      startTurn: () => { isSkipping = false; },
      pause: (milliseconds) => {
        if (isSkipping) return Promise.resolve();
        return new Promise((resolve) => {
          const timer = setTimeout(resolve, milliseconds);
          endCurrentPause = () => {
            clearTimeout(timer);
            resolve();
          };
        });
      },
    };
  }

  function setUpDialogs({ isUnderway, startNewGame, replayDeck }) {
    byId('help-button').addEventListener('click', () => byId('help-dialog').showModal());
    byId('new-game-button').addEventListener('click', () => {
      if (!isUnderway() || confirm('Abandon this game and start a new one?')) startNewGame();
    });
    byId('end-dialog').addEventListener('close', ({ target }) => {
      if (target.returnValue === 'new') startNewGame();
      if (target.returnValue === 'replay') replayDeck();
    });
  }

  function showEndDialog(title, summary) {
    byId('end-title').textContent = title;
    byId('end-summary').textContent = summary;
    byId('end-dialog').returnValue = 'close';
    byId('end-dialog').showModal();
  }

  return { byId, createElement, createStore, createPacer, setUpDialogs, showEndDialog };
})();
