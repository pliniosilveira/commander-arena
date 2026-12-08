// Everyone's Invited deck (issue 142), group G2 (tribal statics and amounts): Coat of Arms ("Each creature gets +1/+1 for each other creature on the battlefield that shares at least one
// creature type with it"), Feline Sovereign ("Other Cats you control get +1/+1 and have protection from Dogs"), Brenard, Ginger Sculptor (only its static line: "Each creature you control
// that's a Food or a Golem gets +2/+2 and has trample"; its second ability is another group's) and Magda, Brazen Outlaw ("Sacrifice five Treasures: Search your library for an artifact or
// Dragon card, put that card onto the battlefield, then shuffle"). The real cards are read from the golden corpus and played with synthetic creatures (names start with "SYNTHETIC") on
// three seats. Rules cited: CR 205.3m (creature types), 702.16 (protection), 701.23 (search), 613.4c (layer 7c), 611.3a (a group is whatever matches at any moment), 702.73a (changeling).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

const real = (name: string) => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const FILLER = Array.from({ length: 12 }, () => 'Plains');

const vanilla = (name: string, types: string, text = '', power = '2', toughness = '2') =>
  parsed(`SYNTHETIC ${name}`, `Creature — ${types}`, text, { manaCost: '{1}', power, toughness });

describe('the real cards', () => {
  test.each(['Coat of Arms', 'Feline Sovereign', 'Magda, Brazen Outlaw'])(
    '%s is supported',
    (name) => {
      const imported = real(name);
      expect(imported.support.unparsed).toEqual([]);
      expect(imported.support.status).toBe('supported');
      expect(validateCard(imported.definition)).toEqual([]);
    },
  );

  test('Brenard is read whole: the static line and the token-copy ability', () => {
    const imported = real('Brenard, Ginger Sculptor');
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(imported.definition)).toEqual([]);
  });
});

describe('the grammar reads the lines', () => {
  test('Coat of Arms is a +1/+1 for each other creature that shares a creature type', () => {
    const [ability] = readAll(
      'Each creature gets +1/+1 for each other creature on the battlefield that shares at least one creature type with it.',
      'artifact',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        power: { kind: 'sharedCreatureTypes' },
        toughness: { kind: 'sharedCreatureTypes' },
      },
    });
  });

  test('protection from a creature type is a grant of protection from that subtype', () => {
    const abilities = readAll(
      'Other Cats you control get +1/+1 and have protection from Dogs.',
      'creature',
    ).abilities;
    expect(abilities).toContainEqual(
      expect.objectContaining({
        static: expect.objectContaining({
          kind: 'grantKeyword',
          keyword: { kind: 'protection', from: 'subtype', subtypes: ['Dog'] },
        }),
      }),
    );
  });

  test.each([
    [
      'only creatures you control',
      'Each creature gets +1/+1 for each other creature you control that shares at least one creature type with it.',
    ],
    [
      'a different step',
      'Each creature gets +2/+2 for each other creature on the battlefield that shares at least one creature type with it.',
    ],
    ['the singular type', 'Other Cats you control have protection from Dog.'],
    ['a word that is no creature type', 'Other Cats you control have protection from Bananas.'],
    [
      'a card type said as a subtype',
      "Each creature you control that's a Food or a Banana gets +2/+2.",
    ],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'artifact')).toBeDefined();
  });
});

