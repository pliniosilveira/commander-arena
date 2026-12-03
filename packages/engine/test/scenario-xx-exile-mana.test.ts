// "{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}. When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You may
// choose new targets for the copy." (Sunken Palace, issue 117): a mana ability whose cost exiles cards from its controller's graveyard, and mana that copies the ability it
// pays for as well as the spell. Pins: CR 118.3 (a cost that cannot be paid cannot be activated), CR 601.2b and 605.3b (the cards a cost exiles are chosen as the ability is
// activated), CR 406.1 (the graveyard), CR 106.6, 603.2, 603.3 (the rider is a triggered ability put on the stack above what the mana was spent on), CR 707.10 and 707.10c
// (a copy of an ability is a copy on the stack that is not activated; new targets are optional), CR 605.3b (a mana ability never uses the stack, so it is never copied).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-exile-mana.ts) or real fixtures. The tests would hold with more opponents: the 4-seat ones say so.
import { describe, expect, test } from 'vitest';
import { getLegalActions, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const CAVERN = 'SYNTHETIC Sunken Cavern';
const SPRING = 'SYNTHETIC Ossuary Spring';
const BONE = 'SYNTHETIC Bone Spring';
const ROD = 'SYNTHETIC Ping Rod';
const DOUBLER = 'SYNTHETIC Mana Doubler';
const STONE = 'SYNTHETIC Echo Stone';
const INSIGHT = 'SYNTHETIC Brief Insight';
const GOBLIN = 'Raging Goblin';
// Nine distinct cards, oldest first.
const GRAVE = [
  'Plains',
  'Swamp',
  'Forest',
  'Mountain',
  'Lightning Bolt',
  'Counterspell',
  'Divination',
  'Sol Ring',
  'Llanowar Elves',
] as const;
const FILLER = Array.from({ length: 10 }, () => 'Mountain');

describe('the cards are valid', () => {
  test.each([CAVERN, STONE, SPRING, BONE, ROD, DOUBLER, INSIGHT])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  const face = () => {
    const f = syntheticCard(CAVERN).faces[0];
    if (f === undefined) throw new Error('no face');
    return f;
  };
  const withAbility = (ability: unknown) =>
    ({ ...syntheticCard(CAVERN), faces: [{ ...face(), abilities: [ability] }] }) as never;
  const exile = (cost: unknown) => ({
    kind: 'mana',
    cost: [{ kind: 'tap' }, cost],
    production: { kind: 'fixed', mana: ['U'] },
  });

  test('the cost exiles a fixed number of cards, once', () => {
    expect(
      validateCard(withAbility(exile({ kind: 'exileFromGraveyard', filter: {}, count: 7 }))),
    ).toEqual([]);
    for (const cost of [
      { kind: 'exileFromGraveyard', filter: {}, count: 1, countX: true },
      { kind: 'exileFromGraveyard', filter: { manaValueX: true }, count: 1 },
      { kind: 'exileFromGraveyard', filter: {}, count: 0 },
    ]) {
      expect(validateCard(withAbility(exile(cost))).length, JSON.stringify(cost)).toBeGreaterThan(
        0,
      );
    }
    const twice = {
      kind: 'mana',
      cost: [
        { kind: 'tap' },
        { kind: 'exileFromGraveyard', filter: {}, count: 1 },
        { kind: 'exileFromGraveyard', filter: {}, count: 1 },
      ],
      production: { kind: 'fixed', mana: ['U'] },
    };
    expect(validateCard(withAbility(twice)).length).toBeGreaterThan(0);
  });

  test('a rider for a spell or an ability copies, and names no kind of spell', () => {
    const rider = (spentRider: unknown) =>
      withAbility({
        kind: 'mana',
        cost: [{ kind: 'tap' }],
        production: { kind: 'fixed', mana: ['U'] },
        spentRider,
      });
    expect(
      validateCard(rider({ spells: {}, orAbility: true, grants: { copySpell: 'may' } })),
    ).toEqual([]);
    // an empty list of spells is no rider at all without orAbility
    expect(
      validateCard(rider({ spells: {}, grants: { copySpell: 'may' } })).length,
    ).toBeGreaterThan(0);
    // orAbility copies: a scry is not a copy of the ability
    expect(
      validateCard(rider({ spells: {}, orAbility: true, grants: { scry: 1 } })).length,
    ).toBeGreaterThan(0);
    // and it names no kind of spell
    expect(
      validateCard(
        rider({ spells: { types: ['instant'] }, orAbility: true, grants: { copySpell: 'may' } }),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(rider({ spells: {}, orAbility: false, grants: { copySpell: 'may' } })).length,
    ).toBeGreaterThan(0);
  });
});

describe('"{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}." activated by hand', () => {
  const palace = (grave: readonly string[] = GRAVE, pool = 'UU') =>
    scenario()
      .seat(0)
      .pool(pool)
      .graveyard(...grave)
      .battlefield(CAVERN)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();

  test('the oldest seven cards are exiled when the activation names none, and the mana is made', () => {
    const g = palace();
    g.act(0).tapForMana(CAVERN, { ability: 1 });
    for (const name of GRAVE.slice(0, 7)) g.expect.zone(name, 'exile', { seat: 0 });
    for (const name of GRAVE.slice(7)) g.expect.zone(name, 'graveyard', { seat: 0 });
    g.expect.tapped(CAVERN);
    // {1}{U} came out of the pool, and {U} was made.
    g.expect.pool(0, 'U');
  });

  test('the player chooses which seven cards are exiled', () => {
    const g = palace();
    const chosen = GRAVE.slice(2);
    g.act(0).tapForMana(CAVERN, { ability: 1, exiled: chosen });
    for (const name of chosen) g.expect.zone(name, 'exile', { seat: 0 });
    for (const name of GRAVE.slice(0, 2)) g.expect.zone(name, 'graveyard', { seat: 0 });
  });

  test('with exactly seven cards in the graveyard it is activated, with six it is not', () => {
    const seven = palace(GRAVE.slice(0, 7));
    seven.act(0).tapForMana(CAVERN, { ability: 1 });
    for (const name of GRAVE.slice(0, 7)) seven.expect.zone(name, 'exile', { seat: 0 });
    const six = palace(GRAVE.slice(0, 6));
    const tried = six.act(0).try.tapForMana(CAVERN, { ability: 1 });
    expect(tried.ok).toBe(false);
    if (!tried.ok) expect(tried.error).toMatch(/fewer than 7 cards in your graveyard/);
    six.expect.tapped(CAVERN, false);
    six.expect.pool(0, 'UU');
    // the plain ability is still there
    six.act(0).tapForMana(CAVERN);
    six.expect.pool(0, 'UUU');
  });

  test('cards named for the cost must be seven different cards of the graveyard', () => {
    const g = palace();
    const refused = (exiled: readonly string[], why: RegExp) => {
      const r = g.act(0).try.tapForMana(CAVERN, { ability: 1, exiled });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(why);
    };
    refused(GRAVE.slice(0, 6), /exactly 7 different cards/);
    refused(GRAVE.slice(0, 8), /exactly 7 different cards/);
    refused([...GRAVE.slice(0, 6), GRAVE[0] as string], /exactly 7 different cards/);
    g.expect.tapped(CAVERN, false);
    g.expect.pool(0, 'UU');
    for (const name of GRAVE) g.expect.zone(name, 'graveyard', { seat: 0 });
  });

  test('cards of another place or of another graveyard are not offered', () => {
    const g = scenario()
      .seat(0)
      .pool('UU')
      .graveyard(...GRAVE.slice(0, 6))
      .exile('Sol Ring')
      .battlefield(CAVERN)
      .library(...FILLER)
      .seat(1)
      .graveyard('Llanowar Elves')
      .library(...FILLER)
      .build();
    const r = g.act(0).try.tapForMana(CAVERN, { ability: 1 });
    expect(r.ok).toBe(false);
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 1 });
  });

  test('the mana cost must be in the pool, as for any mana ability that costs mana', () => {
    const g = palace(GRAVE, 'U');
    const r = g.act(0).try.tapForMana(CAVERN, { ability: 1 });
    expect(r.ok).toBe(false);
    for (const name of GRAVE) g.expect.zone(name, 'graveyard', { seat: 0 });
  });

  test('the choice is on offer only when the graveyard holds more cards than the cost exiles', () => {
    const options = (grave: readonly string[]) => {
      const g = palace(grave);
      const d = g.state.pending;
      if (d?.kind !== 'priority') throw new Error('no priority');
      return d.options.filter((o) => o.kind === 'activateAbility' && o.abilityIndex === 1);
    };
    const more = options(GRAVE);
    expect(more).toHaveLength(1);
    expect(more[0]).toMatchObject({ exileCount: 7 });
    expect(more[0]?.kind === 'activateAbility' ? more[0].exileCandidates : undefined).toHaveLength(
      9,
    );
    const exact = options(GRAVE.slice(0, 7));
    expect(exact).toHaveLength(1);
    expect(exact[0]).not.toHaveProperty('exileCandidates');
    expect(options(GRAVE.slice(0, 6))).toEqual([]);
  });

  test('a kind of card: only creature cards pay "Exile a creature card from your graveyard"', () => {
    const g = scenario()
      .seat(0)
      .graveyard('Plains', GOBLIN, 'Lightning Bolt', 'Llanowar Elves')
      .battlefield(BONE)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    const wrong = g.act(0).try.tapForMana(BONE, { exiled: ['Plains'] });
    expect(wrong.ok).toBe(false);
    // the engine's own choice is the oldest creature card, not the oldest card
    g.act(0).tapForMana(BONE);
    g.expect.zone(GOBLIN, 'exile', { seat: 0 });
    g.expect.zone('Plains', 'graveyard', { seat: 0 });
    g.expect.pool(0, 'B');
    const none = scenario()
      .seat(0)
      .graveyard('Plains', 'Lightning Bolt')
      .battlefield(BONE)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    expect(none.act(0).try.tapForMana(BONE).ok).toBe(false);
  });
});

