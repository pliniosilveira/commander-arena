// Venturing into the dungeon (CR 701.49a-c, 309): a player in no dungeon chooses one of the dungeons of Adventures in the Forgotten Realms (Lost Mine of Phandelver, Dungeon of the Mad
// Mage, Tomb of Annihilation; one completed before included; never Undercity, CR 701.49d) as the venture resolves, and puts the marker on its topmost room; a player in a room goes on in
// the dungeon they are in, whichever the venture names; a dungeon completed (CR 309.7, 704.5t) fires "whenever you complete a dungeon" whatever the dungeon, and the next venture starts a
// new one. "Room abilities of dungeons you own trigger an additional time" (CR 603.2d) triggers the same room ability again without moving the marker.
// Pins: CR 701.49a-d, 309.2a, 309.4a, 309.4c, 309.5a-b, 309.7, 704.5t, 603.2d, 611.2a and 500.1 (until your next turn), 118.12a and 101.4 ("unless they discard"), 701.20a and 608.2g (Mad
// Wizard's Lair). The rooms are the real ones (Scryfall). Cards are SYNTHETIC (src/cards/fixtures/synthetic-initiative.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/index';
import { derive } from '../src/rules/derive';
import { DUNGEONS, roomData, roomsOf, VENTURE_DUNGEONS } from '../src/rules/dungeon-data';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { type Policy, settle } from './dungeon-helpers';

const DIVE = 'SYNTHETIC Dungeon Delve'; // {1}{B} sorcery: venture into the dungeon
const MASS = 'SYNTHETIC Mass Dungeon Delve'; // {2}{B} sorcery: each player ventures into the dungeon
const UNDERCITY = 'SYNTHETIC Delve Into Undercity'; // {1}{B} sorcery: you venture into Undercity
const ECHO = 'SYNTHETIC Room Echo'; // room abilities of dungeons you own trigger an additional time
const LAUREATE = 'SYNTHETIC Dungeon Laureate'; // whenever you complete a dungeon, draw a card
const DASH = 'SYNTHETIC Dungeon Dash'; // {B} instant: venture into the dungeon
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 12 }, () => 'Plains');
const LOST_MINE = 'Lost Mine of Phandelver';
const MAD_MAGE = 'Dungeon of the Mad Mage';
const TOMB = 'Tomb of Annihilation';

