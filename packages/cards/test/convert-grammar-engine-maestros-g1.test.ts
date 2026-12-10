// The Maestros Massacre deck (issue 173), group 1: Casualty and copying a spell. The REAL Oracle text of each card (the golden corpus) goes through the grammar as a card with no override,
// is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Pins: CR 702.153a and 702.153b
// (Casualty: an optional sacrifice as the spell is cast, one question for each instance, and when it is paid the spell is copied, with new targets possible), CR 603.4 and 603.12
// (the reflexive trigger), CR 707.10 and 707.10c (a copy is not cast; its controller chooses its new targets), CR 614.1a and 614.5 (Twinning Staff), CR 603.2 (Parnesse).
import { readFileSync } from 'node:fs';
import { type CardDefinition, type GameObject, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears'; // 2/2
const GOBLIN = 'Raging Goblin'; // 1/1
const SPIDER = 'Giant Spider'; // 2/4
const ISLANDS = Array.from({ length: 10 }, () => 'Island');

const copiesOf = (g: ScenarioGame): GameObject[] =>
  g.state.stack
    .map((id) => g.state.objects[id])
    .filter((o): o is GameObject => o?.copyOf !== undefined);

describe('A Little Chat (CR 702.153a: Casualty 1)', () => {
  const chat = real('A Little Chat');

  test('the card is valid and has the keyword', () => {
    expect(validateCard(chat)).toEqual([]);
    expect(chat.faces[0]?.abilities[0]).toEqual({
      kind: 'keyword',
      keyword: { kind: 'casualty', count: 1 },
    });
  });

  const board = (creatures: readonly string[]) =>
    scenario()
      .define(chat)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(chat.name)
      .battlefield('Island', 'Island', 'Island', ...creatures)
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .at('precombatMain', { active: 0 })
      .build();

  test('as it is cast the caster may sacrifice a creature, asked once the mana is paid, none allowed', () => {
    const g = board([BEARS, SPIDER]);
    g.act(0).cast(chat.name, { pay: true });
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    expect(d).toMatchObject({ purpose: 'sacrifice', forCost: true, min: 0, max: 1 });
    expect(d.legal).toHaveLength(2);
  });

  test('sacrificing a creature copies the spell: the trigger goes above it and the copy is not cast', () => {
    const g = board([BEARS, SPIDER]);
    g.act(0).cast(chat.name, { pay: true });
    g.act(0).choosePermanents(BEARS);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    // The spell and, above it, the reflexive trigger (CR 603.12).
    expect(g.state.stack).toHaveLength(2);
    g.pass();
    g.pass();
    expect(copiesOf(g)).toHaveLength(1);
    expect(copiesOf(g)[0]?.controller).toBe(0);
    expect(g.state.seats[0]?.spellsCastThisTurn).toBe(1);
    g.expect.invariants();
  });

  test('sacrificing none: no trigger and no copy', () => {
    const g = board([BEARS]);
    g.act(0).cast(chat.name, { pay: true });
    g.act(0).choosePermanents();
    expect(g.state.stack).toHaveLength(1);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('nothing is asked when no creature has the power', () => {
    const g = board([]);
    g.act(0).cast(chat.name, { pay: true });
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(1);
  });

  test('cancelling takes the whole cast back (CR 733)', () => {
    const g = board([BEARS]);
    const before = g.positionHash();
    g.act(0).cast(chat.name, { pay: true });
    g.act(0).cancel();
    g.expect.position(before);
  });
});

describe('Anhelo, the Painter (CR 702.153a, 601.2i, 613.1f)', () => {
  const anhelo = real('Anhelo, the Painter');
  const chat = real('A Little Chat');
  const BOLT = 'Lightning Bolt';

  test('the card is valid and what the grammar writes is a grant to the first instant or sorcery each turn', () => {
    expect(validateCard(anhelo)).toEqual([]);
    expect(anhelo.faces[0]?.abilities).toMatchObject([
      { kind: 'keyword', keyword: { kind: 'deathtouch' } },
      {
        kind: 'static',
        static: {
          kind: 'grantKeywordToSpells',
          keyword: { kind: 'casualty', count: 2 },
          what: {
            controller: 'you',
            firstOfTypeThisTurn: true,
            anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
          },
        },
      },
    ]);
  });

  const board = (hand: readonly string[], creatures: readonly string[]) =>
    scenario()
      .define(anhelo)
      .define(chat)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(...hand)
      .battlefield(anhelo.name, 'Island', 'Island', 'Island', 'Mountain', 'Mountain', ...creatures)
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .at('precombatMain', { active: 0 })
      .build();

  test('the first instant or sorcery spell asks for the sacrifice (power 2 or greater) and is copied', () => {
    const g = board([BOLT], [BEARS]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    // Anhelo has power 1: only the Bears have the power.
    expect(d).toMatchObject({ purpose: 'sacrifice', forCost: true, min: 0, max: 1 });
    expect(d.legal).toHaveLength(1);
    g.act(0).choosePermanents(BEARS);
    g.pass();
    g.pass();
    expect(copiesOf(g)).toHaveLength(1);
    g.expect.invariants();
  });

  test('the second one that turn is not asked', () => {
    const g = board([BOLT, 'Divination'], [BEARS]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).choosePermanents();
    g.pass();
    g.pass();
    g.act(0).cast('Divination', { pay: true });
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(1);
  });

  test('a creature spell is not given casualty', () => {
    const g = board([GOBLIN], [BEARS]);
    g.act(0).cast(GOBLIN, { pay: true });
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('a spell with casualty of its own has both instances: one sacrifice for each, one copy for each', () => {
    const g = board([chat.name], [BEARS, SPIDER]);
    g.act(0).cast(chat.name, { pay: true });
    // Instance one: Casualty 1 printed (power 1 or greater): any of the three creatures (Anhelo has power 1).
    const first = g.state.pending;
    if (first?.kind !== 'choosePermanent') throw new Error('expected choosePermanent');
    expect(first.legal).toHaveLength(3);
    g.act(0).choosePermanents(BEARS);
    // Instance two: Casualty 2 from Anhelo: the creature sacrificed is gone and Anhelo has too little power.
    const second = g.state.pending;
    if (second?.kind !== 'choosePermanent') throw new Error('expected choosePermanent');
    expect(second.legal).toHaveLength(1);
    g.act(0).choosePermanents(SPIDER);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 0 });
    // One trigger copies the spell twice.
    expect(g.state.stack).toHaveLength(2);
    g.pass();
    g.pass();
    expect(copiesOf(g)).toHaveLength(2);
    g.expect.invariants();
  });

  test('only one of the two instances paid: one copy', () => {
    const g = board([chat.name], [BEARS]);
    g.act(0).cast(chat.name, { pay: true });
    g.act(0).choosePermanents(BEARS);
    // No creature is left with the power for the second instance, so it is not asked.
    expect(g.state.pending?.kind).toBe('priority');
    g.pass();
    g.pass();
    expect(copiesOf(g)).toHaveLength(1);
  });
});

describe('Twinning Staff (CR 614.1a, 614.5, 707.10)', () => {
  const staff = real('Twinning Staff');
  const chat = real('A Little Chat');
  const BOLT = 'Lightning Bolt';
  const MOUNTAINS = Array.from({ length: 8 }, () => 'Mountain');

  test('the card is valid and what the grammar writes is a copy replacement and an activated copy', () => {
    expect(validateCard(staff)).toEqual([]);
    expect(staff.faces[0]?.abilities).toMatchObject([
      { kind: 'replacement', replacement: { kind: 'copySpellExtra' } },
      { kind: 'activated' },
    ]);
  });

  test('a casualty copy becomes two copies with the Staff in play, one without', () => {
    const play = (withStaff: boolean) => {
      const g = scenario()
        .define(chat)
        .define(staff)
        .seat(0)
        .life(20)
        .library(...ISLANDS)
        .hand(chat.name)
        .battlefield('Island', 'Island', 'Island', BEARS, ...(withStaff ? [staff.name] : []))
        .seat(1)
        .life(20)
        .library(...ISLANDS)
        .at('precombatMain', { active: 0 })
        .build();
      g.act(0).cast(chat.name, { pay: true });
      g.act(0).choosePermanents(BEARS);
      g.pass();
      g.pass();
      return g;
    };
    expect(copiesOf(play(false))).toHaveLength(1);
    const g = play(true);
    expect(copiesOf(g)).toHaveLength(2);
    expect(copiesOf(g).map((c) => c.controller)).toEqual([0, 0]);
    // A copy is not cast, the extra one neither.
    expect(g.state.seats[0]?.spellsCastThisTurn).toBe(1);
    g.expect.invariants();
  });

  test('copying a spell with its own ability gives one more copy, and I choose the new targets of the extra one too', () => {
    const g = scenario()
      .define(staff)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(BOLT)
      .battlefield('Mountain', ...ISLANDS.slice(0, 7), 'Mountain', staff.name)
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(staff.name, { targets: [{ name: BOLT, zone: 'stack' }], pay: true });
    g.pass();
    g.pass();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 0 });
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 1 });
    expect(copiesOf(g)).toHaveLength(2);
    g.expect.invariants();
  });

  test('another player copying a spell is not replaced: the Staff is mine only', () => {
    const g = scenario()
      .define(chat)
      .define(staff)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(chat.name)
      .battlefield('Island', 'Island', 'Island', BEARS)
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .battlefield(staff.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(chat.name, { pay: true });
    g.act(0).choosePermanents(BEARS);
    g.pass();
    g.pass();
    expect(copiesOf(g)).toHaveLength(1);
    void MOUNTAINS;
  });
});

describe('Parnesse, the Subtle Brush (CR 707.10, 707.10c, 603.2): its second ability', () => {
  const chat = real('A Little Chat');
  const imported = importCard(
    fromGoldenCard(GOLDEN.find((c) => c.name === 'Parnesse, the Subtle Brush') as never),
    undefined,
    NO_OVERRIDES,
  );
  // SYNTHETIC: Parnesse's second ability alone, so it can be played before the first one is supported.
  const brush = parsed(
    'Test Brush',
    'Creature — Vampire Wizard',
    'Whenever you copy a spell, up to one target opponent may also copy that spell. They may choose new targets for that copy.',
    { power: '4', toughness: '4' },
  );

  test('the real card reads this ability and leaves only the first one unread', () => {
    expect(imported.support.unparsed).toHaveLength(1);
    expect(JSON.stringify(imported.support.unparsed[0])).toMatch(/becomes the target/u);
  });

  test('what the grammar writes: a trigger on my copies of a spell, then the chosen opponent may copy it', () => {
    expect(validateCard(brush)).toEqual([]);
    expect(brush.faces[0]?.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'castSpell', by: 'you', copiedOnly: true, filter: { stackKind: 'spell' } },
        effect: {
          kind: 'playersMay',
          players: { kind: 'target' },
          runsAs: 'chooser',
          effect: { kind: 'copySpell', newTargets: 'may', copier: 'chooser' },
        },
      },
    ]);
  });

  const board = () => {
    const g = scenario({ seats: 3 })
      .define(chat)
      .define(brush)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(chat.name)
      .battlefield('Island', 'Island', 'Island', BEARS, brush.name)
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .seat(2)
      .life(20)
      .library(...ISLANDS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(chat.name, { pay: true });
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    return g;
  };

  test('my copy triggers it; the opponent I chose may copy the spell too and it is theirs', () => {
    const g = board();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.pending('confirmOptional', 2);
    g.act(2).accept();
    expect(
      copiesOf(g)
        .map((c) => c.controller)
        .sort(),
    ).toEqual([0, 2]);
    g.expect.invariants();
  });

  test('the opponent may decline, and a copy made for them does not trigger it again', () => {
    const g = board();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.act(1).decline();
    expect(copiesOf(g).map((c) => c.controller)).toEqual([0]);
    expect(g.state.stack.filter((id) => g.state.objects[id]?.stack?.kind === 'ability')).toEqual(
      [],
    );
  });
});

