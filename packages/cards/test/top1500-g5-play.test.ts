// The last cards of the top 1,500, group 5: their REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are played through applyAction.
// Pins: CR 702.185a (warp), 115.3 (two different target players), 603.4 (the condition of "draw a card if ...").
import { readFileSync } from 'node:fs';
import type { CardDefinition, ObjectId, PriorityOption } from '@commander-arena/engine';
import { checkInvariants, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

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

const GLEAM = real('Gleaming Splendor');
const HALIYA = real('Haliya, Guided by Light');
const SUNBORN = real('Exalted Sunborn');
const ARDENT = real('Weftstalker Ardent');

// SYNTHETIC: two tokens, to see them doubled.
const MUSTER = importCard(
  syntheticCard({
    name: 'SYNTHETIC Muster',
    manaCost: '{1}{W}',
    typeLine: 'Instant',
    oracleText: 'Create two 1/1 white Soldier creature tokens.',
  }),
  undefined,
  NO_OVERRIDES,
).definition;

const GIVER = real('Giver of Runes');
// SYNTHETIC: a colorless and a red instant that target a creature.
const zap = (name: string, manaCost: string) =>
  importCard(
    syntheticCard({
      name,
      manaCost,
      typeLine: 'Instant',
      oracleText: 'Destroy target creature.',
    }),
    undefined,
    NO_OVERRIDES,
  ).definition;
const VOID = zap('SYNTHETIC Void Zap', '{1}');
const RED = zap('SYNTHETIC Red Zap', '{R}');

const SKRELV = real('Skrelv, Defector Mite');
// SYNTHETIC: a red creature to block with.
const BRUTE = importCard(
  syntheticCard({
    name: 'SYNTHETIC Red Brute',
    manaCost: '{2}{R}',
    typeLine: 'Creature — Giant',
    oracleText: '',
    power: '3',
    toughness: '3',
  }),
  undefined,
  NO_OVERRIDES,
).definition;

const CADUCEUS = real('Caduceus, Staff of Hermes');

const TEZZERET = real('Tezzeret, Cruel Captain');
// SYNTHETIC: an artifact that is not a creature.
const TRINKET = importCard(
  syntheticCard({
    name: 'SYNTHETIC Trinket',
    manaCost: '{1}',
    typeLine: 'Artifact',
    oracleText: '',
  }),
  undefined,
  NO_OVERRIDES,
).definition;

const SEPHIROTH = real('Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel');
// SYNTHETIC: kills every creature that is not legendary.
const PURGE = importCard(
  syntheticCard({
    name: 'SYNTHETIC Purge',
    manaCost: '{B}',
    typeLine: 'Sorcery',
    oracleText: 'Destroy all nonlegendary creatures.',
  }),
  undefined,
  NO_OVERRIDES,
).definition;

// SYNTHETIC: kills one creature.
const KILL = importCard(
  syntheticCard({
    name: 'SYNTHETIC Kill',
    manaCost: '{B}',
    typeLine: 'Instant',
    oracleText: 'Destroy target creature.',
  }),
  undefined,
  NO_OVERRIDES,
).definition;

const WRATH = real("Avatar's Wrath");

// SYNTHETIC: an instant that can be cast from the graveyard too.
const AGAIN = importCard(
  syntheticCard({
    name: 'SYNTHETIC Again',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: 'You gain 1 life.\nFlashback {R}',
  }),
  undefined,
  NO_OVERRIDES,
).definition;

// SYNTHETIC: a creature with toxic 1 of its own, to be given another.
const VENOM = importCard(
  syntheticCard({
    name: 'SYNTHETIC Venom Mite',
    manaCost: '{W}',
    typeLine: 'Creature — Mite',
    oracleText: 'Toxic 1',
    power: '1',
    toughness: '1',
  }),
  undefined,
  NO_OVERRIDES,
).definition;

const CARDS = [
  VENOM,
  AGAIN,
  WRATH,
  KILL,
  SEPHIROTH,
  PURGE,
  TEZZERET,
  TRINKET,
  CADUCEUS,
  GLEAM,
  HALIYA,
  SUNBORN,
  ARDENT,
  MUSTER,
  GIVER,
  VOID,
  RED,
  SKRELV,
  BRUTE,
];
const LIBRARY = Array.from({ length: 20 }, () => 'Plains');

function table(
  configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  seats = 3,
) {
  let s = scenario({ seats });
  for (const card of CARDS) s = s.define(card);
  for (let i = 0; i < seats; i += 1) s = s.seat(i).library(...LIBRARY);
  return configure(s).at('precombatMain', { active: 0, turn: 3 }).build();
}

/** Answers ordering prompts and passes until nothing is on the stack. */
function settle(g: ScenarioGame): void {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
    else return;
  }
}