describe('automatic payment with a mana ability that exiles cards', () => {
  const springs = (grave: readonly string[], count: number) =>
    scenario()
      .seat(0)
      .hand(INSIGHT)
      .graveyard(...grave)
      .battlefield(...Array.from({ length: count }, () => SPRING))
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();

  test('the planner pays with it when nothing else makes the mana, and exiles the oldest cards', () => {
    const g = springs(GRAVE, 2);
    g.act(0).cast(INSIGHT, { pay: true });
    // two sources, two cards each: the four oldest
    for (const name of GRAVE.slice(0, 4)) g.expect.zone(name, 'exile', { seat: 0 });
    for (const name of GRAVE.slice(4)) g.expect.zone(name, 'graveyard', { seat: 0 });
    g.expect.stack([INSIGHT]);
  });

  test('a graveyard that holds the cards for one source pays for one mana, not for two', () => {
    const g = springs(GRAVE.slice(0, 3), 2);
    // {1}{U} needs both Springs: 4 cards
    g.expect.illegal(0, { cast: INSIGHT });
    const one = scenario()
      .seat(0)
      .hand(INSIGHT)
      .graveyard(...GRAVE.slice(0, 3))
      .battlefield(SPRING, 'Island')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    one.act(0).cast(INSIGHT, { pay: true });
    // the Island is a free source, so it is tapped, and one Spring: its two cards, the oldest
    for (const name of GRAVE.slice(0, 2)) one.expect.zone(name, 'exile', { seat: 0 });
    one.expect.zone(GRAVE[2] as string, 'graveyard', { seat: 0 });
  });

  test('a free source is preferred: the Cavern taps for {U} without exiling anything', () => {
    const g = scenario()
      .seat(0)
      .hand(INSIGHT)
      .graveyard(...GRAVE)
      .battlefield(CAVERN, 'Island')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast(INSIGHT, { pay: true });
    for (const name of GRAVE) g.expect.zone(name, 'graveyard', { seat: 0 });
    g.expect.stack([INSIGHT]);
  });

  test('a manual payment names the cards of each source that exiles', () => {
    const g = springs(GRAVE, 2);
    g.act(0)
      .cast(INSIGHT)
      .payManual([
        { source: `${SPRING}[0]`, exiled: [GRAVE[5] as string, GRAVE[6] as string] },
        `${SPRING}[1]`,
      ]);
    g.expect.zone(GRAVE[5] as string, 'exile', { seat: 0 });
    g.expect.zone(GRAVE[6] as string, 'exile', { seat: 0 });
    // the second source took the oldest two left
    g.expect.zone(GRAVE[0] as string, 'exile', { seat: 0 });
    g.expect.zone(GRAVE[1] as string, 'exile', { seat: 0 });
    g.expect.zone(GRAVE[2] as string, 'graveyard', { seat: 0 });
  });

  test('cancelling the payment gives the cards back', () => {
    const g = springs(GRAVE, 2);
    const cast = g.act(0).cast(INSIGHT);
    const before = g.hash();
    cast.cancel();
    expect(g.hash()).not.toBe(before);
    for (const name of GRAVE) g.expect.zone(name, 'graveyard', { seat: 0 });
  });
});

