// "Whenever ~ blocks a creature, destroy that creature at end of combat" and its attacker and "that creature" siblings (the delayed `destroy` of `delayedTrigger`): a delayed
// triggered ability made as the trigger resolves, about the creature the trigger names (`triggerSources`: the creature blocked or the blocker, `triggerSubject`: the creature the
// event is about), bound as it is created, firing at the beginning of the end of combat step (SYNTHETIC cards, written as AST).
// Pins: CR 603.7 and 603.7c (a delayed triggered ability names an object as it is created: one that left and came back is a new object, CR 400.7, and is not found), CR 603.7e (it
// exists whatever happens to its source), CR 511.1 (the end of combat step), CR 702.7b (first strike), CR 509.3b and CR 509.3d (the blocking triggers). The text of CR 603.7c was not
// in the worktree, so no rule was looked up here.
import { describe, expect, test } from 'vitest';
import { kw, singleFace } from '../src/cards/fixtures/helpers';
import {
  type Ability,
  type CardDefinition,
  type Effect,
  type ObjectFilter,
  type Trigger,
  validateCard,
} from '../src/index';
import { scenario } from '../src/testing/index';

const SOURCES = { kind: 'triggerSources' } as const;
const SUBJECT = { kind: 'triggerSubject' } as const;
const NONBLACK: ObjectFilter = { types: ['creature'], notColors: ['B'] };
const LATER: Effect = {
  kind: 'delayedTrigger',
  at: { step: 'combatEnd', whose: 'each' },
  effect: { kind: 'destroy', objects: SOURCES },
};

const creature = (
  name: string,
  power: number,
  toughness: number,
  color: 'G' | 'B' | 'R',
  abilities: readonly Ability[] = [],
): CardDefinition =>
  singleFace({
    name,
    manaCost: ['1', color],
    types: ['creature'],
    subtypes: ['Construct'],
    colors: [color === 'G' ? 'G' : color === 'B' ? 'B' : 'R'],
    colorIdentity: [color === 'G' ? 'G' : color === 'B' ? 'B' : 'R'],
    power,
    toughness,
    oracleText: '',
    abilities,
  });

const on = (trigger: Trigger, effect: Effect): Ability => ({ kind: 'triggered', trigger, effect });
const blocksNonblack = (effect: Effect): Ability =>
  on(
    { kind: 'blocks', what: { kind: 'this' }, blocksCreature: true, blockedFilter: NONBLACK },
    effect,
  );
const blockedByNonblack = (effect: Effect): Ability =>
  on({ kind: 'becomesBlockedBy', what: { kind: 'this' }, by: NONBLACK }, effect);

const BASILISK = creature('SYNTHETIC Basilisk Blocker', 1, 4, 'G', [blocksNonblack(LATER)]);
const FIRST_STRIKE_BASILISK = creature('SYNTHETIC Quick Basilisk', 2, 4, 'G', [
  kw('firstStrike'),
  blocksNonblack(LATER),
]);
const ATTACKING_BASILISK = creature('SYNTHETIC Basilisk Attacker', 1, 4, 'G', [
  blockedByNonblack(LATER),
]);
const BEAR = creature('SYNTHETIC Green Bear', 2, 2, 'G');
const IMP = creature('SYNTHETIC Black Imp', 2, 2, 'B');
const BRUTE = creature('SYNTHETIC First Strike Brute', 5, 5, 'R', [kw('firstStrike')]);
// "Whenever a creature an opponent controls attacks, destroy it at end of combat": the creature the event is about.
const WARDEN = creature('SYNTHETIC Combat Warden', 1, 1, 'G', [
  on(
    { kind: 'attacks', what: { types: ['creature'], controller: 'opponent' } },
    {
      kind: 'delayedTrigger',
      at: { step: 'combatEnd', whose: 'each' },
      effect: { kind: 'destroy', objects: SUBJECT },
    },
  ),
]);

const instant = (name: string, effect: Effect): CardDefinition =>
  singleFace({
    name,
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: '',
    spell: {
      targets: [
        { id: 't1', min: 1, max: 1, what: { kind: 'object', filter: { types: ['creature'] } } },
      ],
      effect,
    },
  });
