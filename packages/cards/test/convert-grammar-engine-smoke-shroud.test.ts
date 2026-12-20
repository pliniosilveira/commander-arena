// Smoke Shroud (Yuriko deck): "Enchant creature / Enchanted creature gets +1/+1 and has flying. / When a Ninja you control enters, you may return this card from your graveyard to the
// battlefield attached to that creature." Imported through the grammar (never a fixture), defined in an engine scenario and played through applyAction. Card names start with "SYNTHETIC";
// the wording is that of the real card, taken from the golden corpus.
// Rules pinned: CR 113.6b (the ability works from the graveyard), CR 603.2, CR 303.4f and 303.4g (an Aura put onto the battlefield attached to the object the effect names).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 10 }, () => 'Plains');

const SHROUD = parsed(
  'SYNTHETIC Parsed Shroud',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature gets +1/+1 and has flying.\nWhen a Ninja you control enters, you may return this card from your graveyard to the battlefield attached to that creature.',
  { manaCost: '{1}{U}', colors: ['U'] },
);
const NINJA = parsed('SYNTHETIC Parsed Ninja', 'Creature — Human Ninja', '', {
  manaCost: '{1}{B}',
  colors: ['B'],
  power: '2',
  toughness: '2',
});

describe('Smoke Shroud: the grammar reads a return from the graveyard attached to the creature that entered', () => {
  test('a triggered ability that works from the graveyard, attached to the trigger subject', () => {
    const trigger = SHROUD.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      kind: 'triggered',
      functionsIn: 'graveyard',
      optional: true,
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'this' },
        to: 'battlefield',
        attachTo: { kind: 'triggerSubject' },
      },
    });
  });

  test('a Ninja enters: the Aura comes back on it, a 3/3 flyer, in a game of three', () => {
    const g = scenario({ seats: 3 })
      .define(SHROUD)
      .define(NINJA)
      .seat(0)
      .library(...FILLER)
      .hand(NINJA.name)
      .graveyard(SHROUD.name)
      .battlefield('Swamp', { count: 2 })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(NINJA.name, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    g.expect.zone(SHROUD.name, 'battlefield', { seat: 0 });
    g.expect.pt(NINJA.name, 3, 3);
    g.expect.derived(NINJA.name, { keywords: ['flying'] });
  });
});