const dash = singleFaceCard({
  name: DASH,
  manaCost: ['B'],
  types: ['instant'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Venture into the dungeon.',
  spell: { effect: { kind: 'venture', player: { kind: 'you' }, dungeon: 'any' } },
});

type Builder = ReturnType<typeof scenario>;

/** `seats` players with a library of Plains; seat 0 has the sorcery and mana for it. */
function table(
  seats: 2 | 3 | 4,
  build: (b: Builder) => Builder = (b) => b,
  top: readonly string[] = [],
): Builder {
  let b = scenario({ seats })
    .define(dash)
    .seat(0)
    .life(20)
    .hand(DIVE)
    .battlefield('Swamp', { count: 4 })
    .library(...top, ...FILLER);
  for (let seat = 1; seat < seats; seat += 1)
    b = b
      .seat(seat)
      .life(20)
      .library(...FILLER);
  return build(b);
}

/** How many permanents named `name` are on the battlefield. */
function count(g: ScenarioGame, name: string): number {
  return g.state.battlefield.filter((id) => {
    const obj = g.state.objects[id];
    return obj !== undefined && derive(g.state, obj).name === name;
  }).length;
}

/** Seat 0 casts the venture sorcery and everything it causes is settled. */
function dive(g: ScenarioGame, policy: Policy = {}, card = DIVE): number[] {
  g.act(0).cast({ name: card, zone: 'hand', nth: 0 }, { pay: true });
  return settle(g, policy);
}

describe('entering a dungeon (CR 701.49a, 309.2a, 309.4a)', () => {
  test('a player in no dungeon chooses among the three dungeons as the venture resolves, and the marker goes on the topmost room', () => {
    const g = table(2).at('precombatMain').build();
    g.act(0).cast(DIVE, { pay: true });
    g.pass();
    g.pass();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'dungeon')
      throw new Error('expected the dungeon question');
    expect(d.seat).toBe(0);
    // Undercity is no choice: it is entered only by "venture into Undercity" (CR 701.49d).
    expect(d.options).toEqual([LOST_MINE, MAD_MAGE, TOMB]);
    expect(() => g.act(0).chooseOption('Undercity')).toThrow();
    g.act(0).chooseOption(MAD_MAGE);
    g.expect.dungeon(0, 'yawningPortal');
    g.expect.eventLog([
      { kind: 'optionChosen', purpose: 'dungeon', option: MAD_MAGE },
      {
        kind: 'ventured',
        seat: 0,
        dungeon: 'dungeonOfTheMadMage',
        room: 'yawningPortal',
        from: null,
      },
    ]);
    // Yawning Portal's room ability is on the stack, shown as the dungeon's (CR 309.4c).
    g.expect.stack([`${MAD_MAGE} (ability)`]);
    expect(g.view(1).stack[0]?.oracleText).toContain('Yawning Portal');
    expect(g.view(1).seats[0]?.dungeon?.name).toBe(MAD_MAGE);
    g.pass();
    g.pass();
    g.expect.life(0, 21);
  });

  test('each player chooses their own dungeon, in APNAP order (CR 101.4)', () => {
    const g = table(3, (b) => b.seat(0).hand(MASS))
      .at('precombatMain')
      .build();
    g.act(0).cast(MASS, { pay: true });
    g.pass();
    g.pass();
    g.pass();
    const asked: number[] = [];
    const picks = [LOST_MINE, TOMB, MAD_MAGE];
    for (let i = 0; i < 3; i += 1) {
      const d = g.state.pending;
      if (d?.kind !== 'chooseOption' || d.purpose !== 'dungeon')
        throw new Error('expected the dungeon question');
      asked.push(d.seat);
      g.act(d.seat).chooseOption(picks[i] ?? '');
    }
    expect(asked).toEqual([0, 1, 2]);
    g.expect.dungeon(0, 'caveEntrance');
    g.expect.dungeon(1, 'trappedEntry');
    g.expect.dungeon(2, 'yawningPortal');
  });

  test('a player in Undercity who ventures into the dungeon goes on in Undercity (CR 701.49b), with no dungeon question', () => {
    const g = table(2, (b) => b.seat(0).dungeon('trap'))
      .at('precombatMain')
      .build();
    g.act(0).cast(DIVE, { pay: true });
    g.pass();
    g.pass();
    g.expect.dungeon(0, 'archives');
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('a player in Lost Mine of Phandelver who ventures into Undercity goes on in Lost Mine (CR 701.49d)', () => {
    const g = table(2, (b) =>
      b.seat(0).hand(UNDERCITY).dungeon('storeroom', 'lostMineOfPhandelver'),
    )
      .at('precombatMain')
      .build();
    dive(g, {}, UNDERCITY);
    g.expect.eventLog([
      {
        kind: 'ventured',
        seat: 0,
        dungeon: 'lostMineOfPhandelver',
        room: 'templeOfDumathoin',
        from: 'storeroom',
      },
    ]);
  });
});

describe('moving through the rooms (CR 701.49b, 309.5a)', () => {
  test('two arrows: the player chooses the room by name, and its room ability resolves', () => {
    const g = table(2, (b) => b.seat(0).dungeon('caveEntrance', 'lostMineOfPhandelver'))
      .at('precombatMain')
      .build();
    g.act(0).cast(DIVE, { pay: true });
    g.pass();
    g.pass();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'dungeonRoom')
      throw new Error('expected the room question');
    expect(d.options).toEqual(['Goblin Lair', 'Mine Tunnels']);
    expect(d.sourceName).toBe(LOST_MINE);
    g.act(0).chooseOption('Goblin Lair');
    g.expect.dungeon(0, 'goblinLair');
    settle(g);
    g.expect.zone('Goblin', 'battlefield', { seat: 0 });
    g.expect.pt('Goblin', 1, 1);
    expect(derive(g.state, g.object({ name: 'Goblin', zone: 'battlefield' })).colors).toEqual([
      'R',
    ]);
  });

  test('Dark Pool at three seats: each opponent loses 1 life and you gain 1 life', () => {
    const g = table(3, (b) => b.seat(0).dungeon('goblinLair', 'lostMineOfPhandelver'))
      .at('precombatMain')
      .build();
    dive(g, { rooms: ['Dark Pool'] });
    g.expect.dungeon(0, 'darkPool');
    g.expect.life(0, 21);
    g.expect.life(1, 19);
    g.expect.life(2, 19);
  });

  test('Fungi Cavern: target creature gets -4/-0 until your next turn', () => {
    const g = table(2, (b) =>
      b.seat(0).dungeon('mineTunnels', 'lostMineOfPhandelver').seat(1).battlefield(BEARS),
    )
      .at('precombatMain')
      .build();
    dive(g, { rooms: ['Fungi Cavern'] });
    g.expect.pt(BEARS, -2, 2);
    // It lasts through the opponent's turn (CR 611.2a) and ends as the controller's next turn begins (CR 500.1).
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.pt(BEARS, -2, 2);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.pt(BEARS, 2, 2);
  });

  test("Twisted Caverns: target creature can't attack until your next turn", () => {
    const g = table(2, (b) =>
      b.seat(0).dungeon('dungeonLevel', 'dungeonOfTheMadMage').seat(1).battlefield(BEARS),
    )
      .at('precombatMain')
      .build();
    dive(g, { rooms: ['Twisted Caverns'] });
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.expect.canAttack(BEARS, false);
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.expect.canAttack(BEARS, true);
  });

  test('Runestone Caverns: the top two cards are exiled and may be played while they stay exiled', () => {
    const g = table(2, (b) => b.seat(0).dungeon('lostLevel', 'dungeonOfTheMadMage'), [
      'Mountain',
      BEARS,
    ])
      .at('precombatMain')
      .build();
    dive(g, { rooms: ['Runestone Caverns'] });
    g.expect.zone('Mountain', 'exile', { seat: 0 });
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.legal(0, { playLand: { name: 'Mountain', zone: 'exile', seat: 0 } });
    // No duration is stated (CR 611.2a): on a later turn they may still be played.
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.legal(0, { playLand: { name: 'Mountain', zone: 'exile', seat: 0 } });
  });

  test("Muiral's Graveyard: two 1/1 black Skeleton creature tokens", () => {
    const g = table(2, (b) => b.seat(0).dungeon('lostLevel', 'dungeonOfTheMadMage'))
      .at('precombatMain')
      .build();
    dive(g, { rooms: ["Muiral's Graveyard"] });
    expect(count(g, 'Skeleton')).toBe(2);
    g.expect.pt({ name: 'Skeleton', zone: 'battlefield', nth: 0 }, 1, 1);
  });

  test("Mad Wizard's Lair: three cards are drawn and revealed, one of them may be cast without paying its mana cost; the dungeon is completed", () => {
    const g = table(2, (b) => b.seat(0).dungeon('deepMines', 'dungeonOfTheMadMage'), [
      BEARS,
      'Plains',
      'Plains',
    ])
      .at('precombatMain')
      .build();
    g.act(0).cast(DIVE, { pay: true });
    g.pass();
    g.pass();
    g.pass();
    g.pass();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards' || d.purpose !== 'cast')
      throw new Error('expected the cast question');
    expect(d.legal).toHaveLength(1);
    g.expect.eventLog([{ kind: 'cardsRevealed', seat: 0, from: 'hand' }]);
    g.act(0).choose({ kind: 'chooseCards', objects: d.legal });
    settle(g);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 2);
    g.expect.dungeon(0, null);
    g.expect.eventLog([{ kind: 'dungeonCompleted', seat: 0, dungeon: 'dungeonOfTheMadMage' }]);
  });
});

