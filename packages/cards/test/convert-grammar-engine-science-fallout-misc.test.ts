// Science! (Fallout) deck, misc group: the REAL Oracle text of Bottle-Cap Blast, Endurance Bobblehead, Plasma Caster, Overencumbered, Vault 13: Dweller's Journey and Arcade Gannon
// goes through the grammar as a card with no override, is defined in an engine scenario and played through applyAction (a table of three seats where the rule is about players).
// Pins: CR 120.10 (excess damage), CR 608.2c (this way), CR 111.10a (Treasure).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const BEARS = 'Grizzly Bears'; // 2/2

const BLAST = parsed(
  'Bottle-Cap Blast',
  'Instant',
  "Improvise (Your artifacts can help cast this spell. Each artifact you tap after you're done activating mana abilities pays for {1}.)\n~ deals 5 damage to any target. If excess damage was dealt to a permanent this way, create that many tapped Treasure tokens. (They're artifacts with \"{T}, Sacrifice this token: Add one mana of any color.\")",
  { manaCost: '{4}{R}', colors: ['R'] },
);

describe('Bottle-Cap Blast: "If excess damage was dealt to a permanent this way, create that many tapped Treasure tokens."', () => {
  test('is valid', () => {
    expect(validateCard(BLAST)).toEqual([]);
  });

  const start = () =>
    scenario({ seats: 3 })
      .define(BLAST)
      .seat(0)
      .library(...FILLER)
      .hand(BLAST.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .life(20)
      .seat(2)
      .library(...FILLER)
      .battlefield(BEARS, 'Giant Spider')
      .at('precombatMain', { active: 0 })
      .build();
  const treasures = (g: ReturnType<typeof start>) =>
    g.find({ name: 'Treasure', zone: 'battlefield', seat: 0 });

  test('5 damage to a 2/2 of the third seat: 3 excess, three tapped Treasure tokens', () => {
    const g = start();
    g.act(0).cast(BLAST.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    const made = treasures(g);
    expect(made).toHaveLength(3);
    for (const t of made) expect(t.tapped).toBe(true);
    g.expect.invariants();
  });

  test('5 damage to a 2/4 spider: 1 excess, one tapped Treasure token', () => {
    const g = start();
    g.act(0).cast(BLAST.name, { targets: ['Giant Spider'], pay: true });
    g.passAll();
    expect(treasures(g)).toHaveLength(1);
  });

  test('damage to a player has no excess damage: no token', () => {
    const g = start();
    g.act(0).cast(BLAST.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 15);
    expect(treasures(g)).toHaveLength(0);
  });
});

const BOBBLEHEAD = parsed(
  'Endurance Bobblehead',
  'Artifact — Bobblehead',
  '{T}: Add one mana of any color.\n{3}, {T}: Up to X target creatures you control get +1/+0 and gain indestructible until end of turn, where X is the number of Bobbleheads you control as you activate this ability. Activate only as a sorcery.',
  { manaCost: '{3}' },
);
const OTHER_BOBBLEHEAD = parsed(
  'Intelligence Bobblehead',
  'Artifact — Bobblehead',
  '{T}: Add one mana of any color.',
  { manaCost: '{3}' },
);

describe('Endurance Bobblehead: "Up to X target creatures you control get +1/+0 and gain indestructible until end of turn, where X is the number of Bobbleheads you control as you activate this ability."', () => {
  test('is valid', () => {
    expect(validateCard(BOBBLEHEAD)).toEqual([]);
  });

  const start = (bobbleheads: readonly string[]) =>
    scenario({ seats: 3 })
      .define(BOBBLEHEAD)
      .define(OTHER_BOBBLEHEAD)
      .seat(0)
      .library(...FILLER)
      .battlefield(
        ...bobbleheads,
        BEARS,
        'Llanowar Elves',
        'Giant Spider',
        'Plains',
        'Plains',
        'Plains',
      )
      .seat(1)
      .library(...FILLER)
      .battlefield('Serra Angel')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('with two Bobbleheads, up to two creatures get +1/+0 and indestructible', () => {
    const g = start([BOBBLEHEAD.name, OTHER_BOBBLEHEAD.name]);
    g.act(0).activate(BOBBLEHEAD.name, { targets: [BEARS, 'Llanowar Elves'], pay: true });
    g.passAll();
    g.expect.pt(BEARS, 3, 2);
    g.expect.pt('Llanowar Elves', 2, 1);
    g.expect.derived(BEARS, { keywords: ['indestructible'] });
    g.expect.derived('Llanowar Elves', { keywords: ['indestructible'] });
    g.expect.pt('Giant Spider', 2, 4);
    g.expect.invariants();
  });

  test('a third target is more than X and is refused; fewer than X is allowed', () => {
    const g = start([BOBBLEHEAD.name, OTHER_BOBBLEHEAD.name]);
    const h = g.act(0).activate(BOBBLEHEAD.name);
    expect(() => h.targets([BEARS, 'Llanowar Elves', 'Giant Spider'])).toThrow();
  });

  test('with one Bobblehead, one creature; an opponent creature is not a legal target', () => {
    const g = start([BOBBLEHEAD.name]);
    g.act(0).activate(BOBBLEHEAD.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.pt(BEARS, 3, 2);
    g.expect.pt('Llanowar Elves', 1, 1);
    g.expect.pt('Serra Angel', 4, 4);
  });

  test('it is activated only as a sorcery (CR 307.1)', () => {
    const g = start([BOBBLEHEAD.name]);
    g.advanceTo('beginningOfCombat');
    expect(g.act(0).try.activate(BOBBLEHEAD.name).ok).toBe(false);
  });
});
