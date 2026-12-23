// Every sentence the game builds from its state.
globalThis.BeforeDawnMessages = (() => {
  const formatPercent = (fraction) => `${Math.round(fraction * 100)}%`;
  const nameCard = ({ colour, rank }) => `${colour === 'sun' ? 'Sun' : 'Moon'} ${rank}`;

  function describeDanger(leastCost, greatestCost, worthLeft) {
    if (leastCost > worthLeft) return ' You would lose the game!';
    return greatestCost > worthLeft ? ' You could lose the game!' : '';
  }

  function describeForecast({ success, leastCost, greatestCost, leastCostChance }, worthLeft) {
    const chance = `${formatPercent(success)} to light it.`;
    if (success === 1) return chance;
    if (greatestCost === 0) return `${chance} If it fails, every open shadow is held: pay nothing.`;
    const cost = leastCost === greatestCost
      ? greatestCost
      : `${leastCost} (${formatPercent(leastCostChance)}) or ${greatestCost} (${formatPercent(1 - leastCostChance)})`;
    return `${chance} If it fails, pay ${cost}.${describeDanger(leastCost, greatestCost, worthLeft)}`;
  }

  function describeStrike({ isLit, shadow, debt }) {
    if (isLit) return `Lit! ${nameCard(shadow)} becomes an Ember.`;
    return debt === 0
      ? `The flame goes out against ${nameCard(shadow)}, but every open shadow is held.`
      : `The flame goes out against ${nameCard(shadow)}. You owe ${debt}.`;
  }

  function describeResult({ isWin, reason, cost, score }) {
    const worth = cost + score;
    if (reason === 'embers') {
      return { title: 'The dark closes in', summary: `You owed ${cost}, but your Embers were worth ${worth}.` };
    }
    const toll = cost === 0 ? 'Every shadow was held at dawn.' : `Dawn cost ${cost}, and your Embers were worth ${worth}.`;
    return isWin
      ? { title: 'Dawn breaks: you win!', summary: `${toll} Score: ${score}.` }
      : { title: 'Dawn comes too soon', summary: toll };
  }

  return { formatPercent, nameCard, describeForecast, describeStrike, describeResult };
})();
