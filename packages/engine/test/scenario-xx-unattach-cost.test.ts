// "{R}, Unattach this Equipment: ..." (CR 701.3d, 118.3, 602.2b, 601.2h): unattaching the permanent with the ability is a cost, payable only while it is attached to a permanent
// (ruling 2020-08-07: "You can't pay the cost of unattaching Sunforger unless Sunforger is attached to a creature"). Pins: CR 118.3 (a cost that can't be paid can't be activated),
// CR 602.2b (costs are paid as the ability is activated, so it is unattached while the ability is on the stack), CR 701.3d (becomes unattached), CR 603.2 (a `becomesUnattached`
// trigger of the same Equipment sees the cost being paid), CR 704.5n (a host that left leaves the Equipment unattached, so the cost can't be paid), CR 302.6 (a {T} cost
// of an Equipment that is not a creature has no summoning sickness). Played at three seats. Cards are SYNTHETIC (src/cards/fixtures/synthetic-unattach-cost.ts).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import {
  type Ability,
  type CardDefinition,
  getLegalActions,
  syntheticCard,
  validateCard,
} from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const BLADE = 'SYNTHETIC Unattach Blade'; // {R}, Unattach: gain 3
const FREE = 'SYNTHETIC Unattach Free'; // Unattach: gain 1
const TAPPER = 'SYNTHETIC Unattach Tapper'; // {T}, Unattach: gain 2
const WATCHER = 'SYNTHETIC Unattach Watcher'; // whenever unattached: gain 1; {R}, Unattach: gain 3
const BEARS = 'Grizzly Bears';
const ABILITY = 1; // static, activated, equip keyword
const EQUIP = 3; // the equip ability the keyword expands to

const offered = (g: ScenarioGame, seat: number, name: string, index = ABILITY): boolean =>
  getLegalActions(g.state, seat).some(
    (a) => a.kind === 'activate' && a.object === g.id(name) && a.abilityIndex === index,
  );

const attachedGame = (equipment: string, ...lands: string[]) =>
  scenario({ seats: 3 })
    .seat(0)
    .life(10)
    .battlefield(BEARS)
    .battlefield(equipment, { attachedTo: BEARS })
    .battlefield(...lands)
    .seat(1)
    .seat(2);

describe('the cards are valid', () => {
  for (const name of [BLADE, FREE, TAPPER, WATCHER]) {
    test(name, () => {
      expect(validateCard(syntheticCard(name))).toEqual([]);
    });
  }
});

describe('where the cost may stand (CR 602.2b)', () => {
  const probe = (
    abilities: readonly Ability[],
    additionalCosts?: CardDefinition['faces'][0]['additionalCosts'],
  ) =>
    singleFace({
      name: 'SYNTHETIC Unattach Probe',
      manaCost: ['1'],
      types: ['artifact'],
      subtypes: ['Equipment'],
      colors: [],
      colorIdentity: [],
      oracleText: '',
      abilities,
      ...(additionalCosts === undefined ? {} : { additionalCosts }),
    });
  const refused = (card: CardDefinition): string =>
    validateCard(card)
      .map((i) => i.message)
      .join('\n');
  const gain1 = { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } as const;

  test('an ordinary activated ability may have it', () => {
    const card = probe([{ kind: 'activated', cost: [{ kind: 'unattachThis' }], effect: gain1 }]);
    expect(validateCard(card)).toEqual([]);
  });

  test('a mana ability may not: a mana ability of an Equipment has no such cost in the engine', () => {
    const card = probe([
      {
        kind: 'mana',
        cost: [{ kind: 'unattachThis' }],
        production: { kind: 'fixed', mana: ['R'] },
      } as unknown as Ability,
    ]);
    expect(refused(card)).toContain('unattachThis');
  });

  test('it needs the battlefield: not an ability that works from the graveyard', () => {
    const card = probe([
      {
        kind: 'activated',
        cost: [{ kind: 'unattachThis' }],
        effect: gain1,
        functionsIn: 'graveyard',
      },
    ]);
    expect(refused(card)).toContain('unattachThis');
  });

  test('a spell may not have it as an additional cost', () => {
    const card = probe([], [{ kind: 'unattachThis' }]);
    expect(refused(card)).toContain('unattachThis');
  });
});

