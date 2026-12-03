// The Eldrazi Incursion deck (issue 115), group D: opponent library and exile effects, and copies. REAL cards of the golden corpus read through the grammar only (no override), defined
// in an engine scenario and played through applyAction on three and four seats: Sire of Stagnation ("Whenever a land an opponent controls enters, that player exiles the top two cards of
// their library and you draw two cards", CR 603.2, 701.13, 401.1, 121.1) and Kozilek's Return ("Whenever you cast an Eldrazi creature spell with mana value 7 or greater, you may
// exile this card from your graveyard. If you do, this card deals 5 damage to each creature", CR 113.6b, 113.7a, 400.7, 603.6) and Ulalek, Fused Atrocity ("Whenever you cast an Eldrazi
// spell, you may pay {C}{C}. If you do, copy all spells you control, then copy all other activated and triggered abilities you control. You may choose new targets for the copies",
// CR 707.10, 707.10c, 707.10f, 113.7a).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const SIRE = real('Sire of Stagnation');
const RETURN = real("Kozilek's Return");
const ULALEK = real('Ulalek, Fused Atrocity');
const NULLIFIER = real("Ulamog's Nullifier");
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([SIRE, RETURN, ULALEK, NULLIFIER])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test("Sire of Stagnation: the land's controller exiles from their own library, the controller of the Sire draws", () => {
    const triggered = SIRE.card.definition.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(triggered).toEqual({
      kind: 'triggered',
      trigger: {
        kind: 'entersBattlefield',
        what: { types: ['land'], controller: 'opponent' },
      },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'exileTop',
            count: 2,
            from: { kind: 'controllerOf', of: { kind: 'triggerSubject' } },
          },
          { kind: 'draw', player: { kind: 'you' }, count: 2 },
        ],
      },
    });
  });
});

describe('Sire of Stagnation (CR 603.2, 701.13, 401.1, 121.1)', () => {
  const NAME = SIRE.golden.name;
  const table = (
    seats: 3 | 4,
    active: 0 | 1 | 2 | 3,
    libraries?: Partial<Record<number, string[]>>,
  ) => {
    const b = scenario({ seats }).define(SIRE.card.definition);
    for (let s = 0; s < seats; s += 1) {
      b.seat(s as 0 | 1 | 2 | 3).library(...(libraries?.[s] ?? FILLER));
      if (s === 0) b.battlefield(NAME);
      else b.hand('Island');
    }
    return b.at('precombatMain', { active, turn: 3 }).build();
  };

  test.each([3, 4] as const)(
    '%i seats: the opponent who plays the land exiles the top two cards of their library, nobody else does, and the Sire’s controller draws two',
    (seats) => {
      const g = table(seats, 2);
      g.act(2).playLand('Island');
      g.expect.stack([`${NAME} (ability)`]);
      g.passAll();
      g.expect.zone('Plains', 'exile', { seat: 2, count: 2 });
      g.expect.librarySize(2, 2);
      g.expect.librarySize(1, 4);
      if (seats === 4) g.expect.librarySize(3, 4);
      g.expect.librarySize(0, 2);
      g.expect.handSize(0, 2);
    },
  );

  test('its controller’s own land does not trigger it', () => {
    const g = scenario({ seats: 3 })
      .define(SIRE.card.definition)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME)
      .hand('Island')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).playLand('Island');
    g.expect.stack([]);
    g.expect.handSize(0, 0);
  });

  test('the ruling: with one card in that library, that card is exiled, and the Sire’s controller still draws two', () => {
    const g = table(4, 3, { 3: ['Plains'] });
    g.act(3).playLand('Island');
    g.passAll();
    g.expect.zone('Plains', 'exile', { seat: 3, count: 1 });
    g.expect.librarySize(3, 0);
    g.expect.hasLost(3, false);
    g.expect.handSize(0, 2);
  });
});

describe("the cards read: Kozilek's Return", () => {
  test('the spell, then a cast trigger that works from the graveyard: the exile of the card itself, and the damage only if it was exiled', () => {
    const face = RETURN.card.definition.faces[0];
    const each = { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } };
    expect(face?.spell?.effect).toEqual({ kind: 'dealDamage', amount: 2, to: each });
    expect(face?.abilities.find((a) => a.kind === 'triggered')).toEqual({
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        filter: {
          types: ['creature'],
          subtypes: ['Eldrazi'],
          stackKind: 'spell',
          manaValue: { cmp: 'atLeast', value: 7 },
        },
        by: 'you',
      },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'may', effect: { kind: 'exile', objects: { kind: 'this' } } },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: { kind: 'dealDamage', amount: 5, to: each },
          },
        ],
      },
      functionsIn: 'graveyard',
    });
  });

  test('"this card deals" is read only after the ability made itself one of the graveyard; "exile this card from your graveyard" of a dying permanent stays the card it became', () => {
    const lone = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Lone Card Damage',
        typeLine: 'Creature — Eldrazi',
        oracleText:
          'Whenever you cast a creature spell, this card deals 5 damage to each creature.',
        power: '1',
        toughness: '1',
      }),
    );
    expect(lone.support.status).toBe('unsupported');
    const dies = parsed(
      'SYNTHETIC Dying Exile',
      'Creature — Spider',
      'When this creature dies, you may exile this card from your graveyard. If you do, draw a card.',
      { power: '1', toughness: '1' },
    );
    const trigger = dies.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      effect: { effects: [{ kind: 'may', effect: { objects: { kind: 'thisCard' } } }, {}] },
    });
    expect(trigger).not.toHaveProperty('functionsIn');
  });
});

