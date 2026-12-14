// Three Dog, Galaxy News DJ: "Whenever you attack, you may pay {2} and sacrifice an Aura attached to ~. When you sacrifice an Aura this way, for each other attacking creature you control,
// create a token that's a copy of that Aura attached to that creature." (CR 603.12 reflexive triggered abilities, 701.21a sacrifice, 707.2 copiable values, 111.4 tokens, 303.4f and 303.4g
// an Aura that enters not cast is attached as it enters and cannot enter attached to what it cannot enchant, 113.7a last known information). The wording is the real one under a SYNTHETIC name.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const DOG = parsed(
  'SYNTHETIC Dog',
  'Legendary Creature — Human Performer',
  "Whenever you attack, you may pay {2} and sacrifice an Aura attached to ~. When you sacrifice an Aura this way, for each other attacking creature you control, create a token that's a copy of that Aura attached to that creature.",
  { manaCost: '{2}{W}', power: '2', toughness: '2', colors: ['W'] },
);
const AURA = parsed(
  'SYNTHETIC Blessing',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature gets +1/+1.',
  {
    manaCost: '{1}{W}',
  },
);
const LIBRARY = ['Island', 'Island', 'Island'] as const;

const board = () =>
  scenario()
    .define(DOG)
    .define(AURA)
    .seat(0)
    .life(20)
    .library(...LIBRARY)
    .battlefield(DOG.name, 'Grizzly Bears', 'Forest', 'Forest')
    .battlefield(AURA.name, { attachedTo: DOG.name })
    .seat(1)
    .life(20)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('the parsed card', () => {
  test('is valid', () => {
    expect(validateCard(DOG)).toEqual([]);
  });
});

describe('the sentence is read only after an Aura was sacrificed', () => {
  test('without the sacrifice the copy has no Aura to copy: the card is unsupported', () => {
    const imported = importCard(
      syntheticCard({
        name: 'SYNTHETIC Dog No Sacrifice',
        manaCost: '{2}{W}',
        typeLine: 'Creature — Human',
        oracleText:
          "Whenever you attack, you may pay {2}. When you do, for each other attacking creature you control, create a token that's a copy of that Aura attached to that creature.",
        power: '2',
        toughness: '2',
      }),
      undefined,
      NO_OVERRIDES,
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('Three Dog (CR 603.12, 707.2, 303.4f)', () => {
  test('paying and sacrificing the Aura copies it onto each other attacking creature', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: DOG.name, target: { player: 1 } },
      { attacker: 'Grizzly Bears', target: { player: 1 } },
    ]);
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    // The original Aura was sacrificed; one token copy is attached to the Bears and none to the Dog.
    const auras = g.find({ name: AURA.name, zone: 'battlefield', seat: 0 });
    expect(auras).toHaveLength(1);
    expect(auras[0]?.card).toBeNull();
    g.expect.pt('Grizzly Bears', 3, 3);
    g.expect.pt(DOG.name, 2, 2);
    g.expect.invariants();
  });

  test('declining the payment leaves the Aura where it is', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: DOG.name, target: { player: 1 } },
      { attacker: 'Grizzly Bears', target: { player: 1 } },
    ]);
    g.passAll();
    g.act(0).decline();
    g.expect.pt(DOG.name, 3, 3);
    g.expect.pt('Grizzly Bears', 2, 2);
  });

  test('a creature that is not attacking gets no copy', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: DOG.name, target: { player: 1 } }]);
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    g.expect.pt('Grizzly Bears', 2, 2);
    expect(g.find({ name: AURA.name, zone: 'battlefield', seat: 0 })).toHaveLength(0);
  });
});