describe('Tomb of Annihilation', () => {
  test('Trapped Entry at four seats: each player loses 1 life', () => {
    const g = table(4).at('precombatMain').build();
    dive(g, { dungeons: [TOMB] });
    g.expect.dungeon(0, 'trappedEntry');
    for (const seat of [0, 1, 2, 3]) g.expect.life(seat, 19);
  });

  test('Veils of Fear at three seats: each player loses 2 life unless they discard a card; a player with no card in hand is not asked (CR 118.12a, 101.4)', () => {
    const g = table(3, (b) =>
      b.seat(0).hand('Plains').dungeon('trappedEntry', 'tombOfAnnihilation').seat(1).hand('Plains'),
    )
      .at('precombatMain')
      .build();
    dive(g, { rooms: ['Veils of Fear'] }, DIVE);
    // Seat 0 is asked first (APNAP), then seat 1; seat 2 has no card and loses the life at once.
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    settle(g);
    g.expect.life(0, 20);
    g.expect.life(1, 18);
    g.expect.life(2, 18);
    g.expect.zone('Plains', 'graveyard', { seat: 0 });
    g.expect.handSize(1, 1);
  });

  test('Sandfall Cell: a player may sacrifice a creature, artifact, or land instead of losing 2 life', () => {
    const g = table(2, (b) =>
      b.seat(0).dungeon('veilsOfFear', 'tombOfAnnihilation').battlefield(BEARS),
    )
      .at('precombatMain')
      .build();
    dive(g);
    g.expect.dungeon(0, 'sandfallCell');
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    // Seat 1 controls nothing it could sacrifice: it loses the life without a question.
    settle(g);
    g.expect.life(0, 18);
    g.expect.life(1, 18);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('Oubliette: discard a card and sacrifice a creature, an artifact, and a land', () => {
    const g = table(2, (b) =>
      b
        .seat(0)
        .hand('Plains')
        .dungeon('trappedEntry', 'tombOfAnnihilation')
        .battlefield(BEARS)
        .battlefield('Sol Ring'),
    )
      .at('precombatMain')
      .build();
    dive(g, { rooms: ['Oubliette'] });
    g.expect.dungeon(0, 'oubliette');
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
    g.expect.handSize(0, 0);
    // One of the four Swamps was sacrificed (they were tapped for the sorcery).
    expect(g.state.seats[0]?.graveyard.length).toBe(5);
  });

  test('Cradle of the Death God: The Atropal, a legendary 4/4 black God Horror with deathtouch; the dungeon is completed', () => {
    const g = table(2, (b) => b.seat(0).dungeon('oubliette', 'tombOfAnnihilation'))
      .at('precombatMain')
      .build();
    dive(g);
    const atropal = derive(g.state, g.object({ name: 'The Atropal', zone: 'battlefield' }));
    expect(atropal.supertypes).toContain('legendary');
    expect(atropal.subtypes).toEqual(['God', 'Horror']);
    expect(atropal.colors).toEqual(['B']);
    expect(
      atropal.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'deathtouch'),
    ).toBe(true);
    g.expect.pt('The Atropal', 4, 4);
    g.expect.dungeon(0, null);
  });
});

describe('completing a dungeon and venturing again (CR 309.7, 701.49c, 704.5t)', () => {
  test('"whenever you complete a dungeon" fires for Lost Mine of Phandelver, and the next venture enters a dungeon again, the completed one allowed', () => {
    const g = table(2, (b) =>
      b.seat(0).hand(DIVE).dungeon('fungiCavern', 'lostMineOfPhandelver').battlefield(LAUREATE),
    )
      .at('precombatMain')
      .build();
    dive(g);
    // Temple of Dumathoin draws a card, the dungeon is removed, and Laureate draws another.
    g.expect.dungeon(0, null);
    g.expect.eventLog([
      { kind: 'ventured', seat: 0, room: 'templeOfDumathoin' },
      { kind: 'dungeonCompleted', seat: 0, dungeon: 'lostMineOfPhandelver' },
    ]);
    expect(g.state.seats[0]?.dungeonsCompleted).toBe(1);
    g.expect.handSize(0, 3);
    const d0 = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast({ name: DIVE, zone: 'hand', nth: 0 }, { pay: true });
    g.pass();
    g.pass();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'dungeon')
      throw new Error('expected the dungeon question');
    expect(d.options).toContain(LOST_MINE);
    g.act(0).chooseOption(LOST_MINE);
    g.expect.dungeon(0, 'caveEntrance');
    expect(g.state.seats[0]?.hand.length).toBe(d0 - 1);
  });

  test('venturing while the marker is on the bottommost room (its ability still on the stack) completes the dungeon and enters the one chosen (CR 701.49c)', () => {
    // The marker is on Dark Pool; the sorcery moves it to Temple of Dumathoin, and the instant ventures with the Temple's ability still on the stack.
    const g2 = table(2, (b) =>
      b.seat(0).hand(DASH).dungeon('darkPool', 'lostMineOfPhandelver').battlefield(LAUREATE),
    )
      .at('precombatMain')
      .build();
    g2.act(0).cast(DIVE, { pay: true });
    g2.pass();
    g2.pass();
    g2.expect.dungeon(0, 'templeOfDumathoin');
    g2.expect.stack([`${LOST_MINE} (ability)`]);
    g2.act(0).cast(DASH, { pay: true });
    g2.pass();
    g2.pass();
    const d = g2.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'dungeon')
      throw new Error('expected the dungeon question');
    g2.act(0).chooseOption(TOMB);
    g2.expect.dungeon(0, 'trappedEntry');
    g2.expect.eventLog([
      { kind: 'dungeonCompleted', seat: 0, dungeon: 'lostMineOfPhandelver' },
      {
        kind: 'ventured',
        seat: 0,
        dungeon: 'tombOfAnnihilation',
        room: 'trappedEntry',
        from: null,
      },
    ]);
  });
});