describe("Kozilek's Return (CR 113.6b, 113.7a, 400.7, 603.6)", () => {
  const NAME = RETURN.golden.name;
  // SYNTHETIC: colorless Eldrazi creatures of mana value 7 and 6, and a Giant of mana value 7.
  const TITAN = parsed('SYNTHETIC Seven Drone', 'Creature — Eldrazi', '', {
    manaCost: '{7}',
    power: '10',
    toughness: '10',
    colors: [],
  });
  const SIX = parsed('SYNTHETIC Six Drone', 'Creature — Eldrazi', '', {
    manaCost: '{6}',
    power: '6',
    toughness: '6',
    colors: [],
  });
  const GIANT = parsed('SYNTHETIC Seven Giant', 'Creature — Giant', '', {
    manaCost: '{7}',
    power: '7',
    toughness: '7',
    colors: [],
  });
  const BEARS = 'Grizzly Bears'; // 2/2
  const WURM = 'Giant Spider'; // 2/4
  const LANDS = Array.from({ length: 7 }, () => 'Forest');
  const table = (seats: 3 | 4, where: 'graveyard' | 'hand', spell: string) => {
    const b = scenario({ seats })
      .define(RETURN.card.definition)
      .define(TITAN)
      .define(SIX)
      .define(GIANT)
      .seat(0)
      .library(...FILLER)
      .hand(spell)
      .battlefield(...LANDS, BEARS, WURM);
    if (where === 'graveyard') b.graveyard(NAME);
    else b.hand(NAME);
    b.seat(1)
      .library(...FILLER)
      .battlefield(BEARS, WURM)
      .seat(2)
      .library(...FILLER);
    if (seats === 4)
      b.seat(3)
        .library(...FILLER)
        .battlefield(WURM);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test.each([3, 4] as const)(
    '%i seats: an Eldrazi of mana value 7 cast with the card in the graveyard: exiled, 5 damage to each creature, before the Eldrazi resolves (the ruling)',
    (seats) => {
      const g = table(seats, 'graveyard', TITAN.name);
      g.act(0).cast(TITAN.name, { pay: true });
      g.expect.stack([`${NAME} (ability)`, TITAN.name]);
      g.passAll();
      g.act(0).accept();
      g.expect.zone(NAME, 'exile', { seat: 0 });
      g.expect.zone(BEARS, 'graveyard', { seat: 0 });
      g.expect.zone(BEARS, 'graveyard', { seat: 1 });
      g.expect.zone(WURM, 'graveyard', { seat: 0 });
      g.expect.zone(WURM, 'graveyard', { seat: 1 });
      if (seats === 4) g.expect.zone(WURM, 'graveyard', { seat: 3 });
      g.passAll();
      g.expect.zone(TITAN.name, 'battlefield', { seat: 0 });
      g.expect.damage(TITAN.name, 0);
    },
  );

  test('declined: the card stays in the graveyard and no creature is dealt damage', () => {
    const g = table(3, 'graveyard', TITAN.name);
    g.act(0).cast(TITAN.name, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.damage({ name: BEARS, seat: 1 }, 0);
  });

  test('no trigger for an Eldrazi of mana value 6, a Giant of 7, or with the card in hand (CR 113.6b)', () => {
    for (const [where, spell] of [
      ['graveyard', SIX.name],
      ['graveyard', GIANT.name],
      ['hand', TITAN.name],
    ] as const) {
      const g = table(3, where, spell);
      g.act(0).cast(spell, { pay: true });
      g.expect.stack([spell]);
    }
  });

  test('the card left the graveyard in response: the ability cannot exile it, so it deals no damage', () => {
    // SYNTHETIC: an instant that exiles a card from a graveyard.
    const purge = parsed(
      'SYNTHETIC Grave Purge',
      'Instant',
      'Exile target card from a graveyard.',
      {
        manaCost: '{0}',
      },
    );
    const g = scenario({ seats: 3 })
      .define(RETURN.card.definition)
      .define(TITAN)
      .define(purge)
      .seat(0)
      .library(...FILLER)
      .hand(TITAN.name)
      .graveyard(NAME)
      .battlefield(...LANDS, BEARS)
      .seat(1)
      .library(...FILLER)
      .hand(purge.name)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(TITAN.name, { pay: true });
    g.pass(0);
    g.act(1).cast(purge.name, { targets: [NAME], pay: true });
    g.passAll();
    g.expect.zone(NAME, 'exile', { seat: 0 });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.damage(BEARS, 0);
  });
});

describe('the cards read: Ulalek, Fused Atrocity', () => {
  test('a cast trigger of Eldrazi spells, {C}{C} that may be paid, then the copies of the spells and of the other abilities', () => {
    expect(ULALEK.card.definition.faces[0]?.abilities.find((a) => a.kind === 'triggered')).toEqual({
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        filter: { subtypes: ['Eldrazi'], stackKind: 'spell' },
        by: 'you',
      },
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'mana', symbols: ['C', 'C'] }],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'copyStackObjects', what: 'spells', newTargets: 'may' },
            { kind: 'copyStackObjects', what: 'abilities', newTargets: 'may' },
          ],
        },
      },
    });
  });
});

