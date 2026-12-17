// Swallowed by Leviathan (issue 1101, deck support Emet-Selch): the wording of the REAL card, read through the grammar only (never a fixture), defined in an engine scenario and played
// through applyAction. The names start with "SYNTHETIC"; the Oracle text is that of the golden corpus.
//
// "Choose target spell. Surveil 2, then counter the chosen spell unless its controller pays {1} for each card in your graveyard." (CR 115.1, 701.25a surveil, 701.6 counter, 118.12a,
// 608.2c: the cards are counted as the counter instruction comes up, after the surveil.)
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const TEXT =
  'Choose target spell. Surveil 2, then counter the chosen spell unless its controller pays {1} for each card in your graveyard. (To surveil 2, look at the top two cards of your library, then put any number of them into your graveyard and the rest on top of your library in any order.)';

const LEVIATHAN = parsed('SYNTHETIC Parsed Swallowed by Leviathan', 'Instant', TEXT, {
  manaCost: '{2}{U}',
  colors: ['U'],
});

const BEARS = 'Grizzly Bears';
const LIB = Array.from({ length: 10 }, () => 'Island');

describe('the card is valid and reads as the Oracle text says', () => {
  test('one spell target, the surveil, then the counter whose cost counts your graveyard', () => {
    expect(validateCard(LEVIATHAN)).toEqual([]);
    expect(LEVIATHAN.faces[0]?.spell).toEqual({
      targets: [
        { id: 't1', what: { kind: 'object', filter: { zone: 'stack', stackKind: 'spell' } } },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'surveil', count: 2 },
          {
            kind: 'counterUnlessPays',
            objects: { kind: 'target', id: 't1' },
            cost: [],
            genericAmount: { kind: 'countOf', filter: { zone: 'graveyard', controller: 'you' } },
          },
        ],
      },
    });
  });

  test.each([
    TEXT.replace('pays {1} for each', 'pays {2} for each'),
    TEXT.replace('its controller pays', 'that player pays'),
    TEXT.replace('the chosen spell', 'the chosen creature'),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Near',
        manaCost: '{2}{U}',
        typeLine: 'Instant',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('Swallowed by Leviathan in a game', () => {
  /** Seat 1 casts the Bears; seat 0, with `graveyard` cards in its graveyard, answers with the counter. */
  const board = (graveyard: number, forests: number) => {
    const g = scenario({ seats: 3 })
      .define(LEVIATHAN)
      .seat(0)
      .library(...LIB)
      .graveyard(...Array.from({ length: graveyard }, () => 'Swamp'))
      .hand(LEVIATHAN.name)
      .battlefield('Island', { count: 3 })
      .seat(1)
      .library(...LIB)
      .hand(BEARS)
      .battlefield('Forest', { count: forests })
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BEARS, { pay: true });
    g.act(1).pass();
    // Three seats: priority passes in turn order, so seat 2 passes before seat 0 has it (CR 117.3d).
    g.act(2).pass();
    g.act(0).cast(LEVIATHAN.name, { targets: [{ name: BEARS, zone: 'stack' }], pay: true });
    g.passAll();
    return g;
  };

  test('the surveil comes first: both cards milled count, so the controller owes one more each', () => {
    // One card in the graveyard, two more surveilled into it: three owed, and the four Forests less the two for the Bears leave two.
    const g = board(1, 4);
    g.expect.pending('arrangeCards', 0);
    const d = g.state.pending;
    if (d?.kind !== 'arrangeCards') throw new Error('expected the surveil');
    g.choose({ kind: 'arrangeCards', top: [], other: d.cards });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('cards kept on top do not count: two owed, two Forests left, the controller pays and the Bears resolve', () => {
    const g = board(2, 4);
    const d = g.state.pending;
    if (d?.kind !== 'arrangeCards') throw new Error('expected the surveil');
    g.choose({ kind: 'arrangeCards', top: d.cards, other: [] });
    g.expect.pending('confirmOptional', 1);
    const ask = g.state.pending;
    if (ask?.kind !== 'confirmOptional') throw new Error('expected the payment question');
    expect(ask.purpose).toBe('counterUnlessPays');
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('declining the payment counters the spell', () => {
    const g = board(2, 4);
    const d = g.state.pending;
    if (d?.kind !== 'arrangeCards') throw new Error('expected the surveil');
    g.choose({ kind: 'arrangeCards', top: d.cards, other: [] });
    g.act(1).decline();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });
});
