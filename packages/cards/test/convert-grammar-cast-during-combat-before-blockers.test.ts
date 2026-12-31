// "Cast ~ only during combat before blockers are declared." (Panic, Winter's Chill, Gorilla War Cry, Blaze of Glory, Disharmony; CR 101.2, 506.1, 509.1, 601.3): the spell can be cast in the
// beginning of combat step and the declare attackers step, not in a main phase and not once blockers are declared. A SYNTHETIC instant with the real wording, played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { read, readAll } from './parser-p5-helpers';

const TEXT = 'Cast ~ only during combat before blockers are declared.';
const SPELL = parsed(
  'SYNTHETIC Early Combat Trick',
  'Instant',
  `${TEXT}\nTarget creature gets +2/+2 until end of turn.`,
  { manaCost: '{R}', colors: ['R'] },
);

describe('the cast restriction', () => {
  test('is the negation of the beginning of combat and declare attackers steps', () => {
    const { abilities, unparsed } = readAll(TEXT, 'instant');
    expect(unparsed).toEqual([]);
    expect(abilities).toEqual([
      {
        kind: 'static',
        static: { kind: 'cantCastThis' },
        condition: {
          kind: 'not',
          term: {
            kind: 'or',
            terms: [
              { kind: 'duringStep', step: 'beginningOfCombat' },
              { kind: 'duringStep', step: 'declareAttackers' },
            ],
          },
        },
      },
    ]);
  });

  test.each([
    'Cast ~ only during combat before blockers are declared',
    "Cast ~ only during combat before blockers are declared on an opponent's turn.",
    'Cast ~ only during combat before attackers are declared.',
    'Cast ~ only before blockers are declared.',
  ])('%s stays unread', (text) => {
    expect(read(text, 'instant').unparsed.length, text).toBeGreaterThan(0);
  });
});

describe('in a game', () => {
  const board = () =>
    scenario()
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .battlefield('Mountain', { count: 2 })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .seat(1)
      .battlefield('Grizzly Bears', { label: 'theirs' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const canCast = (g: ReturnType<typeof board>) => g.act(0).try.cast(SPELL.name).ok;

  test('not in the main phase', () => {
    expect(canCast(board())).toBe(false);
  });

  test('in the beginning of combat step', () => {
    const g = board();
    g.advanceTo('beginningOfCombat');
    expect(canCast(g)).toBe(true);
  });

  test('in the declare attackers step', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
    expect(canCast(g)).toBe(true);
  });

  test('not once blockers are declared', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    expect(canCast(g)).toBe(false);
  });
});
