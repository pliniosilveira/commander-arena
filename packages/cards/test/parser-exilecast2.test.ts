// Bag of Devouring and Fevered Suspicion (deck support, Planar Portal): the REAL Oracle lines read through the whole grammar. Bag of Devouring: "Whenever you sacrifice another nontoken
// artifact or creature, exile it." (a trigger about a permanent, a choice of types with "nontoken" said once) and "Roll a d10. Return up to X cards from among cards exiled with ~ to their
// owners' hands, where X is the result." Fevered Suspicion: "Each opponent exiles cards from the top of their library until they exile a nonland card. You may cast any number of spells from
// among those nonland cards without paying their mana costs." The engine runs what is lowered in convert-grammar-engine-exilecast2.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TRIGGER = 'Whenever you sacrifice another nontoken artifact or creature, exile it.';
const RETURN =
  "{3}, {T}, Sacrifice ~: Roll a d10. Return up to X cards from among cards exiled with ~ to their owners' hands, where X is the result.";
const EXILE =
  'Each opponent exiles cards from the top of their library until they exile a nonland card.';
const CAST =
  'You may cast any number of spells from among those nonland cards without paying their mana costs.';

describe('Bag of Devouring: the sacrifice trigger and the return of the exiled cards (CR 701.21, 607.2a, 706)', () => {
  test('"another nontoken artifact or creature" is a nontoken permanent of one of the two types', () => {
    const parsed = readAll(`${TRIGGER}\n${RETURN}`, 'artifact');
    expect(parsed.abilities?.[0]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'permanentSacrificed',
        filter: {
          other: true,
          token: false,
          anyOf: [{ types: ['artifact'] }, { types: ['creature'] }],
        },
      },
      effect: { kind: 'exile', linked: true },
    });
  });

  test('the roll, then a choice of up to X of the linked exile, each to its owner hand', () => {
    const parsed = readAll(`${TRIGGER}\n${RETURN}`, 'artifact');
    expect(parsed.abilities?.[1]).toMatchObject({
      kind: 'activated',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'rollDie', sides: 10 },
          {
            kind: 'moveToZone',
            objects: {
              kind: 'choose',
              filter: { zone: 'exile', controller: 'you' },
              count: { kind: 'dieResult' },
              optional: true,
            },
            to: 'hand',
          },
        ],
      },
    });
  });

  test.each([
    "{3}, {T}, Sacrifice ~: Roll a d10. Return up to two cards from among cards exiled with ~ to their owners' hands.",
    "{3}, {T}, Sacrifice ~: Roll a d10. Return X cards from among cards exiled with ~ to their owners' hands, where X is the result.",
    "{3}, {T}, Sacrifice ~: Return up to X cards from among cards exiled with ~ to their owners' hands, where X is the result.",
  ])('near misses are dropped whole (SYNTHETIC): %s', (text) => {
    dropped(`${TRIGGER}\n${text}`, 'artifact');
  });

  test('"nontoken" is said of the whole choice only (SYNTHETIC)', () => {
    dropped('Whenever you sacrifice another tapped artifact or creature, exile it.', 'artifact');
  });
});

describe('Fevered Suspicion: each opponent exiles until a nonland card, any number of spells cast free (CR 701.13, 608.2g, 118.9)', () => {
  test('the real text', () => {
    const parsed = readAll(`${EXILE} ${CAST}`, 'sorcery');
    expect(parsed.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        {
          kind: 'exileUntilFound',
          players: { kind: 'eachOpponent' },
          filter: { notTypes: ['land'] },
        },
        {
          kind: 'castFree',
          objects: { kind: 'moved' },
          max: 'any',
          filter: { notTypes: ['land'] },
        },
      ],
    });
  });

  test.each([
    `${EXILE} You may cast any number of spells from among those nonland cards.`,
    `${EXILE} You may cast up to three spells from among those nonland cards without paying their mana costs.`,
    `${EXILE} You may cast any number of spells from among those nonland cards without paying its mana cost.`,
    `Each opponent exiles cards from the top of their library until they exile a creature card. ${CAST}`,
  ])('near misses are dropped (SYNTHETIC): %s', (text) => {
    dropped(text, 'sorcery');
  });
});
