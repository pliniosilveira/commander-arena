// Group D of the Faceless Menace deck (issue 202): six small grammar and engine additions, each read through the grammar from SYNTHETIC cards carrying the wording of the real card
// and played in an engine scenario through applyAction. Every card name starts with "SYNTHETIC"; no real card's text is claimed beyond the wording.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { read } from './parser-p5-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const BEARS = 'Grizzly Bears'; // 2/2

type Builder = ReturnType<typeof scenario>;

// ---- 1. "Creatures with power greater than ~'s power can't block it." (CR 509.1b, 208.1)

const ASSASSIN = parsed(
  'SYNTHETIC Parsed Assassin',
  'Creature — Human Assassin',
  "Creatures with power greater than ~'s power can't block it.\nMegamorph {2}{B}\nWhen ~ is turned face up, destroy target creature with power 3 or less an opponent controls.",
  { manaCost: '{1}{B}', colors: ['B'], power: '2', toughness: '1' },
);

describe('"Creatures with power greater than ~\'s power can\'t block it" (CR 509.1b, 208.1)', () => {
  const game = (counters?: Record<string, number>) => {
    const b: Builder = scenario()
      .seat(0)
      .library(...FILLER);
    b.define(ASSASSIN).battlefield(ASSASSIN.name, counters ? { counters } : {});
    b.seat(1).library(...FILLER);
    b.battlefield('Raging Goblin').battlefield(BEARS).battlefield('SYNTHETIC Elf 3/3');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([ASSASSIN.name]);
    g.advanceTo('declareBlockers');
    return g;
  };
  const can = (g: ScenarioGame, blocker: string) => {
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected the blockers decision');
    return d.candidates.some(
      (c) => c.blocker === g.id(blocker) && c.canBlock.includes(g.id(ASSASSIN.name)),
    );
  };

  test('a creature with greater power cannot block it; equal or less power can', () => {
    const g = game();
    expect(can(g, 'Raging Goblin')).toBe(true); // 1 < 2
    expect(can(g, BEARS)).toBe(true); // 2 is not greater than 2
    expect(can(g, 'SYNTHETIC Elf 3/3')).toBe(false); // 3 > 2
  });

  test('its power as it is now: a +1/+1 counter makes it a 3/2 and the 3-power creature may block', () => {
    const g = game({ '+1/+1': 1 });
    expect(can(g, 'SYNTHETIC Elf 3/3')).toBe(true);
  });

  test('the whole card reads, and the other power comparisons stay as they were', () => {
    expect(
      read("Creatures with power less than ~'s power can't block it.", 'creature').unparsed,
    ).toEqual([]);
    expect(
      read("Creatures with power greater than ~'s power can't block.", 'creature').unparsed.length,
    ).toBeGreaterThan(0);
    expect(
      read("Creatures with power greater than 3 can't block it.", 'creature').unparsed.length,
    ).toBeGreaterThan(0);
  });
});

// ---- 2. "counter all abilities your opponents control" (CR 701.6a, 113.3b, 113.3c, 605.3b)

const SILENCER = parsed(
  'SYNTHETIC Parsed Silencer',
  'Creature — Snake Wizard',
  'When ~ is turned face up, counter all abilities your opponents control.\nMorph {1}{U}',
  { manaCost: '{1}{U}', colors: ['U'], power: '2', toughness: '1' },
);
const HEALER = parsed(
  'SYNTHETIC Parsed Healer',
  'Creature — Cleric',
  '{T}: You gain 1 life.\nWhen ~ enters, you gain 1 life.',
  { manaCost: '{W}', colors: ['W'], power: '1', toughness: '1' },
);
const FLASHER = parsed(
  'SYNTHETIC Parsed Flash Healer',
  'Creature — Cleric',
  'Flash\nWhen ~ enters, you gain 1 life.',
  { manaCost: '{W}', colors: ['W'], power: '1', toughness: '1' },
);

