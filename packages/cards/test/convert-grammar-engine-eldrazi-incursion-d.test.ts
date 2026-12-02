// The Eldrazi Incursion deck (issue 115), group D: opponent library and exile effects, and copies. REAL cards of the golden corpus read through the grammar only (no override), defined
// in an engine scenario and played through applyAction on three and four seats: Sire of Stagnation ("Whenever a land an opponent controls enters, that player exiles the top two cards of
// their library and you draw two cards", CR 603.2, 701.13, 401.1, 121.1) and Kozilek's Return ("Whenever you cast an Eldrazi creature spell with mana value 7 or greater, you may
// exile this card from your graveyard. If you do, this card deals 5 damage to each creature", CR 113.6b, 113.7a, 400.7, 603.6).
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
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([SIRE, RETURN])(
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
