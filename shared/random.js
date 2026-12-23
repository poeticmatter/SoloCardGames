// Classic scripts (not modules) throughout, so the games work when opened straight from disk.
globalThis.SoloRandom = (() => {
  // Mulberry32: a small seeded generator, so the same deck can be replayed.
  function createRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let mixed = Math.imul(state ^ (state >>> 15), state | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
    };
  }

  function shuffle(cards, seed) {
    const shuffled = [...cards];
    const random = createRandom(seed);
    for (let last = shuffled.length - 1; last > 0; last--) {
      const other = Math.floor(random() * (last + 1));
      [shuffled[last], shuffled[other]] = [shuffled[other], shuffled[last]];
    }
    return shuffled;
  }

  const createSeed = () => Math.floor(Math.random() * 2 ** 32);

  return { shuffle, createSeed };
})();