describe('room abilities triggering an additional time (CR 603.2d)', () => {
  test('the room ability of the room entered triggers twice; the marker does not move further', () => {
    const g = table(2, (b) =>
      b.seat(0).dungeon('caveEntrance', 'lostMineOfPhandelver').battlefield(ECHO),
    )
      .at('precombatMain')
      .build();
    dive(g, { rooms: ['Goblin Lair'] });
    g.expect.dungeon(0, 'goblinLair');
    expect(count(g, 'Goblin')).toBe(2);
  });

  test('two such permanents make three; an opponent’s does not count for your dungeon', () => {
    const g = table(2, (b) =>
      b
        .seat(0)
        .dungeon('caveEntrance', 'lostMineOfPhandelver')
        .battlefield(ECHO)
        .battlefield(ECHO)
        .seat(1)
        .battlefield(ECHO),
    )
      .at('precombatMain')
      .build();
    dive(g, { rooms: ['Goblin Lair'] });
    expect(count(g, 'Goblin')).toBe(3);
  });

  test('the bottommost room: both room abilities resolve before the dungeon is completed (CR 704.5t)', () => {
    const g = table(2, (b) =>
      b.seat(0).dungeon('storeroom', 'lostMineOfPhandelver').battlefield(ECHO),
    )
      .at('precombatMain')
      .build();
    const hand = g.state.seats[0]?.hand.length ?? 0;
    dive(g);
    // Two draws from the two Temple of Dumathoin abilities; the sorcery left the hand.
    g.expect.handSize(0, hand - 1 + 2);
    g.expect.dungeon(0, null);
  });
});