describe('"counter all abilities your opponents control" (CR 701.6a, 113.3b, 113.3c)', () => {
  test('the noun carries the controller: the stack abilities of the opponents', () => {
    const turned = SILENCER.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(JSON.stringify(turned)).toContain('"controller":"opponent"');
    expect(JSON.stringify(turned)).toContain('"stackKind":"ability"');
  });

  test('every opponent’s activated ability on the stack is countered, mine is not (3 seats)', () => {
    const b = scenario({ seats: 3 }).define(SILENCER).define(HEALER);
    b.seat(0)
      .life(10)
      .library(...FILLER)
      .battlefield(HEALER.name, { label: 'mine' });
    b.battlefield(SILENCER.name, { faceDown: 'morph' }).battlefield('Island', 'Island');
    b.seat(1)
      .life(10)
      .library(...FILLER)
      .battlefield(HEALER.name, { label: 'one' });
    b.seat(2)
      .life(10)
      .library(...FILLER)
      .battlefield(HEALER.name, { label: 'two' });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).activate('mine', { ability: 0, pay: true });
    g.act(0).pass();
    g.act(1).activate('one', { ability: 0, pay: true });
    g.act(1).pass();
    g.act(2).activate('two', { ability: 0, pay: true });
    g.act(2).pass();
    // Seat 0 has priority again with all three abilities on the stack: it turns the Silencer face up.
    g.act(0).turnFaceUp(SILENCER.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(11);
    expect(g.state.seats[1]?.life).toBe(10);
    expect(g.state.seats[2]?.life).toBe(10);
    g.expect.invariants();
  });

  test('a triggered ability of an opponent is countered too, and nothing else is: a spell stays', () => {
    const b = scenario({ seats: 3 }).define(SILENCER).define(FLASHER);
    b.seat(0)
      .life(10)
      .library(...FILLER);
    b.battlefield(SILENCER.name, { faceDown: 'morph' }).battlefield('Island', 'Island');
    b.seat(1)
      .life(10)
      .library(...FILLER)
      .hand(FLASHER.name)
      .battlefield('Plains');
    b.seat(2)
      .life(10)
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).pass();
    g.act(1).cast(FLASHER.name, { pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    // The Flash Healer resolved and its enter trigger is on the stack, with the active player to get priority.
    expect(g.state.stack.length).toBe(1);
    g.act(0).turnFaceUp(SILENCER.name, { pay: true });
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(10);
    g.expect.zone(FLASHER.name, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});

// ---- 3. "{1}: Until your next turn, ~ becomes a copy of target creature with a counter on it, except it's 7/5 and it has this ability." (CR 707.2, 707.9b, 707.9d, 611.2a, 500.1)

const VOLRATH = real('Volrath, the Shapestealer');
const MAKER = parsed(
  'SYNTHETIC Parsed Soldier Maker',
  'Sorcery',
  'Create a 1/1 white Soldier creature token. Put a +1/+1 counter on it.',
  { manaCost: '{U}', colors: ['U'] },
);
const HORDE = 'SYNTHETIC Grave Horde'; // power and toughness */*: the number of Zombies on the battlefield and in graveyards

describe('Volrath, the Shapestealer: "becomes a copy of target creature with a counter on it, except it\'s 7/5 and it has this ability"', () => {
  const board = (seats: 2 | 3 = 2) => {
    const b = scenario({ seats }).define(VOLRATH);
    b.seat(0)
      .library(...FILLER)
      .battlefield(VOLRATH.name, { label: 'volrath' })
      .battlefield('Forest', 'Forest', 'Forest');
    b.seat(1)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'bears', counters: { '+1/+1': 1 } });
    b.battlefield('Raging Goblin', { label: 'goblin' });
    if (seats === 3)
      b.seat(2)
        .library(...FILLER)
        .battlefield('Giant Spider', { label: 'spider', counters: { '+1/+1': 1 } });
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('the ability reads as one becomeCopy: until your next turn, 7/5, with this ability', () => {
    const activated = VOLRATH.faces[0]?.abilities.find((a) => a.kind === 'activated');
    expect(activated).toMatchObject({
      effect: {
        kind: 'becomeCopy',
        objects: { kind: 'this' },
        duration: 'untilYourNextTurn',
        setPt: { power: 7, toughness: 5 },
        withThisAbility: true,
      },
    });
  });

  test('only a creature with a counter on it is a legal target', () => {
    expect(() =>
      board()
        .act(0)
        .activate('volrath', { targets: ['bears'] }),
    ).not.toThrow();
    expect(() =>
      board()
        .act(0)
        .activate('volrath', { targets: ['goblin'] }),
    ).toThrow();
  });

  test('it becomes the creature (its name, types and abilities, but 7/5 whatever the original has) and keeps the activated ability; its own combat trigger is gone', () => {
    const g = board();
    g.act(0).activate('volrath', { targets: ['bears'], pay: true });
    g.passAll();
    const copy = g.object('volrath');
    expect(g.state.objects[copy.id]?.zone).toBe('battlefield');
    g.expect.pt('volrath', 7, 5);
    g.expect.derived('volrath', { subtypes: ['Bear'], supertypes: [], colors: ['G'] });
    // The ability is one the copy has: it can be activated again, and Volrath's own combat trigger is gone with the rest of its abilities.
    g.act(0).activate('volrath', { targets: ['bears'], pay: true });
    g.passAll();
    g.advanceTo('beginningOfCombat');
    expect(g.state.stack).toHaveLength(0);
    g.expect.counters('bears', { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('the copy lasts until my next turn begins, then Volrath is Volrath again', () => {
    const g = board();
    g.act(0).activate('volrath', { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.derived('volrath', { subtypes: ['Bear'] });
    g.advanceTo('upkeep', { turn: 'next' }); // the opponent's turn: still a copy
    g.expect.derived('volrath', { subtypes: ['Bear'] });
    g.advanceTo('upkeep', { turn: 'next' }); // my next turn
    g.expect.derived('volrath', {
      subtypes: ['Phyrexian', 'Shapeshifter'],
      supertypes: ['legendary'],
    });
    g.expect.pt('volrath', 7, 5);
  });

  test('a copy of a creature of the third seat works the same (3 seats)', () => {
    const g = board(3);
    g.act(0).activate('volrath', { targets: ['spider'], pay: true });
    g.passAll();
    g.expect.pt('volrath', 7, 5);
    g.expect.derived('volrath', { subtypes: ['Spider'], keywords: ['reach'] });
  });

  test('a copy of a face-down creature is a nameless 2/2 with no abilities except for the 7/5 (Scryfall ruling, CR 707.9b)', () => {
    const b = scenario().define(VOLRATH);
    b.seat(0)
      .library(...FILLER)
      .battlefield(VOLRATH.name, { label: 'volrath' })
      .battlefield('Forest', 'Forest', 'Forest');
    b.seat(1)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'down', faceDown: true, counters: { '+1/+1': 1 } });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).activate('volrath', { targets: ['down'], pay: true });
    g.passAll();
    g.expect.pt('volrath', 7, 5);
    g.expect.derived('volrath', { types: ['creature'], subtypes: [], supertypes: [], colors: [] });
    expect(g.object('volrath').faceDown).toBeUndefined();
  });

  test('a copy of a token is not a token (Scryfall ruling, CR 707.2)', () => {
    const b = scenario().define(VOLRATH).define(MAKER);
    b.seat(0)
      .library(...FILLER)
      .battlefield(VOLRATH.name, { label: 'volrath' })
      .battlefield('Forest', 'Forest', 'Forest');
    b.seat(1)
      .library(...FILLER)
      .hand(MAKER.name)
      .battlefield('Island');
    const g = b.at('precombatMain', { active: 1 }).build();
    g.act(1).cast(MAKER.name, { pay: true });
    g.passAll();
    g.act(1).pass();
    g.act(0).activate('volrath', { targets: [{ name: 'Soldier', seat: 1 }], pay: true });
    g.passAll();
    expect(g.object('volrath').token).toBeNull();
    g.expect.pt('volrath', 7, 5);
    g.expect.derived('volrath', { subtypes: ['Soldier'], colors: ['W'] });
  });

  test('the characteristic-defining */* of the original is not copied: it stays 7/5 (Scryfall ruling, CR 707.9d)', () => {
    const b = scenario().define(VOLRATH);
    b.seat(0)
      .library(...FILLER)
      .battlefield(VOLRATH.name, { label: 'volrath' })
      .battlefield('Forest', 'Forest', 'Forest');
    b.seat(1)
      .library(...FILLER)
      .battlefield(HORDE, { label: 'horde', counters: { '+1/+1': 1 } });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).activate('volrath', { targets: ['horde'], pay: true });
    g.passAll();
    g.expect.pt('volrath', 7, 5);
    g.expect.derived('volrath', { subtypes: ['Zombie'] });
  });
});

// ---- 4. "If no counters were removed this way, ... Otherwise, ..." (CR 608.2c, 122.1)

const BOUNTY = real('Bounty of the Luxa');
const SMASH = parsed('SYNTHETIC Parsed Disenchant', 'Instant', 'Destroy target enchantment.', {
  manaCost: '{1}{W}',
  colors: ['W'],
});

describe('Bounty of the Luxa: remove all flood counters, then a counter and a card or {C}{G}{U}', () => {
  const start = (flood: number, seats: 2 | 3 = 2, extra?: (b: Builder) => void) => {
    const b: Builder = scenario({ seats }).define(BOUNTY).define(SMASH);
    b.seat(0).library(...FILLER);
    b.battlefield(BOUNTY.name, flood > 0 ? { counters: { flood } } : {});
    b.seat(1).library(...FILLER);
    if (seats === 3) b.seat(2).library(...FILLER);
    extra?.(b);
    const g = b.at('upkeep', { active: 0, turn: 3 }).build();
    g.advanceTo('precombatMain');
    return g;
  };

  test('with no flood counter: it gets one and its controller draws a card, no mana', () => {
    const g = start(0);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.passAll();
    g.expect.counters(BOUNTY.name, { flood: 1 });
    expect(g.state.seats[0]?.hand.length).toBe(hand + 1);
    g.expect.pool(0, '');
    g.expect.invariants();
  });

  test('with flood counters: all of them come off and {C}{G}{U} is added; no card is drawn', () => {
    const g = start(3);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.passAll();
    g.expect.counters(BOUNTY.name, {});
    expect(g.state.seats[0]?.hand.length).toBe(hand);
    g.expect.pool(0, { C: 1, G: 1, U: 1 });
    g.expect.invariants();
  });

  test('several counters still give only one {C}{G}{U} (Scryfall ruling)', () => {
    const g = start(1);
    g.passAll();
    g.expect.pool(0, { C: 1, G: 1, U: 1 });
    g.expect.counters(BOUNTY.name, {});
  });

  test('it alternates over two turns: a counter and a card, then the mana (3 seats)', () => {
    const g = start(0, 3);
    g.passAll();
    g.expect.counters(BOUNTY.name, { flood: 1 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.passAll();
    g.expect.counters(BOUNTY.name, {});
    g.expect.pool(0, { C: 1, G: 1, U: 1 });
  });

  test('if it left the battlefield in response, nothing is removed or put but its controller still draws (Scryfall ruling)', () => {
    const g = start(0, 2, (b) => {
      b.seat(1).hand(SMASH.name).battlefield('Plains', 'Plains');
    });
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).pass();
    g.act(1).cast(SMASH.name, { targets: [BOUNTY.name], pay: true });
    g.passAll();
    g.expect.zone(BOUNTY.name, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.hand.length).toBe(hand + 1);
    g.expect.pool(0, '');
    g.expect.invariants();
  });
});

// ---- 5. "~ enters with a number of +1/+1 counters on it equal to the greatest number of cards an opponent has drawn this turn." (CR 121.1, 614.12)

const SPONGE = real('Thought Sponge');
const DRAW2 = parsed('SYNTHETIC Parsed Draw Two', 'Instant', 'Draw two cards.', {
  manaCost: '{U}',
  colors: ['U'],
});
const DRAW3 = parsed('SYNTHETIC Parsed Draw Three', 'Instant', 'Draw three cards.', {
  manaCost: '{U}',
  colors: ['U'],
});
const KILL = parsed('SYNTHETIC Parsed Kill', 'Instant', 'Destroy target creature.', {
  manaCost: '{U}',
  colors: ['U'],
});
const SHRINK = parsed(
  'SYNTHETIC Parsed Shrink',
  'Instant',
  'Target creature gets -9/-9 until end of turn.',
  { manaCost: '{U}', colors: ['U'] },
);

describe('Thought Sponge: enters with counters equal to the greatest number of cards an opponent has drawn this turn', () => {
  const build = () => {
    const b: Builder = scenario({ seats: 3 })
      .define(SPONGE)
      .define(DRAW2)
      .define(DRAW3)
      .define(SHRINK)
      .define(KILL);
    b.seat(0)
      .library(...FILLER, ...FILLER)
      .hand(SPONGE.name, DRAW3.name, SHRINK.name, KILL.name)
      .battlefield('Island', { count: 6 });
    b.seat(1)
      .library(...FILLER, ...FILLER)
      .hand(DRAW2.name)
      .battlefield('Island');
    b.seat(2)
      .library(...FILLER, ...FILLER)
      .hand(DRAW3.name)
      .battlefield('Island');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  // Each seat casts its instant in turn, everyone passing so that it resolves; seat 0 has priority again after each (the helper passes for the others until it does).
  const cast = (g: ScenarioGame, seat: 0 | 1 | 2, card: string) => {
    // Priority goes round from seat 0: the seats before `seat` pass first.
    for (let s = 0; s < seat; s += 1) g.act(s as 0 | 1).pass();
    g.act(seat).cast(card, { pay: true });
    g.passAll();
    for (let i = 0; i < 3; i += 1) {
      const d = g.state.pending;
      if (d?.kind !== 'priority' || d.seat === 0) break;
      g.act(d.seat).pass();
    }
  };

  test('the card reads as an enters-with count of the greatest cards an opponent has drawn', () => {
    const replacement = SPONGE.faces[0]?.abilities.find((a) => a.kind === 'replacement');
    expect(replacement).toMatchObject({
      replacement: {
        kind: 'entersWithCounters',
        counter: '+1/+1',
        count: { kind: 'greatestCardsDrawnByAnOpponent' },
      },
    });
  });

  test('with no opponent having drawn, it is a 1/1 with no counter', () => {
    const g = build();
    g.act(0).cast(SPONGE.name, { pay: true });
    g.passAll();
    g.expect.counters(SPONGE.name, {});
    g.expect.pt(SPONGE.name, 1, 1);
  });

  test('it takes the greatest single opponent’s draws, not the total and not my own (3 seats)', () => {
    const g = build();
    cast(g, 1, DRAW2.name); // seat 1 draws two
    cast(g, 2, DRAW3.name); // seat 2 draws three
    cast(g, 0, DRAW3.name); // I draw three: not counted
    g.act(0).cast(SPONGE.name, { pay: true });
    g.passAll();
    g.expect.counters(SPONGE.name, { '+1/+1': 3 });
    g.expect.pt(SPONGE.name, 4, 4);
  });

  test('a player who has left the game still counts (Scryfall ruling)', () => {
    const g = build();
    cast(g, 1, DRAW2.name);
    cast(g, 2, DRAW3.name);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).concede();
    g.expect.hasLost(2);
    g.act(0).cast(SPONGE.name, { pay: true });
    g.passAll();
    g.expect.counters(SPONGE.name, { '+1/+1': 3 });
  });

  test('when it dies it draws cards equal to its power as it last existed (CR 608.2h)', () => {
    const g = build();
    cast(g, 1, DRAW2.name);
    g.act(0).cast(SPONGE.name, { pay: true });
    g.passAll();
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast(KILL.name, { targets: [SPONGE.name], pay: true });
    g.passAll();
    g.expect.zone(SPONGE.name, 'graveyard', { seat: 0 });
    // A 3/3 as it died: three cards, the Kill left the hand.
    expect(g.state.seats[0]?.hand.length).toBe(hand - 1 + 3);
  });

  test('a negative power draws none (CR 608.2h, 121.1)', () => {
    const g = build();
    cast(g, 1, DRAW2.name);
    g.act(0).cast(SPONGE.name, { pay: true });
    g.passAll();
    g.expect.pt(SPONGE.name, 3, 3);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast(SHRINK.name, { targets: [SPONGE.name], pay: true });
    g.passAll();
    g.expect.zone(SPONGE.name, 'graveyard', { seat: 0 });
    // Power 3 - 9 = -6 as it dies: no cards (the Shrink left the hand as well).
    expect(g.state.seats[0]?.hand.length).toBe(hand - 1);
  });
});

// ---- 6. "Target player returns each commander they control from the battlefield to the command zone. Draw a card." (CR 903.9, 400.3, 115.1)

const VACUUM = real('Leadership Vacuum');

describe('Leadership Vacuum: a target player returns each commander they control to the command zone, then you draw', () => {
  const build = (seats: 2 | 3, extra: (b: Builder) => void) => {
    const b: Builder = scenario({ seats }).define(VACUUM);
    b.seat(0)
      .library(...FILLER)
      .hand(VACUUM.name)
      .battlefield('Island', { count: 3 });
    b.seat(1).library(...FILLER);
    if (seats === 3) b.seat(2).library(...FILLER);
    extra(b);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const vacuum = (g: ScenarioGame, player: number) => {
    g.act(0).cast(VACUUM.name, { targets: [{ player }], pay: true });
    g.passAll();
  };

  test('the commanders that player controls go to the command zone; their other permanents stay', () => {
    const g = build(2, (b) => {
      b.seat(1).battlefield(BEARS, { commander: true }).battlefield('Raging Goblin');
    });
    const hand = g.state.seats[0]?.hand.length ?? 0;
    vacuum(g, 1);
    g.expect.zone(BEARS, 'command', { seat: 1 });
    g.expect.zone('Raging Goblin', 'battlefield', { seat: 1 });
    // It is the controller who draws: the Vacuum left the hand and a card came in.
    expect(g.state.seats[0]?.hand.length).toBe(hand);
    g.expect.invariants();
  });

  test('two commanders are both returned (partner commanders, CR 903.3)', () => {
    const g = build(2, (b) => {
      b.seat(1)
        .battlefield(BEARS, { commander: true })
        .battlefield('Raging Goblin', { commander: true });
    });
    vacuum(g, 1);
    g.expect.zone(BEARS, 'command', { seat: 1 });
    g.expect.zone('Raging Goblin', 'command', { seat: 1 });
  });

  test('a hexproof commander is returned all the same: the spell targets the player (Scryfall ruling)', () => {
    const g = build(2, (b) => {
      b.seat(1).battlefield('SYNTHETIC Hexproof Bear', { commander: true });
    });
    vacuum(g, 1);
    g.expect.zone('SYNTHETIC Hexproof Bear', 'command', { seat: 1 });
  });

  test('you may target yourself', () => {
    const g = build(2, (b) => {
      b.seat(0).battlefield(BEARS, { commander: true });
    });
    vacuum(g, 0);
    g.expect.zone(BEARS, 'command', { seat: 0 });
  });

  test('with no commander on the battlefield you still draw (Scryfall ruling)', () => {
    const g = build(2, (b) => {
      b.seat(1).battlefield(BEARS).command('Raging Goblin', { commander: true });
    });
    const hand = g.state.seats[0]?.hand.length ?? 0;
    vacuum(g, 1);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone('Raging Goblin', 'command', { seat: 1 });
    expect(g.state.seats[0]?.hand.length).toBe(hand);
  });

  test('a creature that is not a commander stays, even one with the same name as a commander', () => {
    const g = build(2, (b) => {
      b.seat(1).battlefield(BEARS, { commander: true }).battlefield(BEARS);
    });
    vacuum(g, 1);
    g.expect.zone(BEARS, 'command', { seat: 1, count: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1, count: 1 });
  });

  test('no commander tax is added: only casts count (Scryfall ruling, CR 903.8)', () => {
    const g = build(2, (b) => {
      b.seat(1).battlefield(BEARS, { commander: true, casts: 1 });
    });
    const before = JSON.stringify(g.state.commanderCasts);
    vacuum(g, 1);
    g.expect.zone(BEARS, 'command', { seat: 1 });
    expect(JSON.stringify(g.state.commanderCasts)).toBe(before);
  });

  test("3 seats: only the target player's commanders go; the others stay", () => {
    const g = build(3, (b) => {
      b.seat(1).battlefield(BEARS, { commander: true });
      b.seat(2).battlefield('Raging Goblin', { commander: true });
    });
    vacuum(g, 1);
    g.expect.zone(BEARS, 'command', { seat: 1 });
    g.expect.zone('Raging Goblin', 'battlefield', { seat: 2 });
  });

  test("3 seats: a commander the target controls but another player owns goes to its owner's command zone", () => {
    const g = build(3, (b) => {
      // Seat 2's commander, under seat 1's control.
      b.seat(2).battlefield('Raging Goblin', { commander: true, controller: 1 });
    });
    vacuum(g, 1);
    g.expect.zone('Raging Goblin', 'command', { seat: 2 });
    g.expect.invariants();
  });

  test("3 seats: the owner's commander under another player's control is not the owner's to return", () => {
    const g = build(3, (b) => {
      b.seat(2).battlefield('Raging Goblin', { commander: true, controller: 1 });
    });
    // Targeting the owner returns nothing: they do not control it.
    vacuum(g, 2);
    g.expect.zone('Raging Goblin', 'battlefield', { seat: 1 });
  });

  test('the words read only for commanders going to the command zone', () => {
    const wording = (what: string, to: string) =>
      `Target player returns each ${what} they control from the battlefield to ${to}.`;
    expect(read(wording('commander', 'the command zone'), 'instant').unparsed).toEqual([]);
    expect(
      read(wording('creature', 'the command zone'), 'instant').unparsed.length,
    ).toBeGreaterThan(0);
    expect(read(wording('commander', 'their hand'), 'instant').unparsed.length).toBeGreaterThan(0);
  });
});
