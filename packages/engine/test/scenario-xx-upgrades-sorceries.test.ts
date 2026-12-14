// The sorceries of the Upgrades Unleashed Neon Dynasty Commander deck. "Each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into
// their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their
// library in a random order." (`shuffleOwnedRevealUntil`, Collision of Realms). Pins: CR 701.24, 701.20a, 110.2a, 401.4, 401.5, 101.4, 111.7, 903.9b and 3 seats. The cards are SYNTHETIC
// (src/cards/fixtures/synthetic-upgrades-sorceries.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const COLLISION = 'SYNTHETIC Collision Round';
const MAKER = 'SYNTHETIC Token Sorcery';
const BEARS = 'Grizzly Bears';
const LANDS = Array.from({ length: 6 }, () => 'Plains');

const revealed = (g: ScenarioGame, seat: number): string[] =>
  g.events.flatMap((e) => (e.kind === 'cardsRevealed' && e.seat === seat ? [...e.names] : []));
const creaturesOf = (g: ScenarioGame, seat: number): number =>
  g.state.battlefield.filter((id) => {
    const o = g.state.objects[id];
    return o?.owner === seat && o.card !== null && o.token === null;
  }).length;
const libraryLength = (g: ScenarioGame, seat: number): number =>
  g.state.seats[seat]?.library.length ?? 0;

describe('the card is valid', () => {
  test(COLLISION, () => {
    expect(validateCard(syntheticCard(COLLISION))).toEqual([]);
  });
});