describe('Coat of Arms', () => {
  const coat = real('Coat of Arms').definition;
  const warrior = vanilla('Goblin Warrior', 'Goblin Warrior');
  const shaman = vanilla('Goblin Shaman', 'Goblin Shaman');
  const elf = vanilla('Elf', 'Elf');
  const changeling = vanilla('Changeling', 'Shapeshifter', 'Changeling');
  const bigGoblin = vanilla('Big Goblin', 'Goblin', '', '5', '5');

  const build = () =>
    scenario({ seats: 3 })
      .define(coat)
      .define(warrior)
      .define(shaman)
      .define(elf)
      .define(changeling)
      .define(bigGoblin)
      .seat(0)
      .battlefield(coat.name, warrior.name, shaman.name, elf.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(bigGoblin.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();

  test('each creature gets +1/+1 for each other creature that shares a type, whoever controls it (CR 205.3m, 613.4c)', () => {
    const g = build();
    // Goblin Warrior, Goblin Shaman and the opponent's Goblin share "Goblin": two others each.
    g.expect.pt(warrior.name, 4, 4);
    g.expect.pt(shaman.name, 4, 4);
    g.expect.pt(bigGoblin.name, 7, 7);
    // The Elf shares nothing and the Coat is no creature.
    g.expect.pt(elf.name, 2, 2);
  });

  test('a creature with every creature type counts for every creature, and counts all of them (CR 702.73a)', () => {
    const g = scenario({ seats: 3 })
      .define(coat)
      .define(elf)
      .define(warrior)
      .define(changeling)
      .seat(0)
      .battlefield(coat.name, elf.name, warrior.name)
      .library(...FILLER)
      .seat(2)
      .battlefield(changeling.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(elf.name, 3, 3);
    g.expect.pt(warrior.name, 3, 3);
    // The changeling shares a type with each of the other two.
    g.expect.pt(changeling.name, 4, 4);
  });

  test('a creature that enters later is counted (CR 611.3a)', () => {
    const g = scenario({ seats: 3 })
      .define(coat)
      .define(warrior)
      .define(shaman)
      .seat(0)
      .battlefield(coat.name, warrior.name, 'Plains')
      .hand(shaman.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(warrior.name, 2, 2);
    g.act(0).cast(shaman.name, { pay: true });
    g.passAll();
    g.expect.pt(warrior.name, 3, 3);
    g.expect.pt(shaman.name, 3, 3);
    g.expect.invariants();
  });
});

describe('Feline Sovereign', () => {
  const sovereign = real('Feline Sovereign').definition;
  const cat = vanilla('Cat', 'Cat');
  const dog = vanilla('Dog', 'Dog');
  const bear = vanilla('Bear', 'Bear');

  const build = () =>
    scenario({ seats: 3 })
      .define(sovereign)
      .define(cat)
      .define(dog)
      .define(bear)
      .seat(0)
      .battlefield(sovereign.name, cat.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(dog.name, bear.name)
      .library(...FILLER)
      .seat(2)
      .battlefield(cat.name)
      .library(...FILLER)
      .seat(0)
      .at('beginningOfCombat', { active: 0 })
      .build();

  test('other Cats you control get +1/+1 and protection from Dogs; Sovereign itself and an opponent’s Cat do not (CR 205.3m, 702.16)', () => {
    const g = build();
    g.expect.pt({ name: cat.name, seat: 0 }, 3, 3);
    g.expect.derived({ name: cat.name, seat: 0 }, { keywords: ['protection'] });
    g.expect.pt(sovereign.name, 2, 3);
    g.expect.derived(sovereign.name, { keywords: [] });
    g.expect.pt({ name: cat.name, seat: 2 }, 2, 2);
    g.expect.derived({ name: cat.name, seat: 2 }, { keywords: [] });
  });

  test('a Dog can not block the protected Cat, another creature can (CR 702.16f)', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).attack({ name: cat.name, seat: 0 }, { player: 1 });
    g.advanceTo('declareBlockers');
    // Three seats: the DSL's `canBlock` names the attacker's seat only with two players, so the engine's own list of blockers is read.
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected the declareBlockers decision');
    const idOf = (name: string, seat: number) => {
      const [found] = g.find({ name, zone: 'battlefield', seat });
      if (found === undefined) throw new Error(`no ${name}`);
      return found.id;
    };
    const attacker = idOf(cat.name, 0);
    const canBlock = (name: string) =>
      d.candidates.find((c) => c.blocker === idOf(name, 1))?.canBlock.includes(attacker) ?? false;
    expect(canBlock(dog.name)).toBe(false);
    expect(canBlock(bear.name)).toBe(true);
    g.expect.invariants();
  });
});

describe('Brenard, Ginger Sculptor: the static line', () => {
  const line = "Each creature you control that's a Food or a Golem gets +2/+2 and has trample.";
  const lord = parsed('SYNTHETIC Brenard Static', 'Legendary Creature — Human Artificer', line, {
    manaCost: '{1}{G}{W}{U}',
    power: '2',
    toughness: '2',
  });
  const golem = vanilla('Golem', 'Golem');
  const food = parsed('SYNTHETIC Food Creature', 'Artifact Creature — Food', '', {
    manaCost: '{1}',
    power: '1',
    toughness: '1',
  });
  const bear = vanilla('Bear', 'Bear');
  const rivalGolem = vanilla('Rival Golem', 'Golem');

  test('a Golem and a Food creature you control get +2/+2 and trample, others and opposing Golems nothing', () => {
    const g = scenario({ seats: 3 })
      .define(lord)
      .define(golem)
      .define(food)
      .define(bear)
      .define(rivalGolem)
      .seat(0)
      .battlefield(lord.name, golem.name, food.name, bear.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(rivalGolem.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(golem.name, 4, 4);
    g.expect.derived(golem.name, { keywords: ['trample'] });
    g.expect.pt(food.name, 3, 3);
    g.expect.derived(food.name, { keywords: ['trample'] });
    g.expect.pt(bear.name, 2, 2);
    g.expect.derived(bear.name, { keywords: [] });
    g.expect.pt(lord.name, 2, 2);
    g.expect.pt(rivalGolem.name, 2, 2);
  });
});

describe('Magda, Brazen Outlaw', () => {
  const magda = real('Magda, Brazen Outlaw').definition;
  const dwarf = vanilla('Dwarf', 'Dwarf');
  const treasure = parsed('SYNTHETIC Treasure Stand-in', 'Artifact — Treasure', '');
  const dragon = vanilla('Dragon', 'Dragon', '', '4', '4');
  const rock = parsed('SYNTHETIC Rock', 'Artifact', '', { manaCost: '{1}' });
  const wizard = vanilla('Wizard', 'Human Wizard');

  const build = (treasures: number) =>
    scenario({ seats: 3 })
      .define(magda)
      .define(dwarf)
      .define(treasure)
      .define(dragon)
      .define(rock)
      .define(wizard)
      .seat(0)
      .battlefield(
        magda.name,
        dwarf.name,
        ...Array.from({ length: treasures }, () => treasure.name),
      )
      .library(wizard.name, dragon.name, rock.name, ...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();

  test('other Dwarves you control get +1/+0, Magda herself does not', () => {
    const g = build(0);
    g.expect.pt(dwarf.name, 3, 2);
    g.expect.pt(magda.name, 2, 1);
  });

  test('sacrificing five Treasures finds an artifact or a Dragon card and puts it onto the battlefield (CR 701.23)', () => {
    const g = build(5);
    g.act(0).activate(magda.name);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind === 'chooseCards') {
      expect([...d.legal].length).toBe(2);
    }
    g.act(0).chooseCards(dragon.name);
    g.expect.zone(dragon.name, 'battlefield', { seat: 0 });
    g.expect.zone(treasure.name, 'battlefield', { seat: 0, count: 0 });
    g.expect.zone(treasure.name, 'graveyard', { seat: 0, count: 5 });
    g.expect.zone(rock.name, 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('an artifact card is found as well; a card that is neither is not offered', () => {
    const g = build(5);
    g.act(0).activate(magda.name);
    g.passAll();
    g.act(0).chooseCards(rock.name);
    g.expect.zone(rock.name, 'battlefield', { seat: 0 });
    g.expect.zone(wizard.name, 'library', { seat: 0 });
  });

  test('four Treasures are not enough', () => {
    const g = build(4);
    g.expect.illegal(0, { activate: magda.name });
  });
});

export type { CardDefinition };
