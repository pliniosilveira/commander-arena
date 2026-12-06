// Parsed text is only worth something if the engine runs it as written. These tests import a SYNTHETIC card through the grammar (never through a fixture), define it in an engine
// scenario and play it through applyAction: "Madness—{2}{B}, Pay 8 life." (CR 702.35a, 118.9, 119.4: the life is part of the madness cost, paid as the card is cast from exile) and "When
// ~ enters, each opponent sacrifices a creature with the greatest power among creatures they control. You gain life equal to the greatest power among creatures sacrificed this way."
// (CR 701.21a, 608.2h, 113.7a). The lines are the real ones of Shadowgrange Archfiend (golden corpus); the name starts with "SYNTHETIC" and no real card's text is claimed. Three seats: every
// opponent sacrifices, and the life is the greatest power among all of the creatures sacrificed.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const FIEND = parsed(
  'SYNTHETIC Parsed Archfiend',
  'Creature — Demon',
  'When ~ enters, each opponent sacrifices a creature with the greatest power among creatures they control. You gain life equal to the greatest power among creatures sacrificed this way.\nMadness—{2}{B}, Pay 8 life.',
  { manaCost: '{4}{B}{B}', power: '5', toughness: '4', colors: ['B'] },
);

const BIG = 'SYNTHETIC Vanilla 5/5';
const MID = 'SYNTHETIC Vanilla 3/3';
const SMALL = 'SYNTHETIC Vanilla 2/2';

describe('Shadowgrange Archfiend through the grammar', () => {
  test('the lowering: a madness cost of mana and life, and a life gain that reads the sacrificed creatures', () => {
    const face = FIEND.faces[0];
    expect(face?.alternativeCosts).toEqual([
      {
        kind: 'madness',
        cost: [
          { kind: 'mana', symbols: ['2', 'B'] },
          { kind: 'payLife', amount: 8 },
        ],
      },
    ]);
    const trigger = JSON.stringify(face?.abilities);
    expect(trigger).toContain('"greatestAmongSacrificed"');
    expect(trigger).toContain('"greatest":"power"');
  });

  test('cast from the hand: each opponent sacrifices their greatest-power creature, and the life is the greatest power sacrificed', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(10)
      .define(FIEND)
      .hand(FIEND.name)
      .battlefield('Swamp', { count: 6 })
      .seat(1)
      .life(20)
      .battlefield(SMALL, { label: 'small1' })
      .battlefield(BIG, { label: 'big1' })
      .seat(2)
      .life(20)
      .battlefield(MID, { label: 'mid2' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(FIEND.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BIG, 'graveyard', { seat: 1 });
    g.expect.zone(SMALL, 'battlefield', { seat: 1 });
    g.expect.zone(MID, 'graveyard', { seat: 2 });
    g.expect.life(0, 15);
  });

  test('nothing sacrificed (no opponent has a creature): the life is 0', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(10)
      .define(FIEND)
      .hand(FIEND.name)
      .battlefield('Swamp', { count: 6 })
      .seat(1)
      .life(20)
      .seat(2)
      .life(20)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(FIEND.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.life(0, 10);
  });

  function discarded(life: number) {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .hand('SYNTHETIC Mind Nibble')
      .battlefield('Swamp')
      .battlefield(MID, { label: 'mid0' })
      .library(...FILLER)
      .seat(1)
      .life(life)
      .define(FIEND)
      .hand(FIEND.name)
      .battlefield('Swamp', { count: 3 })
      .library(...FILLER)
      .seat(2)
      .life(20)
      .battlefield(BIG, { label: 'big2' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('SYNTHETIC Mind Nibble', { pay: true });
    g.passAll();
    return g;
  }

  test('discarded: the owner is asked, and casting it for the madness cost pays the mana and 8 life', () => {
    const g = discarded(20);
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.act(1).payAuto();
    g.expect.life(1, 12);
    g.passAll();
    g.expect.zone(FIEND.name, 'battlefield', { seat: 1 });
    // Its enters ability: seats 0 and 2 sacrifice; the greatest power is 5 (seat 2's), gained by seat 1.
    g.passAll();
    g.expect.zone(BIG, 'graveyard', { seat: 2 });
    g.expect.zone(MID, 'graveyard', { seat: 0 });
    g.expect.life(1, 17);
  });

  test('with less life than the madness cost asks, the card cannot be cast: it goes to the graveyard (CR 119.4)', () => {
    const g = discarded(7);
    g.expect.zone(FIEND.name, 'graveyard', { seat: 1 });
    g.expect.life(1, 7);
  });
});