const TARGET = { kind: 'target', id: 't1' } as const;
const BLACKEN = instant('SYNTHETIC Blacken', {
  kind: 'setColors',
  objects: TARGET,
  colors: ['B'],
  duration: 'permanent',
});
const BLINK = instant('SYNTHETIC Blink', {
  kind: 'sequence',
  effects: [
    { kind: 'exile', objects: TARGET },
    { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield', controller: 'owner' },
  ],
});

const CARDS = [
  BASILISK,
  FIRST_STRIKE_BASILISK,
  ATTACKING_BASILISK,
  BEAR,
  IMP,
  BRUTE,
  WARDEN,
  BLACKEN,
  BLINK,
];
const LIBRARY = ['Island', 'Island', 'Island', 'Island'];

function build(setup: (b: ReturnType<typeof scenario>) => void, seats: 2 | 3 = 2) {
  const b = scenario({ seats });
  for (const card of CARDS) b.define(card);
  setup(b);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('the cards are valid, and the delayed destroy names only the object of the trigger', () => {
  test.each(CARDS)('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('refused: a delayed destroy of something else, or of the trigger objects where there are none', () => {
    const wrong = (trigger: Trigger, objects: object) =>
      validateCard(
        creature('SYNTHETIC Wrong', 1, 1, 'G', [
          on(trigger, {
            kind: 'delayedTrigger',
            at: { step: 'combatEnd', whose: 'each' },
            effect: { kind: 'destroy', objects } as Effect,
          }),
        ]),
      );
    // `this` is the permanent with the ability, which the engine's own delayed abilities already cover: not a card's wording
    expect(
      wrong({ kind: 'blocks', what: { kind: 'this' } }, { kind: 'this' }).length,
    ).toBeGreaterThan(0);
    // `triggerSources` needs a trigger that has sources
    expect(
      wrong({ kind: 'blocks', what: { kind: 'this' } }, { kind: 'triggerSources' }).length,
    ).toBeGreaterThan(0);
    expect(wrong({ kind: 'attacks', what: { kind: 'this' } }, { kind: 'triggerSubject' })).toEqual(
      [],
    );
    expect(
      wrong(
        { kind: 'blocks', what: { kind: 'this' }, blocksCreature: true },
        { kind: 'triggerSources' },
      ),
    ).toEqual([]);
    expect(
      wrong(
        { kind: 'becomesBlockedBy', what: { kind: 'this' }, by: { types: ['creature'] } },
        {
          kind: 'triggerSources',
        },
      ),
    ).toEqual([]);
  });
});

describe('"Whenever ~ blocks a creature, destroy that creature at end of combat" (CR 509.3b, 603.7, 511.1)', () => {
  const blockerGame = (attacker: CardDefinition) =>
    build((b) => {
      b.seat(0)
        .battlefield(attacker.name)
        .library(...LIBRARY);
      b.seat(1)
        .battlefield(BASILISK.name)
        .library(...LIBRARY);
    });
  const toBlock = (g: ReturnType<typeof blockerGame>, attacker: CardDefinition) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack(attacker.name);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: BASILISK.name, attacker: attacker.name }]);
  };

  test('the creature blocked is destroyed as the end of combat step begins, not before', () => {
    const g = blockerGame(BEAR);
    toBlock(g, BEAR);
    // the trigger waits for the blockers to be declared, then makes the delayed ability as it resolves
    g.expect.stack([`${BASILISK.name} (ability)`]);
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('combatDamage');
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0 });
    g.advanceTo('endOfCombat');
    // the delayed ability triggered as the step began and waits on the stack
    g.expect.stack([`${BASILISK.name} (ability)`]);
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0 });
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.zone(BASILISK.name, 'battlefield', { seat: 1 });
    expect(g.state.delayedTriggers).toEqual([]);
    g.expect.invariants();
  });

  test('a creature the filter does not name (a black one) makes no delayed ability', () => {
    const g = blockerGame(IMP);
    toBlock(g, IMP);
    g.expect.stack([]);
    expect(g.state.delayedTriggers).toEqual([]);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(IMP.name, 'battlefield', { seat: 0 });
  });

  test('the creature is destroyed even if it has turned black since (only the filter at trigger time matters)', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(BEAR.name)
        .hand(BLACKEN.name)
        .battlefield('Island')
        .library(...LIBRARY);
      b.seat(1)
        .battlefield(BASILISK.name)
        .library(...LIBRARY);
    });
    toBlock(g, BEAR);
    g.passAll();
    g.act(0).cast(BLACKEN.name, { targets: [{ name: BEAR.name }], pay: true });
    g.passAll();
    g.expect.derived(BEAR.name, { colors: ['B'] });
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
  });

  test('a creature that left and came back is a new object and is not destroyed (CR 603.7c, 400.7)', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(BEAR.name)
        .hand(BLINK.name)
        .battlefield('Island')
        .library(...LIBRARY);
      b.seat(1)
        .battlefield(BASILISK.name)
        .library(...LIBRARY);
    });
    toBlock(g, BEAR);
    g.passAll();
    const before = g.id(BEAR.name);
    g.act(0).cast(BLINK.name, { targets: [{ name: BEAR.name }], pay: true });
    g.passAll();
    expect(g.id(BEAR.name)).not.toBe(before);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0 });
  });

  test('the creature is destroyed even if the blocker died first: first strike leaves the delayed ability intact (CR 603.7e)', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(BRUTE.name)
        .library(...LIBRARY);
      b.seat(1)
        .battlefield(BASILISK.name)
        .library(...LIBRARY);
    });
    toBlock(g, BRUTE);
    g.passAll();
    g.advanceTo('firstStrikeDamage');
    g.expect.zone(BASILISK.name, 'graveyard', { seat: 1 });
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(BRUTE.name, 'graveyard', { seat: 0 });
  });

  test('a blocker with first strike that kills the attacker first: the delayed ability waits for the end of combat and finds nothing', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(BEAR.name)
        .library(...LIBRARY);
      b.seat(1)
        .battlefield(FIRST_STRIKE_BASILISK.name)
        .library(...LIBRARY);
    });
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEAR.name);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: FIRST_STRIKE_BASILISK.name, attacker: BEAR.name }]);
    g.passAll();
    g.advanceTo('firstStrikeDamage');
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('endOfCombat');
    g.passAll();
    expect(g.state.delayedTriggers).toEqual([]);
    g.expect.zone(FIRST_STRIKE_BASILISK.name, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});