const seat = (g: ScenarioGame, n: number) => {
  const s = g.state.seats[n];
  if (s === undefined) throw new Error(`no seat ${n}`);
  return s;
};
const zoneNames = (g: ScenarioGame, ids: readonly ObjectId[]) =>
  ids.map((id) => {
    const card = g.state.objects[id]?.card;
    const instance = card === null || card === undefined ? undefined : g.state.cards[card];
    return instance === undefined
      ? ''
      : (g.state.definitions[instance.definition]?.faces[0]?.name ?? '');
  });
const onBattlefield = (g: ScenarioGame) => zoneNames(g, g.state.battlefield);
const castOptions = (g: ScenarioGame): PriorityOption[] => {
  const d = g.state.pending;
  return d?.kind === 'priority' ? d.options.filter((o) => o.kind === 'castSpell') : [];
};

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('Gleaming Splendor', () => {
  test('two different target players each draw a card', () => {
    const g = table((b) => b.seat(0).battlefield(GLEAM.name, 'Plains', 'Plains', 'Plains'), 4);
    g.act(0).activate(GLEAM.name, { targets: [{ player: 2 }, { player: 3 }], pay: true });
    settle(g);
    expect([0, 1, 2, 3].map((n) => seat(g, n).hand.length)).toEqual([0, 0, 1, 1]);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('the same player cannot be targeted twice', () => {
    const g = table((b) => b.seat(0).battlefield(GLEAM.name, 'Plains', 'Plains', 'Plains'));
    expect(() =>
      g.act(0).activate(GLEAM.name, { targets: [{ player: 1 }, { player: 1 }], pay: true }),
    ).toThrow();
  });
});

describe('Haliya, Guided by Light', () => {
  test.each([
    [3, 1],
    [2, 0],
  ])('after %i life gained the end step draws %i', (creatures, drawn) => {
    const g = table((b) =>
      b
        .seat(0)
        .hand(HALIYA.name)
        .hand(...Array.from({ length: creatures - 1 }, () => 'Sol Ring'))
        .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains'),
    );
    g.act(0).cast(HALIYA.name, { pay: true });
    settle(g);
    for (let i = 0; i < creatures - 1; i += 1) {
      g.act(0).cast(`Sol Ring[0]`, { pay: true });
      settle(g);
    }
    expect(seat(g, 0).life).toBe(40 + creatures);
    const before = seat(g, 0).hand.length;
    g.advanceTo('end');
    settle(g);
    expect(seat(g, 0).hand.length).toBe(before + drawn);
  });
});

describe('warp (CR 702.185a)', () => {
  test('cast for the warp cost, exiled at the end step, cast again only in a later turn', () => {
    const g = table((b) => b.seat(0).hand(ARDENT.name).battlefield('Mountain', 'Sol Ring'));
    g.act(0).cast(ARDENT.name, { alternative: 'warp', pay: true });
    settle(g);
    expect(onBattlefield(g)).toContain(ARDENT.name);
    g.advanceTo('end');
    settle(g);
    expect(onBattlefield(g)).not.toContain(ARDENT.name);
    expect(zoneNames(g, g.state.exile)).toContain(ARDENT.name);
    // Not in the turn it was exiled.
    expect(castOptions(g)).toEqual([]);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 6 });
    // Its owner's turn again: offered for its own cost, without the warp alternative.
    const offered = castOptions(g);
    expect(offered).toHaveLength(1);
    expect(offered[0]).not.toHaveProperty('alternative');
  });

  test('the ordinary cast stays on the battlefield', () => {
    const g = table((b) =>
      b.seat(0).hand(ARDENT.name).battlefield('Mountain', 'Mountain', 'Mountain'),
    );
    g.act(0).cast(ARDENT.name, { pay: true });
    settle(g);
    g.advanceTo('end');
    settle(g);
    expect(onBattlefield(g)).toContain(ARDENT.name);
  });

  test('a commander is not warped from the command zone', () => {
    const g = table((b) => b.seat(0).commander(SUNBORN.name).battlefield('Plains', 'Plains'));
    expect(castOptions(g)).toEqual([]);
  });

  test('Weftstalker Ardent damages each opponent as an artifact of its controller enters', () => {
    const g = table((b) => b.seat(0).hand('Sol Ring').battlefield('Mountain', ARDENT.name), 4);
    g.act(0).cast('Sol Ring', { pay: true });
    settle(g);
    expect([0, 1, 2, 3].map((n) => seat(g, n).life)).toEqual([40, 39, 39, 39]);
  });

  test('Exalted Sunborn, warped, doubles tokens', () => {
    const g = table((b) =>
      b.seat(0).hand(SUNBORN.name, MUSTER.name).battlefield('Plains', 'Plains', 'Plains', 'Plains'),
    );
    g.act(0).cast(SUNBORN.name, { alternative: 'warp', pay: true });
    settle(g);
    g.act(0).cast(MUSTER.name, { pay: true });
    settle(g);
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.card === null)).toHaveLength(4);
  });
});

