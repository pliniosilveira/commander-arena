// Dark Matter Manipulator (issue 1101, deck support Emet-Selch): the wording of the REAL card, read through the grammar only (never a fixture), defined in an engine scenario and played
// through applyAction. The names start with "SYNTHETIC"; the Oracle text is that of the golden corpus.
//
// "When this creature enters, mill three cards. / This creature gets +2/+0 for every seven cards in your graveyard." (CR 107.1a, 404.1, 613.4c, 611.3a, 701.17a)
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const MANIPULATOR = parsed(
  'SYNTHETIC Parsed Dark Matter Manipulator',
  'Creature — Human Warlock',
  'When this creature enters, mill three cards.\nThis creature gets +2/+0 for every seven cards in your graveyard.',
  { manaCost: '{B}', colors: ['B'], power: '1', toughness: '2' },
);

const FILLER = Array.from({ length: 20 }, () => 'Island');
const swamps = (n: number) => Array.from({ length: n }, () => 'Swamp');

describe('the card is valid and reads as the Oracle text says', () => {
  test('valid, with +2/+0 for each whole group of seven cards in your graveyard', () => {
    expect(validateCard(MANIPULATOR)).toEqual([]);
    const abilities = MANIPULATOR.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'this' },
        power: expect.objectContaining({ kind: 'times', factor: 2, per: 7 }),
        toughness: 0,
      },
    });
  });

  test('a group size below 2 is refused by the engine', () => {
    const abilities = MANIPULATOR.faces[0]?.abilities ?? [];
    const bad = {
      ...MANIPULATOR,
      faces: [
        {
          ...(MANIPULATOR.faces[0] as NonNullable<(typeof MANIPULATOR.faces)[0]>),
          abilities: abilities.map((a) =>
            a.kind === 'static' &&
            a.static.kind === 'modifyPt' &&
            typeof a.static.power === 'object' &&
            a.static.power.kind === 'times'
              ? { ...a, static: { ...a.static, power: { ...a.static.power, per: 1 } } }
              : a,
          ),
        },
      ],
    };
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});

describe('Dark Matter Manipulator: the power', () => {
  const board = (mine: number, theirs: number) =>
    scenario({ seats: 3 })
      .define(MANIPULATOR)
      .seat(0)
      .library(...FILLER)
      .graveyard(...swamps(mine))
      .battlefield(MANIPULATOR.name)
      .seat(1)
      .library(...FILLER)
      .graveyard(...swamps(theirs))
      .seat(2)
      .library(...FILLER)
      .graveyard(...swamps(theirs))
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('six cards: the printed power; seven: +2; thirteen: still +2; fourteen: +4', () => {
    board(6, 0).expect.pt(MANIPULATOR.name, 1, 2);
    board(7, 0).expect.pt(MANIPULATOR.name, 3, 2);
    board(13, 0).expect.pt(MANIPULATOR.name, 3, 2);
    board(14, 0).expect.pt(MANIPULATOR.name, 5, 2);
  });

  test('only your own graveyard counts, not the opponents’', () => {
    board(0, 14).expect.pt(MANIPULATOR.name, 1, 2);
  });

  test('the enters trigger mills three and the power follows at once', () => {
    const g = scenario({ seats: 3 })
      .define(MANIPULATOR)
      .seat(0)
      .library(...FILLER)
      .graveyard(...swamps(4))
      .hand(MANIPULATOR.name)
      .battlefield('Swamp')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(MANIPULATOR.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.librarySize(0, 17);
    g.expect.pt(MANIPULATOR.name, 3, 2);
    g.expect.invariants();
  });
});