describe('"Whenever ~ becomes blocked by a creature, destroy that creature at end of combat" (CR 509.3d)', () => {
  test('each blocker the filter names is destroyed at end of combat, a black one is not', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(ATTACKING_BASILISK.name)
        .library(...LIBRARY);
      b.seat(1)
        .battlefield(BEAR.name, IMP.name)
        .library(...LIBRARY);
    });
    g.advanceTo('declareAttackers');
    g.act(0).attack(ATTACKING_BASILISK.name);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([
      { blocker: BEAR.name, attacker: ATTACKING_BASILISK.name },
      { blocker: IMP.name, attacker: ATTACKING_BASILISK.name },
    ]);
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(1);
    // the attacker is blocked by two: its controller divides its damage
    g.passAll();
    g.act(0).defaultDamage();
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 1 });
    g.expect.zone(IMP.name, 'battlefield', { seat: 1 });
  });
});

describe('"destroy it at end of combat" about the creature the event is about (triggerSubject)', () => {
  test('each creature that attacks the controller of the warden is destroyed at end of combat', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(BEAR.name, IMP.name)
        .library(...LIBRARY);
      b.seat(1)
        .battlefield(WARDEN.name)
        .library(...LIBRARY);
    });
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEAR.name, IMP.name]);
    g.act(1).orderTriggers(0, 1);
    g.passAll();
    g.advanceTo('endOfCombat');
    g.act(1).orderTriggers(0, 1);
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.zone(IMP.name, 'graveyard', { seat: 0 });
    g.expect.zone(WARDEN.name, 'battlefield', { seat: 1 });
  });
});

