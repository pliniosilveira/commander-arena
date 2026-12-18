// "Whenever you cast your first instant or sorcery spell from your graveyard each turn, copy that spell. You may choose new targets for the copy." (Sevinne, the Chronoclasm): a cast trigger
// for the first spell of those card types its controller casts from their own graveyard in the turn, counted whether or not the permanent was on the battlefield (the ruling: a spell cast
// from the graveyard before it entered that turn means it can't trigger that turn).
// Pins: CR 601.2a (the zone a spell is cast from), CR 601.2i and 603.2 (a cast trigger triggers as the spell becomes cast, for an event that fits its words), CR 404.1 and 108.3 (your
// graveyard holds the cards you own), CR 702.34a (flashback), CR 707.10 (the copy is not cast, so it is not counted). Written with three seats: another player's spells are not counted.
// The permanent is SYNTHETIC, defined in this file; the spells are SYNTHETIC fixtures.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const ECHO = 'SYNTHETIC Graveyard Echo'; // {1} enchantment with the trigger
const GAIN = 'SYNTHETIC Flash Gain'; // {W} instant: you gain 3 life; flashback {1}{W}

const echo = singleFaceCard({
  name: ECHO,
  manaCost: ['1'],
  types: ['enchantment'],
  colors: [],
  colorIdentity: [],
  oracleText:
    'Whenever you cast your first instant or sorcery spell from your graveyard each turn, copy that spell. You may choose new targets for the copy.',
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        filter: {
          stackKind: 'spell',
          anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
          castFromOwnGraveyard: true,
        },
        by: 'you',
        firstOfKind: true,
      },
      effect: { kind: 'copySpell', spell: { kind: 'triggerSubject' }, newTargets: 'may' },
    },
  ],
});

function board(options: { echoInHand?: boolean } = {}) {
  const seat0 = scenario({ seats: 3 }).define(echo).seat(0).life(20);
  const withEcho = options.echoInHand === true ? seat0.hand(ECHO) : seat0.battlefield(ECHO);
  return withEcho
    .hand(GAIN, { label: 'inHand' })
    .graveyard(GAIN, { label: 'first' })
    .graveyard(GAIN, { label: 'second' })
    .battlefield('Plains', { count: 8 })
    .seat(1)
    .life(20)
    .graveyard(GAIN, { label: 'theirs' })
    .battlefield('Plains', { count: 2 })
    .seat(2)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
}

function settle(g: ReturnType<typeof board>) {
  for (let i = 0; i < 10 && g.state.stack.length > 0; i += 1) g.passAll();
}

describe('the card is valid', () => {
  test('a first-of-kind cast trigger for spells cast from your graveyard', () => {
    expect(validateCard(echo).map((i) => i.message)).toEqual([]);
  });
});

describe('the first instant or sorcery spell cast from your graveyard each turn is copied (CR 601.2a, 601.2i, 603.2)', () => {
  test('a spell from the hand does not trigger nor count; the first from the graveyard is copied; the second is not', () => {
    const g = board();
    g.act(0).cast('inHand', { pay: true });
    settle(g);
    g.expect.life(0, 23);
    g.act(0).cast('first', { alternative: 'flashback', pay: true });
    // The trigger is on the stack above the spell.
    expect(g.state.stack).toHaveLength(2);
    settle(g);
    g.expect.life(0, 29);
    g.act(0).cast('second', { alternative: 'flashback', pay: true });
    expect(g.state.stack).toHaveLength(1);
    settle(g);
    g.expect.life(0, 32);
    g.expect.invariants();
  });

  test('a spell cast from the graveyard before the permanent entered this turn is counted: no trigger later that turn (the ruling)', () => {
    const g = board({ echoInHand: true });
    g.act(0).cast('first', { alternative: 'flashback', pay: true });
    settle(g);
    g.expect.life(0, 23);
    g.act(0).cast(ECHO, { pay: true });
    settle(g);
    g.act(0).cast('second', { alternative: 'flashback', pay: true });
    expect(g.state.stack).toHaveLength(1);
    settle(g);
    g.expect.life(0, 26);
  });

  test('another player casting from their graveyard neither triggers it nor counts for its controller', () => {
    const g = board();
    g.pass(0);
    g.act(1).cast('theirs', { alternative: 'flashback', pay: true });
    expect(g.state.stack).toHaveLength(1);
    settle(g);
    g.expect.life(1, 23);
    g.act(0).cast('first', { alternative: 'flashback', pay: true });
    expect(g.state.stack).toHaveLength(2);
    settle(g);
    g.expect.life(0, 26);
  });
});
