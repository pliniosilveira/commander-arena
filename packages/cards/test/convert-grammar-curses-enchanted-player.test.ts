// Curse of Clinging Webs and Curse of Conformity (Coven Counters deck, group G4): Auras that enchant a player and speak of "creatures enchanted player controls". The REAL Oracle text
// (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction in engine scenarios, for 3 and 4 seats. The synthetic cards are
// built by the grammar from invented text (names start with "SYNTHETIC"). Pins: CR 303.4m and 303.4e (the Aura enchants a player, its controller is not necessarily that player),
// CR 603.10a and 400.7 (the dies trigger looks back at the creature as it was, with its controller), CR 111.1 (nontoken), CR 608.2c (exile it "if you can": the Spider comes anyway),
// CR 613.1d, 613.3, 205.3m (losing every creature type, a changeling's included), CR 613.4b and 613.4c (base power and toughness in layer 7b, counters and +N/+N effects on top),
// CR 205.4 (legendary is a supertype).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const WEBS = real('Curse of Clinging Webs');
const CONFORMITY = real('Curse of Conformity');
const BEARS = 'Grizzly Bears';
const MURDER = 'Murder';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

describe('the real cards, whole', () => {
  test.each([WEBS, CONFORMITY])('$name is valid', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('Clinging Webs: a dies trigger for the nontoken creatures of the enchanted player; the controller of the Aura gets the Spider', () => {
    expect(WEBS.faces[0]?.abilities).toMatchObject([
      { kind: 'keyword', keyword: { kind: 'enchant', player: true } },
      {
        kind: 'triggered',
        trigger: {
          kind: 'dies',
          what: { types: ['creature'], token: false, controller: 'enchantedPlayer' },
        },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exile', objects: { kind: 'triggerSubject' } },
            {
              kind: 'createToken',
              count: 1,
              token: {
                kind: 'custom',
                definition: {
                  name: 'Spider',
                  types: ['creature'],
                  subtypes: ['Spider'],
                  colors: ['G'],
                  power: 1,
                  toughness: 2,
                  abilities: [{ kind: 'keyword', keyword: { kind: 'reach' } }],
                },
              },
            },
          ],
        },
      },
    ]);
  });

  test('Conformity: base power and toughness and the loss of the creature types, for the nonlegendary creatures of the enchanted player', () => {
    const group = {
      kind: 'filter',
      filter: { types: ['creature'], notSupertypes: ['legendary'], controller: 'enchantedPlayer' },
    };
    expect(CONFORMITY.faces[0]?.abilities).toMatchObject([
      { kind: 'keyword', keyword: { kind: 'enchant', player: true } },
      { kind: 'static', static: { kind: 'setPt', subject: group, power: 3, toughness: 3 } },
      { kind: 'static', static: { kind: 'setTypes', subject: group, loseCreatureTypes: true } },
    ]);
  });
});

describe('the grammar reads only the whole wording', () => {
  test.each([
    'Nonlegendary creatures enchanted player controls lose all creature types.',
    'Nonlegendary creatures enchanted player controls have base power and toughness 3/3 and lose all creature types',
    'Nonlegendary creatures enchanted player controls have base power and toughness X/X and lose all creature types.',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'enchantment', ['Aura', 'Curse']).text).toBe(text);
  });

  test.each([
    ['Creatures enchanted player controls get +1/+1.', 'modifyPt'],
    [
      'Nonlegendary creatures enchanted player controls have base power and toughness 3/3.',
      'setPt',
    ],
  ])('the group alone is read, for any effect the grammar already has: %s', (text, kind) => {
    expect(readAll(text, 'enchantment', ['Aura', 'Curse']).abilities).toMatchObject([
      {
        kind: 'static',
        static: {
          kind,
          subject: {
            kind: 'filter',
            filter: { types: ['creature'], controller: 'enchantedPlayer' },
          },
        },
      },
    ]);
  });

  test('a permanent that enchants no player cannot name the enchanted player: unsupported, not guessed', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Plain Enchantment',
        manaCost: '{2}{W}',
        typeLine: 'Enchantment',
        oracleText:
          'Nonlegendary creatures enchanted player controls have base power and toughness 3/3 and lose all creature types.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('the grammar reads the two effects of Conformity as two abilities', () => {
    const { abilities } = readAll(
      'Nonlegendary creatures enchanted player controls have base power and toughness 3/3 and lose all creature types.',
      'enchantment',
      ['Aura', 'Curse'],
    );
    expect(abilities.map((a) => (a.kind === 'static' ? a.static.kind : a.kind))).toEqual([
      'setPt',
      'setTypes',
    ]);
  });
});