describe('the cost is payable only while the Equipment is attached (ruling 2020-08-07, CR 118.3)', () => {
  test('unattached with the mana to pay: not offered', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(BEARS, BLADE, 'Mountain')
      .seat(1)
      .seat(2)
      .build();
    expect(offered(g, 0, BLADE)).toBe(false);
  });

  test('attached to a creature with the mana to pay: offered', () => {
    const g = attachedGame(BLADE, 'Mountain').build();
    expect(offered(g, 0, BLADE)).toBe(true);
  });

  test('attached but the mana of the cost is missing: not offered', () => {
    const g = attachedGame(BLADE, 'Plains').build();
    expect(offered(g, 0, BLADE)).toBe(false);
  });

  test('a cost of nothing else is offered attached and not unattached', () => {
    const attached = attachedGame(FREE).build();
    expect(offered(attached, 0, FREE)).toBe(true);
    const loose = scenario({ seats: 3 }).seat(0).battlefield(BEARS, FREE).seat(1).seat(2).build();
    expect(offered(loose, 0, FREE)).toBe(false);
  });

  test('when its host dies it becomes unattached (CR 704.5n) and the cost can no longer be paid', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand('Murder')
      .battlefield('Swamp', { count: 3 })
      .battlefield('Mountain')
      .battlefield(BEARS)
      .battlefield(BLADE, { attachedTo: BEARS })
      .seat(1)
      .seat(2)
      .build();
    expect(offered(g, 0, BLADE)).toBe(true);
    g.act(0).cast('Murder', { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.attached(BLADE, null);
    expect(offered(g, 0, BLADE)).toBe(false);
  });

  test('only the controller of the Equipment may activate it, whoever controls the creature', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield('Mountain')
      .seat(1)
      .battlefield(BEARS)
      .battlefield(BLADE, { attachedTo: BEARS })
      .seat(2)
      .build();
    expect(offered(g, 0, BLADE)).toBe(false);
  });
});

describe('paying it (CR 602.2b, 701.3d)', () => {
  test('the Equipment is unattached as the ability is activated, before it resolves; the effect then happens', () => {
    const g = attachedGame(BLADE, 'Mountain').build();
    g.expect.pt(BEARS, 4, 2);
    const mark = g.mark();
    g.act(0).activate(BLADE, { ability: ABILITY, pay: true });
    // The ability is on the stack and the cost is already paid: the Equipment is loose and the creature lost its bonus.
    g.expect.attached(BLADE, null);
    g.expect.pt(BEARS, 2, 2);
    g.expect.life(0, 10);
    expect(g.events.slice(mark).filter((e) => e.kind === 'unattached')).toEqual([
      { kind: 'unattached', object: g.id(BLADE), from: g.id(BEARS), reason: 'cost' },
    ]);
    g.passAll();
    g.expect.life(0, 13);
    g.expect.zone(BLADE, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the mana is spent with it', () => {
    const g = attachedGame(BLADE, 'Mountain', 'Plains').build();
    g.act(0).activate(BLADE, { ability: ABILITY, pay: true });
    expect(g.object('Mountain').tapped).toBe(true);
    expect(g.object('Plains').tapped).toBe(false);
  });

  test('it cannot be activated twice: the second needs it attached again', () => {
    const g = attachedGame(BLADE, 'Mountain', 'Mountain').build();
    g.act(0).activate(BLADE, { ability: ABILITY, pay: true });
    expect(offered(g, 0, BLADE)).toBe(false);
    g.passAll();
    expect(offered(g, 0, BLADE)).toBe(false);
    // It is equipped again with equip {1}, and then it can be paid again.
    expect(offered(g, 0, BLADE, EQUIP)).toBe(true);
  });

  test('a cost of nothing but the unattach is paid with no mana', () => {
    const g = attachedGame(FREE).build();
    g.expect.pt(BEARS, 3, 2);
    g.act(0).activate(FREE, { ability: ABILITY, pay: true });
    g.expect.attached(FREE, null);
    g.expect.pt(BEARS, 2, 2);
    g.passAll();
    g.expect.life(0, 11);
  });

  test('with {T}: the Equipment taps and unattaches (no summoning sickness for a noncreature)', () => {
    const g = attachedGame(TAPPER).build();
    g.act(0).activate(TAPPER, { ability: ABILITY, pay: true });
    expect(g.object(TAPPER).tapped).toBe(true);
    g.expect.attached(TAPPER, null);
    g.passAll();
    g.expect.life(0, 12);
  });

  test('with {T}: a tapped Equipment cannot pay it though it is attached', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(BEARS)
      .battlefield(TAPPER, { attachedTo: BEARS, tapped: true })
      .seat(1)
      .seat(2)
      .build();
    expect(offered(g, 0, TAPPER)).toBe(false);
  });

  test('its own "becomes unattached" trigger sees the cost being paid (CR 701.3d)', () => {
    const g = attachedGame(WATCHER, 'Mountain').build();
    g.act(0).activate(WATCHER, { ability: 1, pay: true });
    g.passAll(); // the trigger, then the ability
    g.expect.life(0, 14);
    g.expect.invariants();
  });

  test('works the same on every seat: the second opponent is not involved', () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .life(20)
      .battlefield(BEARS)
      .battlefield(TAPPER, { attachedTo: BEARS })
      .seat(1)
      .life(20)
      .battlefield('Isamaru, Hound of Konda')
      .battlefield(FREE, { attachedTo: 'Isamaru, Hound of Konda' })
      .seat(2)
      .seat(3)
      .at('precombatMain', { active: 1, priority: 1 })
      .build();
    expect(offered(g, 0, TAPPER)).toBe(false); // seat 0 has no priority
    g.act(1).activate(FREE, { ability: ABILITY, pay: true });
    g.expect.attached(FREE, null);
    g.passAll();
    g.expect.life(1, 21);
    g.expect.life(0, 20);
    g.expect.attached(TAPPER, BEARS);
  });
});
