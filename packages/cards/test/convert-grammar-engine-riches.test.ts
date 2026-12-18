// Riches (Rags // Riches, Yuriko deck): "Each opponent chooses a creature they control. You gain control of those creatures." Imported through the grammar (never a fixture), defined in an
// engine scenario and played through applyAction. The card name starts with "SYNTHETIC"; the wording is that of the real card, taken from the golden corpus.
// Rules pinned: CR 101.4 and 608.2d (each opponent in turn order chooses one of their own creatures, not a target), CR 613.1b and 611.2a (control for good).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const SERRA = 'Serra Angel';
const FILLER = Array.from({ length: 10 }, () => 'Plains');

const RICHES = parsed(
  'SYNTHETIC Parsed Riches',
  'Sorcery',
  'Each opponent chooses a creature they control. You gain control of those creatures.',
  { manaCost: '{5}{U}{U}', colors: ['U'] },
);

describe('Riches: the grammar reads a choice of each opponent and the control change', () => {
  test('a forced choice of one creature by each opponent among their own, then control with no duration', () => {
    expect(RICHES.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'chooseObjects',
          id: 'opponentsChose',
          filter: { zone: 'battlefield', types: ['creature'] },
          count: 1,
          exactly: true,
          perOpponent: true,
          byChoosingPlayer: true,
        },
        {
          kind: 'gainControl',
          objects: { kind: 'chosen', id: 'opponentsChose' },
          duration: 'permanent',
        },
      ],
    });
  });

  test('three seats: each opponent gives up the creature they choose', () => {
    const g = scenario({ seats: 3 })
      .define(RICHES)
      .seat(0)
      .library(...FILLER)
      .hand(RICHES.name)
      .battlefield('Island', { count: 7 })
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS, SPIDER)
      .seat(2)
      .library(...FILLER)
      .battlefield(SERRA)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(RICHES.name, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents(BEARS);
    g.expect.pending('choosePermanent', 2);
    g.act(2).choosePermanents(SERRA);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(SERRA, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
  });
});