describe('"When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy."', () => {
  const game = (seats = 2) => {
    const b = scenario({ seats })
      .seat(0)
      .pool('UU')
      .hand(INSIGHT)
      .graveyard(...GRAVE)
      .battlefield(CAVERN, ROD, 'Island', 'Island')
      .library(...FILLER);
    for (let s = 1; s < seats; s += 1) b.seat(s).library(...FILLER);
    return b.build();
  };

  test('a spell paid with the mana is copied: the trigger goes above it and its copy resolves first', () => {
    const g = game();
    g.act(0).tapForMana(CAVERN, { ability: 1 });
    g.act(0).cast(INSIGHT, { pay: true });
    g.expect.stack([`${CAVERN} (ability)`, INSIGHT]);
    const mark = g.mark();
    g.pass();
    g.pass();
    // a spell with no target: nobody is asked, and the copy is on the stack above the original (CR 707.10)
    g.expect.stack([INSIGHT, INSIGHT]);
    const events = g.eventsSince(mark);
    expect(events.filter((e) => e.kind === 'spellCopied')).toHaveLength(1);
    expect(events.filter((e) => e.kind === 'spellCast')).toHaveLength(0);
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(2);
  });

  test('an activated ability paid with the mana is copied, and the copy may have new targets', () => {
    const g = game();
    g.act(0).tapForMana(CAVERN, { ability: 1 });
    g.act(0).activate(ROD, { targets: [{ player: 1 }], pay: true });
    g.expect.stack([`${CAVERN} (ability)`, `${ROD} (ability)`]);
    const mark = g.mark();
    g.pass();
    g.pass();
    // the copy is on the stack above the original, and its controller may choose new targets (CR 707.10c)
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 0 });
    g.expect.stack([`${ROD} (ability)`, `${ROD} (ability)`]);
    const events = g.eventsSince(mark);
    expect(events.filter((e) => e.kind === 'spellCopied')).toHaveLength(1);
    // a copy of an ability is not activated: nothing that watches activations sees it
    expect(events.filter((e) => e.kind === 'abilityActivated')).toHaveLength(0);
    g.passAll();
    g.expect.life(0, 39);
    g.expect.life(1, 39);
  });

  test('the new targets are optional: the copy may keep the target of the original', () => {
    const g = game();
    g.act(0).tapForMana(CAVERN, { ability: 1 });
    g.act(0).activate(ROD, { targets: [{ player: 1 }], pay: true });
    g.pass();
    g.pass();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.life(1, 38);
  });

  test('with four players the copy may be aimed at any of them', () => {
    const g = game(4);
    g.act(0).tapForMana(CAVERN, { ability: 1 });
    g.act(0).activate(ROD, { targets: [{ player: 1 }], pay: true });
    // every one of the four players passes in turn for the trigger to resolve
    for (let i = 0; i < 4; i += 1) g.pass();
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(2, 40);
    g.expect.life(3, 39);
  });

  test('mana from another source is not the rider: no copy', () => {
    const g = game();
    g.act(0).activate(ROD, { targets: [{ player: 1 }], pay: true });
    // the pool held the Cavern-less mana UU: the ability is paid with it
    g.expect.stack([`${ROD} (ability)`]);
  });

  test('each such mana spent is its own trigger: two of them, two copies', () => {
    const g = scenario()
      .seat(0)
      .pool('UU')
      .hand(INSIGHT)
      .graveyard(...GRAVE)
      .battlefield(CAVERN, STONE)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).tapForMana(CAVERN, { ability: 1 });
    g.act(0).tapForMana(STONE);
    g.act(0).cast(INSIGHT, { pay: true });
    g.expect.pending('orderTriggers', 0);
    g.act(0).orderTriggers(0, 1);
    g.expect.stack([`${STONE} (ability)`, `${CAVERN} (ability)`, INSIGHT]);
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(3);
  });

  test('a mana ability is never copied: the rider mana spent on the cost of one makes no copy', () => {
    const g = scenario()
      .seat(0)
      .pool('UU')
      .graveyard(...GRAVE)
      .battlefield(CAVERN, DOUBLER)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).tapForMana(CAVERN, { ability: 1 });
    // {1} of the doubler's cost comes out of the pool, which holds the Cavern's mana
    g.act(0).tapForMana(DOUBLER);
    g.expect.stack([]);
    g.expect.pool(0, 'RR');
    expect(g.state.pendingTriggers).toEqual([]);
  });

  test('the mana ability itself is not a spell or an ability on the stack: tapping it triggers nothing', () => {
    const g = game();
    g.act(0).tapForMana(CAVERN, { ability: 1 });
    g.expect.stack([]);
    expect(g.state.pendingTriggers).toEqual([]);
  });

  test('the legal plays include the Cavern with the exile cost', () => {
    const g = game();
    const plays = getLegalActions(g.state, 0);
    expect(plays.some((a) => a.kind === 'activateAbility' && a.abilityIndex === 1)).toBe(true);
  });
});