describe('each player shuffles their creatures into their library, those who shuffled a nontoken one reveal until a creature (CR 701.24, 701.20a)', () => {
  interface Mine {
    readonly perms?: readonly string[];
    readonly library: readonly string[];
  }
  /** Seat 0 casts the sorcery, paid from its pool; `others` are the seats after it. */
  function collide(first: Mine, ...others: readonly Mine[]): ScenarioGame {
    const all = [first, ...others];
    let b = scenario({ seats: all.length }).seed(3);
    all.forEach((m, i) => {
      b = b.seat(i);
      if (i === 0) b = b.hand(COLLISION).pool('RRRRR');
      if ((m.perms ?? []).length > 0) b = b.battlefield(...(m.perms ?? []));
      b = b.library(...m.library);
    });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(COLLISION, { pay: true });
    g.passAll();
    return g;
  }

  test('a player with a nontoken creature reveals down to a creature card, which enters; the rest go to the bottom', () => {
    // Plains, Plains, Bears: whichever order the shuffle makes, the card revealed last is the Bears, the only creature card in the library.
    const g = collide({ library: [...LANDS], perms: [BEARS] }, { library: [...LANDS] });
    const seen = revealed(g, 0);
    expect(seen.at(-1)).toBe(BEARS);
    expect(seen.slice(0, -1).every((n) => n === 'Plains')).toBe(true);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(creaturesOf(g, 0)).toBe(1);
    // 6 Plains + the Bears shuffled in, minus the Bears put onto the battlefield.
    expect(libraryLength(g, 0)).toBe(6);
    expect(revealed(g, 1)).toEqual([]);
    expect(libraryLength(g, 1)).toBe(6);
    g.expect.invariants();
  });

  test('the revealed lands under the creature are not lost: they stay in the library, on the bottom', () => {
    const g = collide({ library: [...LANDS], perms: [BEARS] }, { library: [...LANDS] });
    // Every card revealed that was not the creature is now at the bottom (the last positions) of the library.
    const seen = revealed(g, 0);
    const lands = seen.length - 1;
    const library = g.state.seats[0]?.library ?? [];
    const bottom = library.slice(library.length - lands);
    expect(
      bottom.every(
        (id) => g.state.objects[id] !== undefined && g.state.objects[id]?.zone === 'library',
      ),
    ).toBe(true);
    g.expect.invariants();
  });

  test('a player whose only creature is a token reveals nothing: the token ceases to exist in the library (CR 111.7)', () => {
    const g = scenario()
      .seat(0)
      .hand(COLLISION, MAKER)
      .pool('RRRRRRR')
      .library(BEARS, ...LANDS)
      .seat(1)
      .library(...LANDS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MAKER, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Citizen', seat: 0 })).toHaveLength(1);
    g.act(0).cast(COLLISION, { pay: true });
    g.passAll();
    expect(revealed(g, 0)).toEqual([]);
    expect(g.find({ name: 'Citizen' })).toHaveLength(0);
    // The token is not a card: it does not stay in the library.
    expect(libraryLength(g, 0)).toBe(7);
    g.expect.invariants();
  });

  test('a player with no creature reveals nothing', () => {
    const g = collide(
      { library: [BEARS, ...LANDS] },
      { library: [BEARS, ...LANDS], perms: [BEARS] },
    );
    expect(revealed(g, 0)).toEqual([]);
    expect(libraryLength(g, 0)).toBe(7);
    expect(revealed(g, 1).length).toBeGreaterThan(0);
    g.expect.invariants();
  });

  test('with three seats: each player who shuffled a nontoken creature reveals from their own library', () => {
    const g = collide(
      { library: [...LANDS], perms: [BEARS] },
      { library: [...LANDS], perms: [] },
      { library: [...LANDS], perms: [BEARS, BEARS] },
    );
    expect(revealed(g, 0).at(-1)).toBe(BEARS);
    expect(revealed(g, 1)).toEqual([]);
    expect(revealed(g, 2).at(-1)).toBe(BEARS);
    // Seat 2 owned two Bears and puts one back onto the battlefield; the other stays in its library.
    expect(creaturesOf(g, 2)).toBe(1);
    expect(creaturesOf(g, 0)).toBe(1);
    expect(libraryLength(g, 2)).toBe(7);
    g.expect.invariants();
  });

  test('a commander its owner puts into the command zone was not shuffled into the library: its owner reveals nothing (CR 903.9b)', () => {
    const g = scenario()
      .seat(0)
      .hand(COLLISION)
      .pool('RRRRR')
      .battlefield(BEARS, { commander: true })
      .library(...LANDS)
      .seat(1)
      .library(...LANDS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(COLLISION, { pay: true });
    g.passAll();
    g.act(0).sendToCommandZone();
    g.passAll();
    g.expect.zone(BEARS, 'command', { seat: 0 });
    expect(revealed(g, 0)).toEqual([]);
    g.expect.invariants();
  });

  test('a commander its owner shuffles into the library counts: its owner reveals', () => {
    const g = scenario()
      .seat(0)
      .hand(COLLISION)
      .pool('RRRRR')
      .battlefield(BEARS, { commander: true })
      .library(...LANDS)
      .seat(1)
      .library(...LANDS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(COLLISION, { pay: true });
    g.passAll();
    g.act(0).declineCommandZone();
    g.passAll();
    expect(revealed(g, 0).at(-1)).toBe(BEARS);
    g.expect.invariants();
  });
});

describe('for each of up to X target creatures, create an Aura token attached to that creature (CR 608.2c, 303.4f)', () => {
  const BLESS = 'SYNTHETIC Blessing Round';
  const BLESSING = 'Smoke Blessing';
  const BOLT = 'Lightning Bolt';
  /** The objects attached to the creature `host`. */
  const attachedTo = (g: ScenarioGame, host: string): string[] =>
    g.state.battlefield.filter((id) => g.state.objects[id]?.attachedTo === g.id(host));

  test('the card is valid, and attachToEachTarget goes only with an attachTo that is a target', () => {
    const card = syntheticCard(BLESS);
    expect(validateCard(card)).toEqual([]);
    const face = card.faces[0];
    const effect = face?.spell?.effect;
    if (face?.spell === undefined || effect?.kind !== 'createToken') throw new Error('shape');
    const without = { ...effect, attachTo: { kind: 'moved' as const } };
    const broken = {
      ...card,
      faces: [{ ...face, spell: { ...face.spell, effect: without } }],
    };
    expect(validateCard(broken).length).toBeGreaterThan(0);
  });

  function setup(seats: number) {
    let b = scenario({ seats })
      .seat(0)
      .hand(BLESS, BOLT)
      .pool('RRRRRRRR')
      .battlefield(BEARS, { label: 'bears0' })
      .library(...LANDS);
    for (let i = 1; i < seats; i += 1) {
      b = b
        .seat(i)
        .battlefield(BEARS, { label: `bears${i}` })
        .library(...LANDS);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('one token for each target, each attached to its own creature, whoever controls it', () => {
    const g = setup(3);
    g.act(0).cast(BLESS, { x: 3, targets: ['bears0', 'bears1', 'bears2'], pay: true });
    g.passAll();
    expect(g.find({ name: BLESSING })).toHaveLength(3);
    for (const host of ['bears0', 'bears1', 'bears2']) expect(attachedTo(g, host)).toHaveLength(1);
    // Every token is the caster's, not the controller of the creature it enchants (CR 111.2).
    for (const b of g.find({ name: BLESSING })) expect(g.state.objects[b.id]?.controller).toBe(0);
    g.expect.invariants();
  });

  test('up to X: fewer targets than X, or none, make fewer tokens', () => {
    const g = setup(3);
    g.act(0).cast(BLESS, { x: 3, targets: ['bears1'], pay: true });
    g.passAll();
    expect(g.find({ name: BLESSING })).toHaveLength(1);
    expect(attachedTo(g, 'bears1')).toHaveLength(1);
    const none = setup(2);
    none.act(0).cast(BLESS, { x: 0, pay: true });
    none.passAll();
    expect(none.find({ name: BLESSING })).toHaveLength(0);
    none.expect.zone(BLESS, 'graveyard', { seat: 0 });
  });

  test('a target that is gone as the spell resolves gets no token; the others do', () => {
    const g = setup(3);
    g.act(0).cast(BLESS, { x: 2, targets: ['bears1', 'bears2'], pay: true });
    // In response the creature of seat 2 dies (Lightning Bolt from seat 0).
    g.act(0).cast(BOLT, { targets: ['bears2'], pay: true });
    g.passAll();
    g.passAll();
    expect(g.find({ name: BLESSING })).toHaveLength(1);
    expect(attachedTo(g, 'bears1')).toHaveLength(1);
  });

  test('when the enchanted creature dies it deals 1 damage to its controller and the Aura’s controller makes a Treasure', () => {
    const g = setup(3);
    g.act(0).cast(BLESS, { x: 3, targets: ['bears0', 'bears1', 'bears2'], pay: true });
    g.passAll();
    const life = [0, 1, 2].map((s) => g.state.seats[s]?.life ?? 0);
    g.act(0).cast(BOLT, { targets: ['bears2'], pay: true });
    g.passAll();
    g.passAll();
    // Seat 2 controlled the creature that died (and it deals the damage to them); seat 0 controls the Aura and gets the Treasure.
    expect(g.state.seats[2]?.life).toBe((life[2] ?? 0) - 1);
    expect(g.state.seats[0]?.life).toBe(life[0]);
    expect(g.state.seats[1]?.life).toBe(life[1]);
    expect(g.find({ name: 'Treasure', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: 'Treasure', seat: 2 })).toHaveLength(0);
    // The Aura went to the graveyard with its creature; the other two stay.
    expect(g.find({ name: BLESSING })).toHaveLength(2);
    g.expect.invariants();
  });
});
