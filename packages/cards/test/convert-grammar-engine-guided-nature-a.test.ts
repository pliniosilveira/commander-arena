// The Guided by Nature deck (issue 219), group A: the REAL Oracle text of Creeperhulk, Song of the Dryads and Wolfcaller's Howl (golden.jsonl) goes through the grammar with no
// override and is played through applyAction. Every other card is a SYNTHETIC parsed one. Pins: CR 613.1d, 613.4b (layers), 305.6 and 305.7 (setting a basic land type),
// 704.5m and 704.5p (attachments), and the count of Wolfcaller's Howl as it resolves.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const HULK = 'Creeperhulk';
const SONG = 'Song of the Dryads';
const HOWL = "Wolfcaller's Howl";
const hulk = real(HULK);
const song = real(SONG);
const howl = real(HOWL);

const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const LORD = 'SYNTHETIC Elf Lord';
const ELF = 'SYNTHETIC Elf';
const PIN = 'SYNTHETIC Pin';
const LIFT = 'SYNTHETIC Lift';
const BLADE = 'SYNTHETIC Blade';
const RELIC = 'SYNTHETIC Old Relic';
const BREAK = 'SYNTHETIC Break';
const GIVE = 'SYNTHETIC Deal';

const lord = parsed(
  LORD,
  'Legendary Creature — Elf',
  'Other Elf creatures you control get +1/+1.',
  {
    manaCost: '{G}',
    colors: ['G'],
    power: '2',
    toughness: '2',
  },
);
const elf = parsed(ELF, 'Creature — Elf', 'Flying\n{T}: Add {W}.', {
  manaCost: '{G}',
  colors: ['G'],
  power: '1',
  toughness: '1',
});
const pin = parsed(PIN, 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.', {
  manaCost: '{G}',
  colors: ['G'],
});
const lift = parsed(LIFT, 'Instant', 'Target creature gains trample until end of turn.', {
  manaCost: '{G}',
  colors: ['G'],
});
const blade = parsed(BLADE, 'Artifact — Equipment', 'Equipped creature gets +2/+0.\nEquip {1}', {
  manaCost: '{1}',
});
const relic = parsed(RELIC, 'Legendary Artifact', '{T}: Add {C}.', { manaCost: '{2}' });
const breaker = parsed(BREAK, 'Instant', 'Destroy target enchantment.', {
  manaCost: '{G}',
  colors: ['G'],
});
const give = parsed(GIVE, 'Instant', 'Target player draws two cards.', {
  manaCost: '{U}',
  colors: ['U'],
});

test('basic land types replace land types only for an attached permanent made a land', () => {
  const bad: CardDefinition = {
    ...song,
    faces: song.faces.map((face) => ({
      ...face,
      abilities: face.abilities.map((a) =>
        a.kind === 'static' && a.static.kind === 'setTypes'
          ? {
              ...a,
              static: {
                ...a.static,
                subject: { kind: 'filter' as const, filter: { types: ['creature' as const] } },
              },
            }
          : a,
      ),
    })),
  };
  expect(validateCard(bad).map((i) => i.message)).toContainEqual(
    expect.stringContaining('CR 305.7'),
  );
});

test('the real cards are valid', () => {
  for (const card of [hulk, song, howl]) expect(validateCard(card)).toEqual([]);
});

