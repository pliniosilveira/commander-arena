// The Challenges flow: the player's deck comes from the precons, the opponent from the challenge
// list; a refused challenge says why. The decks are SYNTHETIC (invented "Synthetic ..." cards).
import { expect, test } from 'vitest';
import { CHALLENGES, startChallengeOptions } from '../src/precons';
import { playableSnapshot, preconsOf, unsupportedSnapshot } from './precons-helpers';

test("a challenge starts against the challenge deck with the player's precon", async () => {
  const precons = preconsOf([await playableSnapshot('synthetic-mine')]);
  const challenges = preconsOf([await playableSnapshot('synthetic-challenge')]);
  const result = await startChallengeOptions(precons, challenges, {
    seed: 7,
    humanDeck: 'synthetic-mine',
    challenge: 'synthetic-challenge',
  });
  expect(result.ok).toBe(true);
  if (result.ok) {
    expect(result.options).toMatchObject({
      seed: 7,
      humanDeck: 'synthetic-mine',
      aiDeck: 'synthetic-challenge',
    });
    expect(result.options.humanCards).toBeDefined();
    expect(result.options.aiCards).toBeDefined();
  }
});

test('a challenge that is not playable, or unknown, is refused with a reason', async () => {
  const precons = preconsOf([await playableSnapshot('synthetic-mine')]);
  const challenges = preconsOf([await unsupportedSnapshot('synthetic-bad')]);
  for (const challenge of ['synthetic-bad', 'nope']) {
    const result = await startChallengeOptions(precons, challenges, {
      seed: 1,
      humanDeck: 'synthetic-mine',
      challenge,
    });
    expect(result.ok).toBe(false);
  }
});

test('every shipped challenge is a valid, fully supported deck', async () => {
  const challenges = preconsOf(CHALLENGES.snapshots);
  expect(CHALLENGES.problems).toEqual([]);
  for (const info of challenges.list) {
    const result = await challenges.prepare(info.id);
    expect(result.ok, result.ok ? '' : result.reason).toBe(true);
  }
  // It builds every challenge deck, about 5 s on a CI runner and more as challenges are added.
}, 60_000);

test.each([
  ['medium', 2],
  ['hard', 4],
] as const)('%s gives the opponent %i emblems; Easy gives none', async (level, count) => {
  const precons = preconsOf([await playableSnapshot('synthetic-mine')]);
  const challenges = preconsOf(CHALLENGES.snapshots);
  const base = { seed: 1, humanDeck: 'synthetic-mine', challenge: 'witch-king-of-angmar' };
  const result = await startChallengeOptions(precons, challenges, { ...base, level });
  expect(result.ok).toBe(true);
  if (result.ok) expect(result.options.aiEmblems?.length).toBe(count);
  const easy = await startChallengeOptions(precons, challenges, base);
  expect(easy.ok && easy.options.aiEmblems === undefined).toBe(true);
});

test.each(['medium', 'hard'] as const)(
  '%s refuses a challenge that has no emblems',
  async (level) => {
    const precons = preconsOf([await playableSnapshot('synthetic-mine')]);
    const challenges = preconsOf([await playableSnapshot('synthetic-challenge')]);
    const result = await startChallengeOptions(precons, challenges, {
      seed: 1,
      humanDeck: 'synthetic-mine',
      challenge: 'synthetic-challenge',
      level,
    });
    expect(result.ok).toBe(false);
  },
);

test.each([
  ['medium', ['Call of the Ring', 'gain 2 life']],
  ['hard', ['Call of the Ring', 'gain 2 life', 'basic land', 'card named Nazgûl']],
] as const)(
  'a %s game against the real Witch-king deck starts with its emblems in the AI command zone',
  async (level, texts) => {
    const { GameHost } = await import('../src/game/host');
    const precons = preconsOf([await playableSnapshot('synthetic-mine')]);
    const challenges = preconsOf(CHALLENGES.snapshots);
    const result = await startChallengeOptions(precons, challenges, {
      seed: 1,
      humanDeck: 'synthetic-mine',
      challenge: 'witch-king-of-angmar',
      level,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const host = new GameHost({ clock: () => 0 });
    const { snapshot } = await host.newGame(result.options);
    const aiCommand = snapshot.view.seats[1]?.command.filter((o) => o.name === 'Emblem') ?? [];
    expect(aiCommand.map((o) => o.oracleText)).toEqual(
      texts.map((t) => expect.stringContaining(t)),
    );
  },
);