describe('Flawless Forgery (CR 707.12, 608.2g, 118.9, 702.153a)', () => {
  const forgery = real('Flawless Forgery');
  const DIVINATION = 'Divination';
  const TARGET = { name: DIVINATION, zone: 'graveyard', seat: 1 } as const;

  test('the card is valid and starts with Casualty 3', () => {
    expect(validateCard(forgery)).toEqual([]);
    expect(forgery.faces[0]?.abilities[0]).toEqual({
      kind: 'keyword',
      keyword: { kind: 'casualty', count: 3 },
    });
  });

  const board = () =>
    scenario()
      .define(forgery)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(forgery.name)
      .pool('UUUUUUUUUU')
      .battlefield(SPIDER)
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .graveyard(DIVINATION, 'Lightning Bolt')
      .at('precombatMain', { active: 0 })
      .build();

  test('the card of an opponent graveyard is exiled, copied and the copy cast for free', () => {
    const g = board();
    g.act(0).cast(forgery.name, { pay: true, targets: [TARGET] });
    // Casualty 3 asks for nothing: the Giant Spider has power 2.
    expect(g.state.pending?.kind).toBe('priority');
    g.passAll();
    g.expect.zone(DIVINATION, 'exile', { seat: 1 });
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    expect(d).toMatchObject({ seat: 0, purpose: 'cast', zone: 'exile' });
    g.act(0).chooseCards(d.legal[0] as string);
    g.passAll();
    // The copy of Divination drew two cards for me and was not a card: it is gone.
    expect(g.state.seats[0]?.hand).toHaveLength(2);
    expect(
      Object.values(g.state.objects).filter((o) => o.cardCopy === true && o.zone !== 'stack'),
    ).toHaveLength(0);
    // The card itself stays exiled.
    g.expect.zone(DIVINATION, 'exile', { seat: 1 });
    g.expect.invariants();
  });

  test('only an instant or sorcery card of an opponent graveyard can be the target', () => {
    const g = scenario()
      .define(forgery)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(forgery.name)
      .pool('UUUUUUUUUU')
      .graveyard(DIVINATION)
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .graveyard(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    expect(() =>
      g.act(0).cast(forgery.name, {
        pay: true,
        targets: [{ name: DIVINATION, zone: 'graveyard', seat: 0 }],
      }),
    ).toThrow();
  });
});

describe('Audacious Swap (CR 701.24, 701.13, 108.3, 608.2g, 118.9, 702.153a)', () => {
  const swap = real('Audacious Swap');
  const BOLT = 'Lightning Bolt';

  test('the card is valid and starts with Casualty 2', () => {
    expect(validateCard(swap)).toEqual([]);
    expect(swap.faces[0]?.abilities[0]).toEqual({
      kind: 'keyword',
      keyword: { kind: 'casualty', count: 2 },
    });
  });

  const board = (theirLibrary: readonly string[], seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(swap)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(swap.name)
      .pool('RRRRRR')
      .seat(1)
      .life(20)
      .library(...theirLibrary)
      .battlefield('Island');
    return (
      seats === 3
        ? b
            .seat(2)
            .life(20)
            .library(...ISLANDS)
        : b
    )
      .at('precombatMain', { active: 0 })
      .build();
  };
  const onBattlefield = (g: ScenarioGame, seat: number) =>
    Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.controller === seat);
  const ISLAND_AT_1 = { name: 'Island', zone: 'battlefield', seat: 1 } as const;

  test('the owner shuffles the permanent in; a land card on top comes onto the battlefield under the owner', () => {
    const g = board(ISLANDS);
    g.act(0).cast(swap.name, { pay: true, targets: [ISLAND_AT_1] });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    // The shuffled-in Island and the top Island are both lands: one of them is on the battlefield of the owner, and no card is in exile.
    expect(onBattlefield(g, 1)).toHaveLength(1);
    expect(g.state.seats[1]?.library).toHaveLength(ISLANDS.length);
    expect(g.state.exile).toHaveLength(0);
    g.expect.invariants();
  });

  test('a nonland card on top: the owner, not me, may cast it without paying, or decline', () => {
    const g = board(Array.from({ length: 10 }, () => BOLT));
    g.act(0).cast(swap.name, { pay: true, targets: [ISLAND_AT_1] });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind === 'priority') throw new Error('seed put the Island on top');
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    // The cast is the owner's (CR 608.2g).
    expect(d).toMatchObject({ seat: 1, purpose: 'cast', zone: 'exile' });
    g.act(1).chooseCards();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.invariants();
  });

  test('with three seats the owner of the permanent is the one who shuffles, whoever I am', () => {
    const g = board(ISLANDS, 3);
    g.act(0).cast(swap.name, { pay: true, targets: [ISLAND_AT_1] });
    g.passAll();
    expect(g.state.seats[2]?.library).toHaveLength(ISLANDS.length);
    expect(g.state.seats[0]?.library).toHaveLength(ISLANDS.length);
    g.expect.invariants();
  });
});