describe(HULK, () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(hulk)
      .define(elf)
      .seat(0)
      .library('Forest', { count: 6 })
      .battlefield(HULK, 'Forest', 'Forest', 'Forest', 'Forest', BEARS)
      .battlefield(ELF, { counters: { '+1/+1': 2 } })
      .seat(1)
      .library('Forest', { count: 6 })
      .battlefield(ANGEL)
      .seat(2)
      .library('Forest', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test('base 5/5 and trample on one creature of yours until end of turn, counters still apply', () => {
    const g = board();
    g.act(0).activate(HULK, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.pt(BEARS, 5, 5);
    g.expect.derived(BEARS, { keywords: ['trample'] });
    g.act(0).activate(HULK, { targets: [ELF], pay: true });
    g.passAll();
    g.expect.pt(ELF, 7, 7);
    g.expect.derived(ELF, { keywords: ['flying', 'trample'] });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(BEARS, 2, 2);
    g.expect.pt(ELF, 3, 3);
    g.expect.derived(BEARS, { keywords: [] });
    g.expect.invariants();
  });

  test("an opponent's creature is no target", () => {
    let g = board();
    expect(() => g.act(0).activate(HULK, { targets: [ANGEL], pay: true })).toThrow(/target/i);
    g = board();
    g.act(0).activate(HULK, { targets: [HULK], pay: true });
    g.passAll();
    g.expect.pt(HULK, 5, 5);
  });
});

describe(SONG, () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(song)
      .define(lord)
      .define(elf)
      .define(pin)
      .define(lift)
      .define(blade)
      .define(relic)
      .define(breaker)
      .seat(0)
      .library('Forest', { count: 6 })
      .hand(SONG, LIFT, BREAK)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Forest', { count: 6 })
      .battlefield(LORD, ELF, ANGEL, RELIC, BLADE)
      .seat(2)
      .library('Forest', { count: 6 })
      .battlefield(BEARS)
      .at('precombatMain', { active: 0 })
      .build();

  const enchant = (g: ReturnType<typeof board>, name: string) => {
    g.act(0).cast(SONG, { targets: [name], pay: true });
    g.passAll();
  };

  test('a creature becomes a colorless Forest land with no abilities of its own', () => {
    const g = board();
    enchant(g, ANGEL);
    g.expect.derived(ANGEL, { types: ['land'], subtypes: ['Forest'], colors: [], keywords: [] });
    g.expect.attached(SONG, ANGEL);
    g.expect.invariants();
  });

  test('supertypes and the name stay; its static ability stops; it taps for G', () => {
    const g = board();
    g.expect.pt(ELF, 2, 2);
    enchant(g, LORD);
    g.expect.derived(LORD, {
      types: ['land'],
      supertypes: ['legendary'],
      subtypes: ['Forest'],
      colors: [],
    });
    g.expect.pt(ELF, 1, 1);
    g.act(0).pass();
    g.act(1).tapForMana(LORD);
    g.expect.pool(1, { G: 1 });
  });

  test('the mana ability of its rules text is replaced by the Forest one', () => {
    const g = board();
    enchant(g, RELIC);
    g.expect.derived(RELIC, { types: ['land'], subtypes: ['Forest'], supertypes: ['legendary'] });
    g.act(0).pass();
    g.act(1).tapForMana(RELIC);
    g.expect.pool(1, { G: 1 });
  });

  test('an ability another effect gave it stays', () => {
    const g = board();
    g.act(0).cast(LIFT, { targets: [ANGEL], pay: true });
    g.passAll();
    enchant(g, ANGEL);
    g.expect.derived(ANGEL, { keywords: ['trample'] });
  });

  test('destroying the Aura gives everything back', () => {
    const g = board();
    enchant(g, ANGEL);
    g.act(0).cast(BREAK, { targets: [SONG], pay: true });
    g.passAll();
    g.expect.zone(SONG, 'graveyard', { seat: 0 });
    g.expect.derived(ANGEL, {
      types: ['creature'],
      subtypes: ['Angel'],
      colors: ['W'],
      keywords: ['flying', 'vigilance'],
    });
    g.expect.pt(ANGEL, 4, 4);
  });

  test('an Equipment becomes a land and unattaches', () => {
    const g = scenario({ seats: 3 })
      .define(song)
      .define(blade)
      .seat(0)
      .library('Forest', { count: 6 })
      .hand(SONG)
      .battlefield('Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Forest', { count: 6 })
      .battlefield(BEARS)
      .battlefield(BLADE, { attachedTo: BEARS })
      .seat(2)
      .library('Forest', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SONG, { targets: [BLADE], pay: true });
    g.passAll();
    g.expect.derived(BLADE, { types: ['land'], subtypes: ['Forest'] });
    g.expect.attached(BLADE, null);
    g.expect.pt(BEARS, 2, 2);
  });

  test("an Aura of the enchanted creature goes to its owner's graveyard", () => {
    const g = scenario({ seats: 3 })
      .define(song)
      .define(pin)
      .seat(0)
      .library('Forest', { count: 6 })
      .hand(SONG)
      .battlefield('Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Forest', { count: 6 })
      .battlefield(BEARS)
      .battlefield(PIN, { attachedTo: BEARS })
      .seat(2)
      .library('Forest', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SONG, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(PIN, 'graveyard', { seat: 1 });
  });
});

describe(HOWL, () => {
  const board = (hands: readonly [number, number, number]) => {
    const [one, two, three] = hands;
    return scenario({ seats: 4 })
      .define(howl)
      .define(give)
      .seat(0)
      .library('Forest', { count: 8 })
      .hand(GIVE)
      .battlefield(HOWL, 'Island')
      .seat(1)
      .library('Forest', { count: 8 })
      .hand(...Array.from({ length: one }, () => 'Forest'))
      .seat(2)
      .library('Forest', { count: 8 })
      .hand(...Array.from({ length: two }, () => 'Forest'))
      .seat(3)
      .library('Forest', { count: 8 })
      .hand(...Array.from({ length: three }, () => 'Forest'))
      .at('end', { active: 3 })
      .build();
  };

  const wolves = (g: ReturnType<typeof board>) =>
    g.state.battlefield.filter((id) => g.state.objects[id]?.token !== null).length;

  test.each([
    { hands: [4, 5, 3] as const, want: 2 },
    { hands: [4, 4, 4] as const, want: 3 },
    { hands: [3, 0, 3] as const, want: 0 },
  ])('$want wolves for hands of $hands', ({ hands, want }) => {
    const g = board(hands);
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    expect(wolves(g)).toBe(want);
    g.expect.invariants();
  });

  test('the opponents are counted as the ability resolves', () => {
    const g = board([3, 4, 0]);
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(0).cast(GIVE, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(wolves(g)).toBe(2);
  });
});