describe('Giver of Runes', () => {
  const board = () =>
    table(
      (b) =>
        b
          .seat(0)
          .battlefield(GIVER.name)
          .battlefield('Grizzly Bears', { label: 'bear' })
          .seat(2)
          .hand(VOID.name, RED.name)
          .battlefield('Mountain', 'Mountain'),
      4,
    );

  test.each([
    ['colorless', VOID.name, RED.name],
    ['R', RED.name, VOID.name],
  ])('protection from %s stops %s from targeting and not %s', (choice, stopped, allowed) => {
    const g = board();
    g.act(0).activate(GIVER.name, { targets: ['bear'] });
    g.passAll();
    g.act(0).chooseOption(choice);
    expect(checkInvariants(g.state)).toEqual([]);
    g.act(0).pass();
    g.act(1).pass();
    expect(() => g.act(2).cast(stopped, { targets: ['bear'], pay: true })).toThrow();
    g.act(2).choose({ kind: 'cancel' });
    g.act(2).cast(allowed, { targets: ['bear'], pay: true });
    settle(g);
    expect(onBattlefield(g)).not.toContain('Grizzly Bears');
  });
});

describe('Skrelv, Defector Mite', () => {
  test('the chosen color: toxic, hexproof from it and no blockers of it', () => {
    const g = table((b) =>
      b
        .seat(0)
        .battlefield(SKRELV.name, 'Plains')
        .battlefield('Grizzly Bears', { label: 'bear' })
        .seat(1)
        .hand(RED.name)
        .battlefield('Mountain')
        .battlefield(BRUTE.name, { label: 'giant' }),
    );
    g.act(0).activate(SKRELV.name, { targets: ['bear'], pay: true });
    g.passAll();
    g.act(0).chooseOption('R');
    g.act(0).pass();
    expect(() => g.act(1).cast(RED.name, { targets: ['bear'], pay: true })).toThrow();
    g.act(1).choose({ kind: 'cancel' });
    g.act(1).pass();
    g.act(2).pass();
    expect(() =>
      g.playCombat({
        attack: [{ attacker: 'bear', target: { player: 1 } }],
        block: [{ blocker: 'giant', attacker: 'bear' }],
      }),
    ).toThrow();
    g.advanceTo('postcombatMain');
    expect(seat(g, 1).life).toBe(38);
    expect(seat(g, 1).poison).toBe(1);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('a granted toxic adds to the toxic the creature has', () => {
    const g = table((b) => b.seat(0).battlefield(SKRELV.name, 'Plains').battlefield(VENOM.name));
    g.act(0).activate(SKRELV.name, { targets: [VENOM.name], pay: true });
    g.passAll();
    g.act(0).chooseOption('B');
    g.playCombat({ attack: [{ attacker: VENOM.name, target: { player: 2 } }] });
    expect(seat(g, 2).poison).toBe(2);
  });
});

describe('Caduceus, Staff of Hermes', () => {
  const equipped = (life: number) =>
    table((b) =>
      b
        .seat(0)
        .life(life)
        .battlefield(CADUCEUS.name)
        .battlefield('Grizzly Bears', { label: 'bear' })
        .battlefield('Plains', 'Plains')
        .seat(1)
        .battlefield(BRUTE.name, { label: 'giant' }),
    );
  const attack = (g: ScenarioGame) => {
    g.act(0).activate(CADUCEUS.name, { targets: ['bear'], pay: true });
    g.passAll();
    g.playCombat({
      attack: [{ attacker: 'bear', target: { player: 1 } }],
      block: [{ blocker: 'giant', attacker: 'bear' }],
    });
  };

  test('at 30 or more life: +5/+5, indestructible, all damage prevented, lifelink', () => {
    const g = equipped(30);
    attack(g);
    g.expect.pt('bear', 7, 7);
    g.expect.zone('Grizzly Bears', 'battlefield');
    g.expect.zone(BRUTE.name, 'graveyard');
    expect(Object.values(g.state.objects).filter((o) => o.damage > 0)).toEqual([]);
    expect(seat(g, 0).life).toBe(37);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('below 30 life only lifelink: the creature takes the damage and dies', () => {
    const g = equipped(27);
    attack(g);
    g.expect.zone('Grizzly Bears', 'graveyard');
    expect(seat(g, 0).life).toBe(29);
  });

  test('lifelink reaching 30 with the damage: not prevented, but indestructible in time', () => {
    const g = equipped(29);
    attack(g);
    g.expect.zone('Grizzly Bears', 'battlefield');
    expect(seat(g, 0).life).toBe(31);
    expect(Object.values(g.state.objects).some((o) => o.damage === 3)).toBe(true);
  });
});

describe('Tezzeret, Cruel Captain', () => {
  test('the emblem: counters on an artifact, which becomes a 0/0 Robot creature once', () => {
    const g = table((b) =>
      b
        .seat(0)
        .battlefield(TEZZERET.name, { counters: { loyalty: 8 } })
        .battlefield(TRINKET.name, { label: 'trinket' }),
    );
    g.act(0).activate(TEZZERET.name, { ability: 3 });
    settle(g);
    g.advanceTo('beginningOfCombat');
    settle(g);
    g.expect.pt(TRINKET.name, 3, 3);
    g.expect.derived(TRINKET.name, { types: ['artifact', 'creature'], subtypes: ['Robot'] });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('the emblem on an artifact that is a creature already only adds the counters', () => {
    const g = table((b) =>
      b
        .seat(0)
        .battlefield(TEZZERET.name, { counters: { loyalty: 8 } })
        .battlefield(SKRELV.name),
    );
    g.act(0).activate(TEZZERET.name, { ability: 3 });
    settle(g);
    g.advanceTo('beginningOfCombat');
    settle(g);
    g.expect.pt(SKRELV.name, 4, 4);
    g.expect.derived(SKRELV.name, { subtypes: ['Phyrexian', 'Mite'] });
  });
});

describe('Sephiroth, Fabled SOLDIER', () => {
  test('the fourth death transforms it, which gives the emblem that drains on any death', () => {
    const g = table(
      (b) =>
        b
          .seat(0)
          .hand(PURGE.name, KILL.name)
          .battlefield(SEPHIROTH.name)
          .battlefield('Grizzly Bears', 'Grizzly Bears')
          .battlefield('Swamp', 'Swamp')
          .seat(1)
          .battlefield('Grizzly Bears', 'Grizzly Bears'),
      4,
    );
    g.act(0).cast(PURGE.name, { pay: true });
    const answer = () => {
      for (let i = 0; i < 80; i += 1) {
        const d = g.state.pending;
        if (d?.kind === 'orderTriggers')
          g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
        else if (d?.kind === 'targets') g.act(d.seat).chooseTargets({ player: 1 });
        else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
        else return;
      }
    };
    answer();
    expect(seat(g, 1).life).toBe(36);
    expect(seat(g, 0).life).toBe(44);
    const emblems = () =>
      Object.values(g.state.objects).filter((o) => o.zone === 'command' && o.card === null);
    expect(emblems()).toHaveLength(1);
    expect(emblems()[0]?.owner).toBe(0);
    g.expect.pt('Sephiroth, One-Winged Angel', 5, 5);
    // The angel has no dies trigger of its own: the drain that follows is the emblem's, and it sees Sephiroth die.
    g.act(0).cast(KILL.name, { targets: ['Sephiroth, One-Winged Angel'], pay: true });
    answer();
    expect(seat(g, 1).life).toBe(35);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe("Avatar's Wrath", () => {
  test('airbends the other creatures, their owners recast for {2}, and nothing from elsewhere', () => {
    const g = table(
      (b) =>
        b
          .seat(0)
          .hand(WRATH.name)
          .battlefield('Grizzly Bears', { label: 'mine' })
          .battlefield('Plains', 'Plains', 'Plains', 'Plains')
          .seat(1)
          .battlefield(BRUTE.name, { label: 'brute' })
          .battlefield('Mountain', 'Mountain')
          .seat(2)
          .battlefield(SKRELV.name),
      4,
    );
    g.act(0).cast(WRATH.name, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield');
    g.expect.zone(BRUTE.name, 'exile');
    g.expect.zone(SKRELV.name, 'exile');
    g.expect.zone(WRATH.name, 'exile');
    expect(checkInvariants(g.state)).toEqual([]);

    // Seat 1 cannot use it until a time it could cast a creature, and then only for {2}; it is not from their hand, so not before seat 0's next turn.
    const offers = () => {
      const d = g.state.pending;
      return d?.kind === 'priority'
        ? d.options.filter((o) => o.kind === 'castSpell' && o.alternative === 'airbend')
        : [];
    };
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(offers()).toEqual([]);
    // Seat 0's next turn has begun, so the lock is over; seat 1 casts its creature for {2} with two Mountains.
    g.advanceTo('precombatMain', { turn: 8 });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(offers()).toHaveLength(1);
    g.act(1).cast(BRUTE.name, { alternative: 'airbend', pay: true });
    g.passAll();
    g.expect.zone(BRUTE.name, 'battlefield');
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('until then the opponents cast from their hands only', () => {
    const g = table((b) =>
      b
        .seat(0)
        .hand(WRATH.name)
        .battlefield('Plains', 'Plains', 'Plains', 'Plains')
        .seat(1)
        .hand(AGAIN.name)
        .graveyard(AGAIN.name)
        .battlefield('Mountain', 'Mountain'),
    );
    g.act(0).cast(WRATH.name, { targets: [], pay: true });
    g.passAll();
    g.act(0).pass();
    const d = g.state.pending;
    if (d?.kind !== 'priority') throw new Error('no priority');
    expect(d.seat).toBe(1);
    const casts = d.options.filter((o) => o.kind === 'castSpell');
    expect(casts).toHaveLength(1);
    expect(casts[0]).not.toHaveProperty('alternative');
  });
});