/** A synthetic sorcery that makes a 1/1 Goblin token for the caster (a token the Curse must not answer to). */
const MAKE_GOBLIN = parsed(
  'SYNTHETIC Goblin Maker',
  'Sorcery',
  'Create a 1/1 red Goblin creature token.',
  { manaCost: '{R}', colors: ['R'] },
);

describe.each([3, 4] as const)('Curse of Clinging Webs with %i seats', (seats) => {
  const build = (curses = 1) => {
    const b = scenario({ seats })
      .define(WEBS)
      .define(MAKE_GOBLIN)
      .seat(0)
      .hand(...Array.from({ length: curses }, () => WEBS.name), MURDER)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Swamp', 'Swamp')
      .battlefield('Swamp', 'Swamp')
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS, { label: 'enchanted bears' })
      .library(...FILLER)
      .seat(2)
      .battlefield(BEARS, { label: 'other bears' })
      .library(...FILLER);
    if (seats === 4) b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0 }).build();
  };
  const enchant = (g: ReturnType<typeof build>) => {
    g.act(0).cast(`${WEBS.name}[0]`, { targets: [{ player: 1 }], pay: true });
    g.passAll();
  };
  const kill = (g: ReturnType<typeof build>, label: string) => {
    g.act(0).cast(MURDER, { targets: [label], pay: true });
    g.passAll();
  };
  const spiders = (g: ReturnType<typeof build>, seat: 0 | 1 | 2) =>
    Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.token !== null && o.controller === seat,
    ).length;

  test('a nontoken creature of the enchanted player dies: it is exiled and the Aura controller gets a 1/2 green Spider with reach', () => {
    const g = build();
    enchant(g);
    g.expect.zone(WEBS.name, 'battlefield');
    kill(g, 'enchanted bears');
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.noObject(BEARS, { zone: 'graveyard' });
    g.expect.zone('Spider', 'battlefield', { seat: 0 });
    g.expect.pt('Spider', 1, 2);
    g.expect.derived('Spider', {
      types: ['creature'],
      subtypes: ['Spider'],
      colors: ['G'],
      keywords: ['reach'],
    });
    expect(spiders(g, 1)).toBe(0);
    g.expect.invariants();
  });

  test('a creature of another player dying does nothing, the opponents not enchanted included', () => {
    const g = build();
    enchant(g);
    kill(g, 'other bears');
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.noObject('Spider');
  });

  test('an Aura that enchants its own controller answers to their creatures, tokens not (nontoken)', () => {
    const g = scenario({ seats })
      .define(WEBS)
      .define(MAKE_GOBLIN)
      .seat(0)
      .hand(WEBS.name, MAKE_GOBLIN.name, MURDER, MURDER)
      .battlefield('Forest', 'Forest', 'Forest', 'Mountain', 'Swamp', 'Swamp', 'Swamp')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .battlefield(BEARS, { label: 'mine' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(WEBS.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.act(0).cast(MAKE_GOBLIN.name, { pay: true });
    g.passAll();
    g.expect.zone('Goblin', 'battlefield', { seat: 0 });
    g.act(0).cast(`${MURDER}[0]`, { targets: ['Goblin'], pay: true });
    g.passAll();
    g.expect.noObject('Spider');
    g.act(0).cast(MURDER, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone('Spider', 'battlefield', { seat: 0 });
  });

  test('"exile it" only when it can: a second Curse finds the card already in exile and still makes its Spider (the ruling)', () => {
    const g = build(2);
    enchant(g);
    enchant(g);
    g.act(0).cast(MURDER, { targets: ['enchanted bears'], pay: true });
    g.passAll();
    // Both Curses trigger for the one creature: their controller orders them (CR 603.3b), the first to resolve exiles the card, the second finds it gone.
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone('Spider', 'battlefield', { seat: 0, count: 2 });
  });
});

const LEGEND = parsed('SYNTHETIC Legendary Elf', 'Legendary Creature — Elf Warrior', '', {
  manaCost: '{2}{G}',
  colors: ['G'],
  power: '4',
  toughness: '4',
});
const SHAPE = parsed('SYNTHETIC Shapeshifter', 'Creature — Shapeshifter', 'Changeling', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '1',
  toughness: '1',
});
const GROWTH = parsed(
  'SYNTHETIC Growth Spell',
  'Instant',
  'Target creature gets +4/+4 until end of turn.',
  { manaCost: '{G}', colors: ['G'] },
);

describe.each([3, 4] as const)('Curse of Conformity with %i seats', (seats) => {
  const build = () => {
    const b = scenario({ seats })
      .define(CONFORMITY)
      .define(LEGEND)
      .define(SHAPE)
      .define(GROWTH)
      .seat(0)
      .hand(CONFORMITY.name, GROWTH.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Forest')
      .battlefield(BEARS, { label: 'mine' })
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS, { label: 'enchanted bears' })
      .battlefield(LEGEND.name, SHAPE.name)
      .battlefield('Grizzly Bears', { label: 'countered', counters: { '+1/+1': 1 } })
      .library(...FILLER)
      .seat(2)
      .battlefield(BEARS, { label: 'other bears' })
      .library(...FILLER);
    if (seats === 4) b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('before the Curse nothing changes: a 2/2 Bear', () => {
    const g = build();
    g.expect.pt('enchanted bears', 2, 2);
    g.expect.derived('enchanted bears', { subtypes: ['Bear'] });
  });

  test('the nonlegendary creatures of the enchanted player are 3/3 with no creature type, whoever controls the Aura', () => {
    const g = build();
    g.act(0).cast(CONFORMITY.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.pt('enchanted bears', 3, 3);
    g.expect.derived('enchanted bears', { types: ['creature'], subtypes: [] });
    g.expect.pt(SHAPE.name, 3, 3);
    // A changeling still loses every creature type, and keeps its keyword (the ruling).
    g.expect.derived(SHAPE.name, { types: ['creature'], subtypes: [], keywords: ['changeling'] });
    g.expect.invariants();
  });

  test('the legendary creature keeps its size and its types, and so do the creatures of every other player', () => {
    const g = build();
    g.act(0).cast(CONFORMITY.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.pt(LEGEND.name, 4, 4);
    g.expect.derived(LEGEND.name, { subtypes: ['Elf', 'Warrior'], supertypes: ['legendary'] });
    g.expect.pt('other bears', 2, 2);
    g.expect.derived('other bears', { subtypes: ['Bear'] });
    g.expect.pt('mine', 2, 2);
  });

  test('counters and effects that change power and toughness still apply on top of the 3/3 (the ruling)', () => {
    const g = build();
    g.act(0).cast(CONFORMITY.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.pt('countered', 4, 4);
    g.act(0).cast(GROWTH.name, { targets: ['enchanted bears'], pay: true });
    g.passAll();
    g.expect.pt('enchanted bears', 7, 7);
  });

  test('a creature that enters under the enchanted player later is read the same way (the ability reads the board as it is)', () => {
    const g = build();
    g.act(0).cast(CONFORMITY.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.pt('other bears', 3, 3);
    g.expect.pt('enchanted bears', 2, 2);
  });
});
