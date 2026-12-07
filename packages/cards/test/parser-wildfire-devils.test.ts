// Wildfire Devils (issue 156): "When ~ enters and at the beginning of your upkeep, choose a player at random. That player exiles an instant or sorcery card from their graveyard. Copy that
// card. You may cast the copy without paying its mana cost." The first line is the real Oracle text of the acceptance card of the golden corpus; the others are SYNTHETIC near misses the
// grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-xx-random-player-exile-copy.test.ts.
import { describe, expect, test, vi } from 'vitest';

vi.mock('@commander-arena/engine', async (importOriginal) =>
  (await import('./blocked-features')).blockFeatures(
    await importOriginal<typeof import('@commander-arena/engine')>(),
  ),
);

import { BLOCKED } from './blocked-features';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const BODY =
  'choose a player at random. That player exiles an instant or sorcery card from their graveyard. Copy that card. You may cast the copy without paying its mana cost.';
const DEVILS = `When ~ enters and at the beginning of your upkeep, ${BODY}`;

const EFFECT = {
  kind: 'sequence',
  effects: [
    { kind: 'choosePlayer', among: 'player', random: true },
    {
      kind: 'exileOwnGraveyardCard',
      players: { kind: 'chosenPlayer' },
      filter: { zone: 'graveyard', anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
    },
    { kind: 'copyCardAndCast', objects: { kind: 'moved' } },
  ],
};

describe('"Choose a player at random. That player exiles an instant or sorcery card ..." (CR 701.13, 608.2d, 707.12)', () => {
  test('the real creature: two triggers with the same effect', () => {
    const abilities = readAll(DEVILS, 'creature').abilities;
    expect(abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: EFFECT,
      },
      { kind: 'triggered', trigger: { kind: 'upkeep', whose: 'you' }, effect: EFFECT },
    ]);
  });

  test('one trigger alone reads the same (SYNTHETIC)', () => {
    expect(readAll(`When ~ enters, ${BODY}`, 'creature').abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: EFFECT,
      },
    ]);
  });

  test.each([
    // "that player" with no choice before it
    'When ~ enters, That player exiles an instant or sorcery card from their graveyard.',
    // the copy with no exile before it
    'When ~ enters, choose a player at random. Copy that card. You may cast the copy without paying its mana cost.',
    // another card type, a copy that is not cast, "it" for the copy
    'When ~ enters, choose a player at random. That player exiles a creature card from their graveyard.',
    'When ~ enters, choose a player at random. That player exiles an instant or sorcery card from their graveyard. Copy that card.',
    'When ~ enters, choose a player at random. That player exiles an instant or sorcery card from their graveyard. You may cast it without paying its mana cost.',
    // an opponent is not a player at random
    'When ~ enters, choose an opponent at random. That player exiles an instant or sorcery card from their graveyard. Copy that card. You may cast the copy without paying its mana cost.',
  ])('another shape is not read as the whole thing (SYNTHETIC): %s', (text) => {
    const found = read(text, 'creature');
    const whole = JSON.stringify(found.abilities);
    expect(whole.includes('copyCardAndCast') && whole.includes('"among":"player"')).toBe(false);
  });
});

describe('a line whose engine feature is not listed names it (D-068)', () => {
  const CASES = [
    ['effect:choosePlayer', `When ~ enters, ${BODY}`, 'creature'],
    ['effect:exileOwnGraveyardCard', `When ~ enters, ${BODY}`, 'creature'],
    ['effect:copyCardAndCast', `When ~ enters, ${BODY}`, 'creature'],
  ] as const;

  test.each(CASES)('without %s', (ref, text, type) => {
    const missing = withoutFeature(ref, text, type);
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain(ref);
  });

  test('a blocked line is dropped, never half-executed', () => {
    for (const [ref, text, type] of CASES) {
      BLOCKED.clear();
      BLOCKED.add(ref);
      try {
        expect(JSON.stringify(read(text, type).abilities), `${ref}: ${text}`).not.toContain(
          'copyCardAndCast',
        );
        expect(dropped(text, type).reason).toBe('notRunnable');
      } finally {
        BLOCKED.clear();
      }
    }
  });
});