describe('with three seats', () => {
  test('two attackers blocked by two defenders: each blocker destroys the attacker it blocked, and only that one', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(BEAR.name, IMP.name, BRUTE.name)
        .library(...LIBRARY);
      b.seat(1)
        .battlefield(BASILISK.name)
        .library(...LIBRARY);
      b.seat(2)
        .battlefield(BASILISK.name)
        .library(...LIBRARY);
    }, 3);
    const blocker = (seat: 1 | 2) => ({ name: BASILISK.name, zone: 'battlefield' as const, seat });
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: BEAR.name, target: { player: 1 } },
      { attacker: BRUTE.name, target: { player: 2 } },
      { attacker: IMP.name, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: blocker(1), attacker: BEAR.name }]);
    g.act(2).declareBlockers([{ blocker: blocker(2), attacker: BRUTE.name }]);
    g.passAll();
    // one delayed ability for each blocker that blocked a nonblack creature, each controlled by the controller of its blocker
    expect(g.state.delayedTriggers.map((d) => d.controller).sort()).toEqual([1, 2]);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.zone(BRUTE.name, 'graveyard', { seat: 0 });
    g.expect.zone(IMP.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

// "Whenever ~ deals combat damage to a creature, destroy that creature (at end of combat)" (Ohran Viper, Phage the Untouchable): "that creature" is the creature the combat damage was
// dealt to (`triggerDamagedObject`, CR 510.2, 603.2), never the source. CR 603.7c (checked with `pnpm rule`): a delayed ability that refers to an object won't affect it once it left the
// zone it was expected in; one that left and returned is a new object (CR 400.7).
const DAMAGED = { kind: 'triggerDamagedObject' } as const;
const hitsACreature = (effect: Effect): Ability =>
  on({ kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'creature' }, effect);
const VIPER = creature('SYNTHETIC Venom Viper', 1, 3, 'G', [
  hitsACreature({
    kind: 'delayedTrigger',
    at: { step: 'combatEnd', whose: 'each' },
    effect: { kind: 'destroy', objects: DAMAGED },
  }),
]);
const STINGER = creature('SYNTHETIC Venom Stinger', 1, 3, 'G', [
  hitsACreature({ kind: 'destroy', objects: DAMAGED }),
]);
const WALL = creature('SYNTHETIC Thick Wall', 0, 5, 'R');

describe('"that creature" of a trigger about combat damage dealt to a creature (triggerDamagedObject)', () => {
  const viperGame = (viper: CardDefinition, seats: 2 | 3 = 2, defenderHand?: string) => {
    const b = scenario({ seats });
    for (const card of [...CARDS, VIPER, STINGER, WALL]) b.define(card);
    b.seat(0)
      .battlefield(viper.name)
      .library(...LIBRARY);
    const defender = b
      .seat(1)
      .battlefield(WALL.name, 'Island')
      .library(...LIBRARY);
    if (defenderHand !== undefined) defender.hand(defenderHand);
    if (seats === 3) b.seat(2).library(...LIBRARY);
    return b.at('precombatMain', { active: 0 }).build();
  };
  const attackIntoWall = (g: ReturnType<typeof viperGame>, viper: CardDefinition) => {
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: viper.name, target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: WALL.name, attacker: viper.name }]);
    g.passAll();
    g.advanceTo('combatDamage');
  };

  test('the cards are valid; the object is refused in a trigger about damage to a player', () => {
    expect(validateCard(VIPER)).toEqual([]);
    expect(validateCard(STINGER)).toEqual([]);
    const wrong = creature('SYNTHETIC Wrong Viper', 1, 1, 'G', [
      on(
        { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
        { kind: 'destroy', objects: DAMAGED },
      ),
    ]);
    expect(validateCard(wrong).length).toBeGreaterThan(0);
  });

  test('the blocker it damaged survives the damage and is destroyed as the end of combat step begins (three seats)', () => {
    const g = viperGame(VIPER, 3);
    attackIntoWall(g, VIPER);
    g.expect.stack([`${VIPER.name} (ability)`]);
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.expect.zone(WALL.name, 'battlefield', { seat: 1 });
    g.advanceTo('endOfCombat');
    g.expect.stack([`${VIPER.name} (ability)`]);
    g.passAll();
    g.expect.zone(WALL.name, 'graveyard', { seat: 1 });
    g.expect.zone(VIPER.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a creature that left the battlefield and came back before end of combat is a new object and is not destroyed (CR 603.7c, 400.7)', () => {
    // the defender blinks the creature that was dealt damage in the combat damage step
    const h = viperGame(VIPER, 2, BLINK.name);
    attackIntoWall(h, VIPER);
    h.passAll();
    expect(h.state.delayedTriggers).toHaveLength(1);
    const before = h.id(WALL.name);
    h.act(0).pass();
    h.act(1).cast(BLINK.name, { targets: [{ name: WALL.name }], pay: true });
    h.passAll();
    expect(h.id(WALL.name)).not.toBe(before);
    h.advanceTo('endOfCombat');
    h.passAll();
    h.expect.zone(WALL.name, 'battlefield', { seat: 1 });
    expect(h.state.delayedTriggers).toEqual([]);
    h.expect.invariants();
  });

  test('without a delay, the creature dealt damage is destroyed at once, and the source is not', () => {
    const g = viperGame(STINGER);
    attackIntoWall(g, STINGER);
    g.passAll();
    g.expect.zone(WALL.name, 'graveyard', { seat: 1 });
    g.expect.zone(STINGER.name, 'battlefield', { seat: 0 });
  });
});