describe('Ulalek, Fused Atrocity (CR 707.10, 707.10c, 707.10f, 113.7a)', () => {
  const NAME = ULALEK.golden.name;
  const BOLT = 'Lightning Bolt';
  const BEARS = 'Grizzly Bears';
  // SYNTHETIC: a colorless Eldrazi creature with flash, a non-Eldrazi one with flash, and a permanent whose ability triggers on any creature spell.
  const DRONE = parsed('SYNTHETIC Flash Drone', 'Creature — Eldrazi Drone', 'Flash', {
    manaCost: '{3}',
    power: '3',
    toughness: '3',
    colors: [],
  });
  const BEAST = parsed('SYNTHETIC Flash Beast', 'Creature — Beast', 'Flash', {
    manaCost: '{3}',
    power: '3',
    toughness: '3',
    colors: [],
  });
  const ALTAR = parsed(
    'SYNTHETIC Life Altar',
    'Enchantment',
    'Whenever you cast a creature spell, you gain 1 life.',
    { manaCost: '{1}' },
  );
  /**
   * Seat 0 casts a Bolt at seat 1's first Bears, seat 1 answers with a Bolt at seat 0, and seat 0 then casts `creature` with flash: the Altar's trigger and, for an Eldrazi,
   * Ulalek's go on the stack, Ulalek's on top.
   */
  const setUp = (seats: 3 | 4, creature: string) => {
    const b = scenario({ seats })
      .define(ULALEK.card.definition)
      .define(DRONE)
      .define(BEAST)
      .define(ALTAR)
      .seat(0)
      .library(...FILLER)
      .hand(BOLT, creature)
      .battlefield(NAME, ALTAR.name, 'Sol Ring', 'Mountain', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library(...FILLER)
      .hand(BOLT)
      .battlefield('Mountain', BEARS, BEARS)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b.seat(3).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(BOLT, { targets: ['Grizzly Bears[0]'], pay: true });
    g.pass(0);
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.pass(1);
    g.pass(2);
    if (seats === 4) g.pass(3);
    // The Forests pay for the creature, so Sol Ring is left for {C}{C}.
    for (const forest of ['Forest[0]', 'Forest[1]', 'Forest[2]']) g.act(0).tapForMana(forest);
    g.act(0).cast(creature, { pay: true });
    g.expect.tapped('Sol Ring', false);
    return g;
  };

  test.each([3, 4] as const)(
    '%i seats: paid, a copy of each spell its controller has (the Eldrazi becomes a token) and of the Altar’s trigger, none of the opponent’s spell or of Ulalek’s own trigger',
    (seats) => {
      const g = setUp(seats, DRONE.name);
      g.act(0).orderTriggers(ALTAR.name, NAME);
      g.expect.stack([`${NAME} (ability)`, `${ALTAR.name} (ability)`, DRONE.name, BOLT, BOLT]);
      g.passAll();
      g.act(0).accept();
      g.act(0).payAuto();
      // The copy of seat 0's Bolt may be aimed anew (CR 707.10c): the other Bears.
      g.expect.pending('targets', 0);
      g.act(0).chooseTargets('Grizzly Bears[1]');
      g.expect.stack([
        `${ALTAR.name} (ability)`,
        DRONE.name,
        BOLT,
        `${ALTAR.name} (ability)`,
        DRONE.name,
        BOLT,
        BOLT,
      ]);
      g.passAll();
      g.passAll();
      g.passAll();
      g.passAll();
      g.passAll();
      g.passAll();
      g.passAll();
      g.expect.stack([]);
      g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 2 });
      g.expect.zone(DRONE.name, 'battlefield', { seat: 0, count: 2 });
      // 40, two life from the Altar's trigger and its copy, three from the one Bolt of seat 1.
      g.expect.life(0, 39);
    },
  );

  test('declined: nothing is copied', () => {
    const g = setUp(3, DRONE.name);
    g.act(0).orderTriggers(ALTAR.name, NAME);
    g.passAll();
    g.act(0).decline();
    g.expect.stack([`${ALTAR.name} (ability)`, DRONE.name, BOLT, BOLT]);
  });

  test('a spell that is not an Eldrazi does not trigger it', () => {
    const g = setUp(3, BEAST.name);
    g.expect.stack([`${ALTAR.name} (ability)`, BEAST.name, BOLT, BOLT]);
  });
});

