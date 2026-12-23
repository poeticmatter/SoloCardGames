// Every sentence the game builds from its state.
globalThis.BeforeDawnMessages = (() => {
  const formatPercent = (fraction) => `${Math.round(fraction * 100)}%`;
  const formatEmbers = (count) => `${count} Ember${count === 1 ? '' : 's'}`;
  const nameCard = ({ colour, rank }) => `${colour === 'sun' ? 'Sun' : 'Moon'} ${rank}`;

  function describeDanger(leastCost, greatestCost, embersLeft) {
    if (leastCost > embersLeft) return ' You would lose the game!';
    return greatestCost > embersLeft ? ' You could lose the game!' : '';
  }

  function describeForecast({ success, leastCost, greatestCost, leastCostChance }, embersLeft) {
    const chance = `${formatPercent(success)} to light it.`;
    if (success === 1) return chance;
    if (greatestCost === 0) return `${chance} If it fails, every open shadow is held: pay nothing.`;
    const cost = leastCost === greatestCost
      ? formatEmbers(greatestCost)
      : `${leastCost} (${formatPercent(leastCostChance)}) or ${greatestCost} (${formatPercent(1 - leastCostChance)})`;
    return `${chance} If it fails, pay ${cost}.${describeDanger(leastCost, greatestCost, embersLeft)}`;
  }

  function describeStrike({ isLit, shadow, debt }) {
    if (isLit) return `Lit! ${nameCard(shadow)} becomes an Ember.`;
    return debt === 0
      ? `The flame goes out against ${nameCard(shadow)}, but every open shadow is held.`
      : `The flame goes out against ${nameCard(shadow)}. You owe ${formatEmbers(debt)}.`;
  }

  function describeResult({ isWin, reason, cost, score }) {
    if (reason === 'stock') return { title: 'The night outlasts you', summary: 'The stock ran out before dawn.' };
    if (reason === 'embers') {
      return { title: 'The dark closes in', summary: `You owed ${formatEmbers(cost)} and could not pay.` };
    }
    const toll = cost === 0 ? 'Every shadow was held at dawn.' : `Dawn cost ${formatEmbers(cost)}.`;
    return isWin
      ? { title: 'Dawn breaks: you win!', summary: `${toll} Score: ${formatEmbers(score)} left.` }
      : { title: 'Dawn comes too soon', summary: `${toll} You did not have enough.` };
  }

  return { formatPercent, formatEmbers, nameCard, describeForecast, describeStrike, describeResult };
})();