describe('the dungeon data', () => {
  const ids = Object.keys(DUNGEONS) as (keyof typeof DUNGEONS)[];

  test('every room is reachable from the topmost room and the arrows lead down to one bottommost room', () => {
    for (const dungeon of ids) {
      const rooms = roomsOf(dungeon);
      const reachable = new Set([DUNGEONS[dungeon].top as string]);
      for (const room of rooms) {
        for (const to of roomData(dungeon, room)?.exits ?? []) reachable.add(to);
      }
      expect([...reachable].sort()).toEqual([...rooms].sort());
      expect(rooms.filter((room) => roomData(dungeon, room)?.exits.length === 0)).toHaveLength(1);
    }
    expect(VENTURE_DUNGEONS).not.toContain('undercity');
  });

  test('every room effect is a valid triggered ability of the AST', () => {
    for (const dungeon of ids) {
      for (const room of roomsOf(dungeon)) {
        const data = roomData(dungeon, room);
        if (data === undefined) throw new Error('no room');
        const card: CardDefinition = singleFaceCard({
          name: `SYNTHETIC ${data.name}`,
          manaCost: ['1'],
          types: ['enchantment'],
          colors: [],
          colorIdentity: [],
          oracleText: data.text,
          abilities: [
            {
              kind: 'triggered',
              trigger: { kind: 'upkeep', whose: 'you' },
              effect: data.effect,
              ...(data.targets === undefined ? {} : { targets: data.targets }),
            },
          ],
        });
        expect(validateCard(card), `${dungeon} ${room}`).toEqual([]);
      }
    }
  });
});
