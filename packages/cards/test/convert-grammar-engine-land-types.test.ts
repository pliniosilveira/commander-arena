// The Tricky Terrain deck (issue 117), land types and type-changing effects: the REAL Oracle text of Yavimaya, Cradle of Growth, Dryad of the Ilysian Grove, Planar
// Nexus and Omo, Queen of Vesuva (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and played through
// applyAction. Pins: CR 205.3i (land types), CR 305.6 and 305.7 (a land with a basic land type has its mana ability; a type added in addition keeps the rest),
// CR 613.1d (layer 4), CR 205.1b ("in addition to its other types"), CR 613.7a (timestamp of the source). The CR text itself was not available to check.
import { readFileSync } from 'node:fs';
import {
  type CardDefinition,
  CREATURE_TYPES,
  LAND_TYPES,
  validateCard,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BASIC = ['Forest', 'Island', 'Mountain', 'Plains', 'Swamp'];
const NONBASIC = LAND_TYPES.filter((t) => !BASIC.includes(t));
const FILLER = Array.from({ length: 12 }, () => 'Island');

describe('Yavimaya, Cradle of Growth: "Each land is a Forest in addition to its other land types."', () => {
  const yavimaya = real('Yavimaya, Cradle of Growth');
  const start = () =>
    scenario()
      .define(yavimaya)
      .seat(0)
      .battlefield(yavimaya.name)
      .battlefield('Mountain', { label: 'mine' })
      .library(...FILLER)
      .seat(1)
      .battlefield('Plains', { label: 'theirs' })
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('the card is valid', () => {
    expect(validateCard(yavimaya)).toEqual([]);
  });

  test('every land, whoever controls it, is a Forest as well, and keeps its own types', () => {
    const g = start();
    g.expect.derived('mine', { types: ['land'], subtypes: ['Mountain', 'Forest'] });
    g.expect.derived('theirs', { types: ['land'], subtypes: ['Plains', 'Forest'] });
    g.expect.derived(yavimaya.name, { types: ['land'], subtypes: ['Forest'] });
  });

  test('a Mountain with the Forest type taps for {R} (its own ability) or for {G} (the Forest one, CR 305.6)', () => {
    const g = start();
    g.act(0).tapForMana('mine', { ability: 1 });
    g.expect.pool(0, 'G');
    const h = start();
    h.act(0).tapForMana('mine', { ability: 0 });
    h.expect.pool(0, 'R');
    h.expect.invariants();
  });

  test('the lands are Forests only while the permanent is on the battlefield (CR 611.3a)', () => {
    const g = scenario()
      .define(yavimaya)
      .seat(0)
      .graveyard(yavimaya.name)
      .battlefield('Mountain', { label: 'mine' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.expect.derived('mine', { types: ['land'], subtypes: ['Mountain'] });
  });
});

describe('Dryad of the Ilysian Grove: "Lands you control are every basic land type in addition to their other types."', () => {
  const dryad = real('Dryad of the Ilysian Grove');
  const start = () =>
    scenario()
      .define(dryad)
      .seat(0)
      .battlefield(dryad.name)
      .battlefield('Mountain', { label: 'mine' })
      .library(...FILLER)
      .seat(1)
      .battlefield('Plains', { label: 'theirs' })
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('the card is valid', () => {
    expect(validateCard(dryad)).toEqual([]);
  });

  test('the lands of the controller have all five basic land types and keep their own; the opponent does not', () => {
    const g = start();
    g.expect.derived('mine', { types: ['land'], subtypes: BASIC });
    g.expect.derived('theirs', { types: ['land'], subtypes: ['Plains'] });
    // The Dryad itself is an enchantment creature, not a land.
    g.expect.derived(dryad.name, {
      types: ['enchantment', 'creature'],
      subtypes: ['Nymph', 'Dryad'],
    });
  });

  test('a land taps for each color of the basic land types it has (CR 305.6)', () => {
    for (const [ability, color] of [
      [0, 'R'],
      [1, 'W'],
      [2, 'U'],
      [3, 'B'],
      [4, 'G'],
    ] as const) {
      const g = start();
      g.act(0).tapForMana('mine', { ability });
      g.expect.pool(0, color);
    }
  });
});

describe('Planar Nexus: "~ is every nonbasic land type."', () => {
  const nexus = real('Planar Nexus');
  const start = () =>
    scenario()
      .define(nexus)
      .seat(0)
      .battlefield(nexus.name)
      .battlefield('Mountain', { label: 'mine' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('the card is valid', () => {
    expect(validateCard(nexus)).toEqual([]);
  });

  test('it has every land type of the rules that is not basic, and no basic land type', () => {
    const g = start();
    expect(NONBASIC).toEqual(expect.arrayContaining(['Cave', 'Desert', 'Gate', 'Urza’s']));
    expect(NONBASIC.some((t) => BASIC.includes(t))).toBe(false);
    g.expect.derived(nexus.name, { types: ['land'], subtypes: NONBASIC });
    // Only itself.
    g.expect.derived('mine', { types: ['land'], subtypes: ['Mountain'] });
  });

  test('it still has its own mana abilities, and a nonbasic land type adds none', () => {
    const g = start();
    g.act(0).tapForMana(nexus.name);
    g.expect.pool(0, 'C');
  });
});

describe('Omo, Queen of Vesuva: the everything counter', () => {
  const omo = real('Omo, Queen of Vesuva');
  const start = () =>
    scenario()
      .define(omo)
      .seat(0)
      .battlefield(omo.name)
      .battlefield('Mountain', { label: 'marked', counters: { everything: 1 } })
      .battlefield('Swamp', { label: 'plain' })
      .battlefield('Grizzly Bears', { label: 'bear', counters: { everything: 1 } })
      .battlefield('Grizzly Bears', { label: 'unmarked' })
      .library(...FILLER)
      .seat(1)
      .battlefield('Plains', { label: 'theirs', counters: { everything: 1 } })
      .battlefield('Grizzly Bears', { label: 'theirbear', counters: { everything: 1 } })
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('the card is valid', () => {
    expect(validateCard(omo)).toEqual([]);
  });

  test('a land with an everything counter is every land type, whoever controls it, and keeps its own types', () => {
    const g = start();
    g.expect.derived('marked', {
      types: ['land'],
      subtypes: [...new Set(['Mountain', ...LAND_TYPES])],
    });
    g.expect.derived('theirs', { types: ['land'], subtypes: [...LAND_TYPES] });
    g.expect.derived('plain', { types: ['land'], subtypes: ['Swamp'] });
  });

  test('that land taps for the color of every basic land type it has (CR 305.6)', () => {
    // The Mountain's own ability first, then the abilities of the types it gained, in the order of the land type table: Forest, Island, Plains, Swamp.
    for (const [ability, color] of [
      [0, 'R'],
      [1, 'G'],
      [2, 'U'],
      [3, 'W'],
      [4, 'B'],
    ] as const) {
      const g = start();
      g.act(0).tapForMana('marked', { ability });
      g.expect.pool(0, color);
    }
  });

  test('a nonland creature with an everything counter is every creature type, and only it', () => {
    const g = start();
    g.expect.derived('bear', { types: ['creature'], subtypes: [...CREATURE_TYPES] });
    g.expect.derived('unmarked', { types: ['creature'], subtypes: ['Bear'] });
    g.expect.derived('theirbear', { types: ['creature'], subtypes: [...CREATURE_TYPES] });
  });

  test('the counter is read as it is: with none, the land is a plain land again', () => {
    const g = scenario()
      .define(omo)
      .seat(0)
      .battlefield(omo.name)
      .battlefield('Mountain', { label: 'bare' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.expect.derived('bare', { types: ['land'], subtypes: ['Mountain'] });
  });
});

describe('Wonderscape Sage: "{T}, Return a land you control to its owner\'s hand: Draw a card. Then discard a card unless that land had a nonbasic land type."', () => {
  const sage = real('Wonderscape Sage');
  const nexus = real('Planar Nexus');
  const omo = real('Omo, Queen of Vesuva');
  const start = (battlefield: readonly [string, Record<string, unknown>?][]) => {
    let b = scenario().define(sage).define(nexus).define(omo).seat(0).battlefield(sage.name);
    for (const [name, options] of battlefield) b = b.battlefield(name, options);
    return b
      .hand('Grizzly Bears')
      .library('Forest', 'Island', 'Island')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
  };

  test('the card is valid', () => {
    expect(validateCard(sage)).toEqual([]);
  });

  test('a basic land returned: the card is drawn and a card must be discarded', () => {
    const g = start([['Mountain', { label: 'land' }]]);
    g.act(0).activate(sage.name, { ability: 1 });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.expect.zone('Mountain', 'hand', { seat: 0 });
    g.act(0).chooseCards('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a land with a nonbasic land type returned (Planar Nexus): the card is drawn and nothing is discarded', () => {
    const g = start([[nexus.name]]);
    g.act(0).activate(sage.name, { ability: 1 });
    g.passAll();
    g.expect.pending('priority', 0);
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.zone(nexus.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('the land types are read as the land last was on the battlefield, not the card it became (CR 113.7a)', () => {
    // A Forest with an everything counter, by Omo, is every land type there; in the hand it is a plain Forest card.
    const g = start([[omo.name], ['Forest', { label: 'land', counters: { everything: 1 } }]]);
    g.act(0).activate(sage.name, { ability: 1 });
    g.passAll();
    g.expect.pending('priority', 0);
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('without Omo the same Forest has no nonbasic land type: a card is discarded', () => {
    const g = start([['Forest', { label: 'land', counters: { everything: 1 } }]]);
    g.act(0).activate(sage.name, { ability: 1 });
    g.passAll();
    g.expect.pending('chooseCards', 0);
  });
});

describe('March from Velis Vel: "Choose a nonbasic land type. Each land you control of that type becomes a copy of target creature you control until end of turn and gains haste until end of turn."', () => {
  const march = real('March from Velis Vel');
  const nexus = real('Planar Nexus');
  const BEAR = 'Grizzly Bears';
  const start = () =>
    scenario()
      .define(march)
      .define(nexus)
      .seat(0)
      .hand(march.name)
      .battlefield('Island', 'Island', 'Island')
      .battlefield(BEAR)
      .battlefield(nexus.name, { label: 'mine' })
      .battlefield('Forest', { label: 'forest' })
      .library(...FILLER)
      .seat(1)
      .battlefield(nexus.name, { label: 'theirs' })
      .library(...FILLER)
      .at('precombatMain')
      .build();
  const choose = (g: ReturnType<typeof start>, type: string) => {
    g.act(0).cast(march.name, { targets: [BEAR], pay: true });
    g.passAll();
    g.act(0).chooseOption(type);
  };

  test('the card is valid', () => {
    expect(validateCard(march)).toEqual([]);
  });

  test('the choice lists the land types that are not basic, and only them', () => {
    const g = start();
    g.act(0).cast(march.name, { targets: [BEAR], pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error(`expected chooseOption, got ${d?.kind}`);
    expect(d.purpose).toBe('creatureType');
    expect([...d.options].sort()).toEqual([...NONBASIC].sort());
  });

  test("your land of the type becomes the creature; a land of another type and the opponent's land do not", () => {
    const g = start();
    choose(g, 'Cave');
    g.expect.derived('mine', { types: ['creature'], subtypes: ['Bear'], keywords: ['haste'] });
    g.expect.pt('mine', 2, 2);
    g.expect.derived('forest', { types: ['land'], subtypes: ['Forest'] });
    g.expect.derived('theirs', { types: ['land'] });
    g.expect.invariants();
  });

  test('the copy ends with the turn', () => {
    const g = start();
    choose(g, 'Cave');
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived('mine', { types: ['land'] });
  });
});
