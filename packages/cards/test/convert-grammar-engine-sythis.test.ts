// Sythis, Harvest's Hand deck (issue 1132): the REAL cards of the golden corpus, read through the grammar only and played through applyAction. Stand-ins are the engine's
// real fixtures. Every opponent-facing case also holds with three seats (CR 101.4).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('Solitary Confinement', () => {
  const confinement = real('Solitary Confinement');

  const upkeep = (hand: readonly string[]) =>
    scenario()
      .define(confinement)
      .seat(0)
      .hand(...hand)
      .battlefield(confinement.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('end', { active: 1, turn: 2 })
      .build();

  test('upkeep: its controller may discard a card to keep it (CR 118.12a, 701.9)', () => {
    const g = upkeep([BEARS]);
    g.advanceTo('upkeep');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(confinement.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('upkeep: declining the discard sacrifices it', () => {
    const g = upkeep([BEARS]);
    g.advanceTo('upkeep');
    g.passAll();
    g.act(0).decline();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(confinement.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('upkeep: with an empty hand nobody is asked and it is sacrificed (CR 118.3)', () => {
    const g = upkeep([]);
    g.advanceTo('upkeep');
    g.passAll();
    g.expect.zone(confinement.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('skip your draw step: the controller draws no card', () => {
    const g = upkeep([BEARS]);
    g.advanceTo('upkeep');
    g.passAll();
    g.act(0).accept();
    g.advanceTo('precombatMain');
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  const targets = (g: ReturnType<typeof upkeep>, seat: number) => {
    g.act(seat).cast(`${BOLT}[0]`);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    return d.specs[0]?.legal ?? [];
  };

  test('you have shroud: neither an opponent nor its controller can target the player (CR 702.18a, 702.18b)', () => {
    const mine = scenario({ seats: 3 })
      .define(confinement)
      .seat(0)
      .battlefield(confinement.name, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const legal = targets(mine, 0);
    expect(legal.some((t) => t.kind === 'player' && t.seat === 0)).toBe(false);
    expect(legal.some((t) => t.kind === 'player' && t.seat === 1)).toBe(true);
    expect(legal.some((t) => t.kind === 'player' && t.seat === 2)).toBe(true);
    const theirs = scenario({ seats: 3 })
      .define(confinement)
      .seat(0)
      .battlefield(confinement.name)
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .seat(2)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    const theirLegal = targets(theirs, 1);
    expect(theirLegal.some((t) => t.kind === 'player' && t.seat === 0)).toBe(false);
    expect(theirLegal.some((t) => t.kind === 'player' && t.seat === 2)).toBe(true);
  });

  test('prevent all damage that would be dealt to you: combat damage from each opponent is prevented (CR 615.1)', () => {
    const g = scenario({ seats: 3 })
      .define(confinement)
      .seat(0)
      .life(20)
      .battlefield(confinement.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 0 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('the prevention covers the player only, not the permanents they control', () => {
    const g = scenario()
      .define(confinement)
      .seat(0)
      .battlefield(confinement.name, BEARS)
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ name: BEARS, seat: 0 }], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

describe("Karametra's Blessing", () => {
  const blessing = real("Karametra's Blessing");
  const rancor = real('Rancor');
  const eidolon = real('Hateful Eidolon');

  const cast = (target: string, setup: (b: ReturnType<typeof scenario>) => void = () => {}) => {
    const b = scenario({ seats: 3 })
      .define(blessing)
      .define(rancor)
      .define(eidolon)
      .seat(0)
      .hand(blessing.name)
      .battlefield('Plains');
    setup(b);
    const g = b.seat(1).seat(2).at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(blessing.name, { targets: [target], pay: true });
    g.passAll();
    return g;
  };

  test('a creature with no Aura and no enchantment type gets +2/+2 only', () => {
    const g = cast(BEARS, (b) => b.battlefield(BEARS));
    g.expect.pt(BEARS, 4, 4);
    g.expect.derived(BEARS, { keywords: [] });
    g.expect.invariants();
  });

  test('an enchanted creature also gains hexproof and indestructible (CR 303.4)', () => {
    const g = cast(BEARS, (b) =>
      b.battlefield(BEARS).battlefield(rancor.name, { attachedTo: BEARS }),
    );
    g.expect.pt(BEARS, 6, 4);
    g.expect.derived(BEARS, { keywords: ['trample', 'hexproof', 'indestructible'] });
    g.expect.invariants();
  });

  test('an enchantment creature also gains hexproof and indestructible (CR 205.2a)', () => {
    const g = cast(eidolon.name, (b) => b.battlefield(eidolon.name));
    g.expect.derived(eidolon.name, { keywords: ['lifelink', 'hexproof', 'indestructible'] });
    g.expect.invariants();
  });
});

describe('Kami of Transience', () => {
  const kami = real('Kami of Transience');
  const eidolon = real('Hateful Eidolon');

  /** Seat 0 holds the Kami in its graveyard; `owner` controls a Hateful Eidolon (an enchantment creature) that seat 0 bolts in its main phase. */
  const game = (owner: 0 | 1 | 2, bolt = true) => {
    const b = scenario({ seats: 3 })
      .define(kami)
      .define(eidolon)
      .seat(0)
      .graveyard(kami.name)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...FILLER);
    if (owner === 0) b.battlefield(eidolon.name);
    b.seat(1).library(...FILLER);
    if (owner === 1) b.battlefield(eidolon.name);
    b.seat(2).library(...FILLER);
    if (owner === 2) b.battlefield(eidolon.name);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    if (bolt) {
      g.act(0).cast(BOLT, { targets: [eidolon.name], pay: true });
      g.passAll();
      g.expect.zone(eidolon.name, 'graveyard', { seat: owner });
    }
    return g;
  };

  test('reads as trample, a cast trigger and an end step trigger with an intervening if', () => {
    const abilities = kami.faces[0]?.abilities ?? [];
    expect(abilities.map((a) => a.kind)).toEqual(['keyword', 'triggered', 'triggered']);
    const ast = JSON.stringify(abilities[2]);
    expect(ast).toContain('"intoYourGraveyard":true');
    expect(ast).toContain('"enchantment"');
  });

  test('an enchantment of yours died this turn: at the end step it may return to your hand (CR 603.4)', () => {
    const g = game(0);
    g.advanceTo('end');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.zone(kami.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('you may decline: it stays in the graveyard', () => {
    const g = game(0);
    g.advanceTo('end');
    g.passAll();
    g.act(0).decline();
    g.expect.zone(kami.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test("an opponent's enchantment went to their own graveyard: nothing happens (CR 400.3)", () => {
    for (const owner of [1, 2] as const) {
      const g = game(owner);
      g.advanceTo('end');
      g.passAll();
      g.expect.zone(kami.name, 'graveyard', { seat: 0 });
      g.expect.invariants();
    }
  });

  test('no enchantment went to your graveyard this turn: nothing happens', () => {
    const g = game(0, false);
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(kami.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

describe("Michiko's Reign of Truth // Portrait of Michiko", () => {
  const michiko = real("Michiko's Reign of Truth // Portrait of Michiko");
  const rancor = real('Rancor');
  const SAGA = "Michiko's Reign of Truth";
  const PORTRAIT = 'Portrait of Michiko';

  test('reads as a Saga front face with chapters I, II and III and a creature back face', () => {
    expect(michiko.layout).toBe('transform');
    expect(michiko.faces[0]?.finalChapter).toBe(3);
    const ast = JSON.stringify(michiko.faces[0]?.abilities?.[1]);
    expect(ast).toContain('"transformed":true');
    expect(ast).toContain('"controller":"you"');
  });

  test('chapter I: target creature gets +1/+1 for each artifact and/or enchantment you control', () => {
    const g = scenario({ seats: 3 })
      .define(michiko)
      .seat(0)
      .hand(michiko.name)
      .battlefield('Plains', 'Plains', BEARS, 'Sol Ring')
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(michiko.name, { pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets(BEARS);
    g.passAll();
    // The Saga itself and Sol Ring: two.
    g.expect.pt(BEARS, 4, 4);
    g.expect.counters(SAGA, { lore: 1 });
    g.expect.invariants();
  });

  test('chapter III: it is exiled and returns transformed as Portrait of Michiko under your control (CR 712.14a)', () => {
    const g = scenario({ seats: 3 })
      .define(michiko)
      .define(rancor)
      .seat(0)
      .battlefield(michiko.name, { counters: { lore: 2 } })
      .battlefield('Sol Ring', BEARS)
      .battlefield(rancor.name, { attachedTo: BEARS })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.advanceTo('precombatMain');
    g.passAll();
    const portraits = g.find({ name: PORTRAIT, zone: 'battlefield', seat: 0 });
    expect(portraits).toHaveLength(1);
    expect(g.state.exile).toHaveLength(0);
    g.expect.derived(PORTRAIT, {
      types: ['enchantment', 'creature'],
      subtypes: ['Human', 'Noble'],
    });
    // A 0/0 that counts itself (an enchantment creature), Sol Ring and Rancor.
    g.expect.pt(PORTRAIT, 3, 3);
    g.expect.invariants();
  });
});