describe("the cards read: Ulamog's Nullifier", () => {
  test('flash, flying and an enters trigger with a spell target: two cards of the opponents in exile offered as a payment, then the counter', () => {
    const face = NULLIFIER.card.definition.faces[0];
    expect(face?.abilities.filter((a) => a.kind === 'keyword')).toEqual([
      { kind: 'keyword', keyword: { kind: 'devoid' } },
      { kind: 'keyword', keyword: { kind: 'flash' } },
      { kind: 'keyword', keyword: { kind: 'flying' } },
    ]);
    expect(face?.abilities.find((a) => a.kind === 'triggered')).toEqual({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: [
        { id: 't1', what: { kind: 'object', filter: { zone: 'stack', stackKind: 'spell' } } },
      ],
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'putOpponentExileInGraveyard', filter: {}, count: 2 }],
        effect: { kind: 'counter', objects: { kind: 'target', id: 't1' } },
      },
    });
  });
});

describe("Ulamog's Nullifier (CR 608.2d, 108.3, 404.1, 701.6)", () => {
  const NAME = NULLIFIER.golden.name;
  const DIVINATION = 'Divination';
  /** Seat 1, the active player, casts Divination; seat 0 answers with the Nullifier. `exiled` is the card each seat has in exile. */
  const table = (seats: 3 | 4, exiled: Partial<Record<number, string>>) => {
    const b = scenario({ seats }).define(NULLIFIER.card.definition);
    for (let s = 0; s < seats; s += 1) {
      b.seat(s as 0 | 1 | 2 | 3).library(...FILLER);
      const card = exiled[s];
      if (card !== undefined) b.exile(card);
      if (s === 0) b.hand(NAME).battlefield('Island', 'Swamp', 'Island', 'Swamp');
      if (s === 1) b.hand(DIVINATION).battlefield('Island', 'Island', 'Island');
    }
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    g.act(1).cast(DIVINATION, { pay: true });
    for (let s = 1; s < seats; s += 1) g.pass(s as 1 | 2 | 3);
    g.act(0).cast(NAME, { pay: true });
    g.expect.stack([NAME, DIVINATION]);
    return g;
  };

  test('3 seats: exactly two such cards, of two opponents, go to their owners’ graveyards without a question, and the spell is countered; the controller’s own exiled card is no candidate', () => {
    const g = table(3, { 0: 'Swamp', 1: 'Plains', 2: 'Forest' });
    g.passAll();
    g.act(0).accept();
    g.expect.zone('Plains', 'graveyard', { seat: 1 });
    g.expect.zone('Forest', 'graveyard', { seat: 2 });
    g.expect.zone('Swamp', 'exile', { seat: 0 });
    g.expect.zone(DIVINATION, 'graveyard', { seat: 1 });
    g.expect.handSize(1, 0);
  });

  test('4 seats: three such cards, the controller chooses two (the ruling: of different opponents)', () => {
    const g = table(4, { 1: 'Plains', 2: 'Forest', 3: 'Mountain' });
    g.passAll();
    g.act(0).accept();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards({ name: 'Plains', seat: 1 }, { name: 'Mountain', seat: 3 });
    g.expect.zone('Plains', 'graveyard', { seat: 1 });
    g.expect.zone('Mountain', 'graveyard', { seat: 3 });
    g.expect.zone('Forest', 'exile', { seat: 2 });
    g.expect.zone(DIVINATION, 'graveyard', { seat: 1 });
  });

  test('one such card only: the player cannot do it (CR 608.2d), is not asked, and the spell resolves', () => {
    const g = table(4, { 0: 'Swamp', 2: 'Forest' });
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.zone('Forest', 'exile', { seat: 2 });
    g.expect.zone(DIVINATION, 'graveyard', { seat: 1 });
    g.expect.handSize(1, 2);
  });

  test('declined: the cards stay in exile and the spell resolves', () => {
    const g = table(3, { 1: 'Plains', 2: 'Forest' });
    g.passAll();
    g.expect.stack([`${NAME} (ability)`, DIVINATION]);
    g.act(0).decline();
    g.expect.zone('Plains', 'exile', { seat: 1 });
    g.expect.stack([DIVINATION]);
  });
});
