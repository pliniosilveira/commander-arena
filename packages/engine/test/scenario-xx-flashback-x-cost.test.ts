// "Flashback {X}{R}{R}{R}" (Devil's Play): a printed flashback cost with an {X} of its own. The X is announced as the spell is cast from the graveyard and paid as part of the
// flashback cost, which replaces the mana cost (whose own {X} is then not paid); the spell's text reads the announced X.
// Pins: CR 702.34a (flashback: cast from the graveyard for its flashback cost, then exiled), CR 118.9 (an alternative cost is paid rather than the mana cost), CR 107.3a (an {X}
// in an alternative cost is announced as the spell is cast, and while the spell is on the stack any X in its mana cost or alternative cost equals that value), CR 601.2b, 601.2f.
// Written to hold with three seats. The card is SYNTHETIC, defined in this file.
import { describe, expect, test } from 'vitest';
import { getLegalActions, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { chooseXDecision } from './pending-helpers';

const PLAY = 'SYNTHETIC X Flashback'; // sorcery {X}{R}: you gain X life; Flashback {X}{R}{R}{R}

const play = singleFaceCard({
  name: PLAY,
  manaCost: ['X', 'R'],
  types: ['sorcery'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'You gain X life. Flashback {X}{R}{R}{R}',
  abilities: [
    {
      kind: 'keyword',
      keyword: { kind: 'flashback', cost: [{ kind: 'mana', symbols: ['X', 'R', 'R', 'R'] }] },
    },
  ],
  spell: { x: true, effect: { kind: 'gainLife', player: { kind: 'you' }, amount: { kind: 'x' } } },
});

function board(lands: number) {
  return scenario({ seats: 3 })
    .define(play)
    .seat(0)
    .graveyard(PLAY)
    .battlefield('Mountain', { count: lands })
    .life(40)
    .seat(1)
    .seat(2)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
}

describe('the card is valid', () => {
  test('a flashback cost with an {X}', () => {
    expect(validateCard(play).map((i) => i.message)).toEqual([]);
  });
});

describe('the X of the flashback cost is announced and paid (CR 702.34a, 107.3a, 118.9)', () => {
  test('with five lands, X is at most 2: the flashback cost {X}{R}{R}{R}, not the mana cost', () => {
    const g = board(5);
    g.act(0).cast(PLAY, { alternative: 'flashback' });
    const d = chooseXDecision(g);
    expect(d.min).toBe(0);
    expect(d.max).toBe(2);
  });

  test('X = 2: five lands are tapped, the spell reads X = 2, and the card is exiled', () => {
    const g = board(6);
    g.act(0).cast(PLAY, { alternative: 'flashback', pay: true, x: 2 });
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(
      5,
    );
    g.passAll();
    g.expect.life(0, 42);
    g.expect.zone(PLAY, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('not offered when {R}{R}{R} cannot be paid, whatever X', () => {
    const g = board(2);
    expect(
      getLegalActions(g.state, 0).some(
        (a) => a.kind === 'castSpell' && a.alternative === 'flashback',
      ),
    ).toBe(false);
  });
});