describe("Xander's Pact (CR 701.13, 101.4, 118.9, 119.4, 601.2, 611.2a, 702.153a)", () => {
  const pact = real("Xander's Pact");
  const BOLT = 'Lightning Bolt';
  const DIVINATION = 'Divination';
  const exiled = (name: string, seat: number) => ({ name, zone: 'exile' as const, seat });

  test('the card is valid and starts with Casualty 2', () => {
    expect(validateCard(pact)).toEqual([]);
    expect(pact.faces[0]?.abilities[0]).toEqual({
      kind: 'keyword',
      keyword: { kind: 'casualty', count: 2 },
    });
    expect(pact.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'exileTop', from: { kind: 'eachOpponent' } },
        { kind: 'mayPlay', castOnly: true, lifeForMana: true, lasts: 'endOfTurn' },
      ],
    });
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(pact)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(pact.name, BOLT)
      .pool('BBBBBB')
      .seat(1)
      .life(20)
      .library(BOLT, ...ISLANDS)
      .seat(2)
      .life(20)
      .library(DIVINATION, ...ISLANDS)
      .at('precombatMain', { active: 0 })
      .build();

  test('every opponent exiles the top card of their own library, and mine is untouched', () => {
    const g = board();
    g.act(0).cast(pact.name, { pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 1 });
    g.expect.zone(DIVINATION, 'exile', { seat: 2 });
    expect(g.state.seats[0]?.library).toHaveLength(ISLANDS.length);
    g.expect.invariants();
  });

  test('I may cast any of those spells this turn, paying life equal to its mana value and no mana', () => {
    const g = board();
    g.act(0).cast(pact.name, { pay: true });
    g.passAll();
    const life = g.state.seats[0]?.life ?? 0;
    g.act(0).cast(exiled(DIVINATION, 2), { alternative: 'lifeForMana', pay: true });
    g.passAll();
    // Divination has mana value 3: three life, and two cards drawn.
    expect(g.state.seats[0]?.life).toBe(life - 3);
    expect(g.state.seats[0]?.hand).toHaveLength(3);
    // And the other exiled card too: the permission is for every one of them.
    g.act(0).cast(exiled(BOLT, 1), {
      alternative: 'lifeForMana',
      targets: [{ player: 2 }],
      pay: true,
    });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(life - 4);
    expect(g.state.seats[2]?.life).toBe(17);
    g.expect.invariants();
  });

  test('the permission is for this turn only', () => {
    const g = board();
    g.act(0).cast(pact.name, { pay: true });
    g.passAll();
    const permissions = () =>
      g.state.continuousEffects.filter((e) => e.change.kind === 'playPermission');
    expect(permissions().length).toBeGreaterThan(0);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(permissions()).toHaveLength(0);
  });
});
