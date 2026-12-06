// Parsed text is only worth something if the engine runs it as written. These tests import a SYNTHETIC card through the grammar (never through a fixture), define it in an engine scenario
// and play it through applyAction: "Each Vampire creature card you own that isn't on the battlefield has madness. The madness cost is equal to its mana cost." (CR 702.35a, 613.1f, 118.9).
// The line is the real one of Falkenrath Gorger (golden corpus); the name starts with "SYNTHETIC" and no real card's text is claimed. Three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const GORGER = parsed(
  'SYNTHETIC Parsed Gorger',
  'Creature — Vampire Berserker',
  "Each Vampire creature card you own that isn't on the battlefield has madness. The madness cost is equal to its mana cost.",
  { manaCost: '{R}', power: '2', toughness: '1', colors: ['R'] },
);

const BAT = parsed('SYNTHETIC Parsed Vampire', 'Creature — Vampire', '', {
  manaCost: '{1}{B}',
  power: '2',
  toughness: '2',
  colors: ['B'],
});

const BEAR = 'SYNTHETIC Vanilla 2/2';

describe('Falkenrath Gorger through the grammar', () => {
  test('the lowering: a static that gives madness from the mana cost to Vampire creature cards', () => {
    const text = JSON.stringify(GORGER.faces[0]?.abilities);
    expect(text).toContain('"grantKeywordFromManaCost"');
    expect(text).toContain('"madness"');
    expect(text).toContain('"Vampire"');
  });

  function discarded(withGorger: boolean, card: string) {
    const b = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .hand('SYNTHETIC Mind Nibble')
      .battlefield('Swamp')
      .library(...FILLER)
      .seat(1)
      .life(20)
      .define(GORGER)
      .define(BAT)
      .hand(card)
      .battlefield('Swamp', { count: 3 })
      .library(...FILLER);
    const g = (withGorger ? b.battlefield(GORGER.name) : b)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('SYNTHETIC Mind Nibble', { pay: true });
    g.passAll();
    return g;
  }

  test('a Vampire creature card discarded with the Gorger out is exiled, and cast for its mana cost', () => {
    const g = discarded(true, BAT.name);
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    g.expect.zone(BAT.name, 'battlefield', { seat: 1 });
  });

  test('declining puts the card into the graveyard', () => {
    const g = discarded(true, BAT.name);
    g.act(1).decline();
    g.expect.zone(BAT.name, 'graveyard', { seat: 1 });
  });

  test('without the Gorger, the same card goes to the graveyard', () => {
    const g = discarded(false, BAT.name);
    g.expect.zone(BAT.name, 'graveyard', { seat: 1 });
  });

  test('a card that is not a Vampire goes to the graveyard even with the Gorger', () => {
    const g = discarded(true, BEAR);
    g.expect.zone(BEAR, 'graveyard', { seat: 1 });
  });
});
