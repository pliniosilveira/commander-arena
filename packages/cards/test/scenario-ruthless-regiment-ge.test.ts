// Ruthless Regiment deck (issue 199), group GE: Fireflux Squad, read from the golden corpus through the grammar with no override and played with the scenario DSL.
// "Whenever this creature attacks, you may exile another target attacking creature you control. If you do, reveal cards from the top of your library until you reveal a creature card. Put that
// card onto the battlefield tapped and attacking and the rest on the bottom of your library in a random order." (CR 701.20 reveal, 401.4 library, 508.4 put onto the battlefield attacking, 603.5 may).
// The rulings (2020-04-17): the controller chooses which player or planeswalker the new creature attacks, not necessarily the one Fireflux Squad attacks; it was never declared as an attacker, so
// "whenever a creature attacks" triggers do not see it. With no creature card in the library it is revealed to its end and the exiled creature does not return. CR numbers are as the code cites them
// (the rules text could not be checked).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const SQUAD = real('Fireflux Squad');
const GOBLIN = 'Raging Goblin';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
// "Whenever a creature you control attacks, you gain 1 life": counts the creatures declared as attackers (CR 508.4: not the one put onto the battlefield attacking).
const CHEERS = parsed(
  'Test Cheering Crowd',
  'Enchantment',
  'Whenever a creature you control attacks, you gain 1 life.',
);

describe('Fireflux Squad is valid', () => {
  test('the card', () => {
    expect(validateCard(SQUAD)).toEqual([]);
  });
});

describe('the words are read only where the engine can run them', () => {
  const read = (text: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Not Read',
        typeLine: 'Creature — Human Soldier',
        oracleText: text.replaceAll('~', 'SYNTHETIC Not Read'),
        power: '1',
        toughness: '1',
      }),
    ).support.status;

  test.each([
    // A creature enters attacking only in the effect of an attack trigger of the permanent itself.
    'When ~ enters, reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield tapped and attacking and the rest on the bottom of your library in a random order.',
    // The rest of the cards go where the words say.
    'Whenever ~ attacks, reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield tapped and attacking and the rest on the bottom of your library in any order.',
    // Only "tapped and attacking" is read.
    'Whenever ~ attacks, reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield attacking and the rest on the bottom of your library in a random order.',
  ])('%s', (text) => {
    expect(read(text)).toBe('unsupported');
  });

  test('without the exile, in the attack trigger of the permanent itself', () => {
    expect(
      read(
        'Whenever ~ attacks, reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield tapped and attacking and the rest on the bottom of your library in a random order.',
      ),
    ).toBe('supported');
  });
});

describe('Fireflux Squad', () => {
  const LIBRARY = ['Island', 'Plains', BEARS, 'Mountain', 'Forest'];

  /** Seat 0 attacks with the Squad and the Goblin (and whatever `others` it controls) at seat 1; the other seats have an Island each. */
  function build(
    seats: 2 | 3 | 4,
    options: { library?: readonly string[]; others?: readonly string[]; crowd?: boolean } = {},
  ): ScenarioGame {
    const b = scenario({ seats }).define(SQUAD).define(CHEERS);
    const mine = b
      .seat(0)
      .library(...(options.library ?? LIBRARY))
      .battlefield(SQUAD.name, GOBLIN, ...(options.others ?? []));
    if (options.crowd === true) mine.battlefield(CHEERS.name);
    for (let s = 1; s < seats; s++) b.seat(s).library('Island', 'Island');
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    return g;
  }
  const attack = (g: ScenarioGame, creatures: readonly string[] = [SQUAD.name, GOBLIN]) => {
    g.act(0).declareAttackers(creatures.map((attacker) => ({ attacker, target: { player: 1 } })));
    g.passAll();
  };
  const library = (g: ScenarioGame) => g.state.seats[0]?.library ?? [];
  /** The names of the cards in the library of seat 0, top first (the DSL finds a card by name; `names` are the cards it was built with). */
  const names = (g: ScenarioGame, known: readonly string[]) => {
    const byId = new Map<string, string>();
    for (const name of new Set(known)) {
      for (const o of g.find({ name, zone: 'library', seat: 0 })) byId.set(o.id, name);
    }
    return library(g).map((id) => byId.get(id) ?? '?');
  };

  test('exiles the other attacker, reveals to the first creature and puts it onto the battlefield tapped and attacking; the rest go to the bottom', () => {
    const g = build(2);
    const goblin = g.id(GOBLIN);
    const before = library(g).length;
    attack(g);
    g.act(0).accept();
    g.expect.zone(GOBLIN, 'exile');
    // CR 508.4: with one opponent there is nothing to choose; the card found attacks that player.
    g.expect.tapped(BEARS, true);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    const bears = g.object(BEARS);
    expect(g.state.combat?.attackers.find((a) => a.object === bears.id)?.target).toEqual({
      kind: 'player',
      seat: 1,
    });
    // CR 400.7, 506.4: the Goblin that was exiled is a new object in exile and no longer an attacker.
    expect(g.state.objects[goblin]?.zone).not.toBe('battlefield');
    // Three of the five cards remain: the two revealed before the creature on the bottom (CR 401.4), the rest above them untouched.
    expect(library(g)).toHaveLength(before - 1);
    const left = names(g, LIBRARY);
    expect(left.slice(0, 2)).toEqual(['Mountain', 'Forest']);
    expect(left.slice(2).sort()).toEqual(['Island', 'Plains']);
    g.expect.invariants();
  });

  test('the creature put onto the battlefield was never declared as an attacker: "whenever a creature attacks" does not see it (CR 508.4)', () => {
    const g = build(2, { crowd: true });
    g.act(0).declareAttackers([
      { attacker: SQUAD.name, target: { player: 1 } },
      { attacker: GOBLIN, target: { player: 1 } },
    ]);
    // Three triggers of one declaration: the Squad's and one of the crowd for each declared attacker (CR 603.3b: their controller orders them).
    const order = g.state.pending;
    if (order?.kind === 'orderTriggers') {
      g.act(0).orderTriggers(...order.triggers.map((_, index) => index));
    }
    for (let i = 0; i < 6 && g.state.stack.length > 0; i++) {
      if (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
      else g.passAll();
    }
    g.expect.tapped(BEARS, true);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    // Two creatures were declared, so two lives, and never a third for the creature put onto the battlefield attacking (a trigger already on the stack resolves though its creature was exiled).
    expect(g.state.seats[0]?.life).toBe(42);
    expect(g.state.turnLog.attackedWith.some((a) => a.object === g.object(BEARS).id)).toBe(false);
    g.expect.invariants();
  });

  test('declining does nothing: nobody is exiled and no card is revealed', () => {
    const g = build(2);
    const before = [...library(g)];
    attack(g);
    g.act(0).decline();
    g.expect.zone(GOBLIN, 'battlefield', { seat: 0 });
    expect(library(g)).toEqual(before);
    g.expect.noObject(BEARS, { zone: 'battlefield' });
    g.expect.invariants();
  });

  test('with no other attacking creature there is nothing to exile and the ability does nothing', () => {
    const g = build(2);
    const before = [...library(g)];
    attack(g, [SQUAD.name]);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(library(g)).toEqual(before);
    g.expect.noObject(BEARS, { zone: 'battlefield' });
  });

  test('a creature that is not attacking is not a target: the one that stays home is not exiled', () => {
    const g = build(2, { others: ['Giant Spider'] });
    attack(g);
    g.act(0).accept();
    g.expect.zone(GOBLIN, 'exile');
    g.expect.zone('Giant Spider', 'battlefield', { seat: 0 });
  });

  test('a creature of an opponent is not a target (it must be one you control)', () => {
    // Only the Goblin of seat 0 can be the target; seat 1's Goblin is on its side of the table and does not attack.
    const b = scenario({ seats: 2 }).define(SQUAD);
    b.seat(0)
      .library(...LIBRARY)
      .battlefield(SQUAD.name);
    b.seat(1).library('Island', 'Island').battlefield(GOBLIN);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    attack(g, [SQUAD.name]);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.zone(GOBLIN, 'battlefield', { seat: 1 });
  });

  test('with no creature card in the library it is revealed to its end, the exiled creature does not return, and the library keeps every card', () => {
    const g = build(2, { library: ['Island', 'Plains', 'Mountain'] });
    attack(g);
    g.act(0).accept();
    g.expect.zone(GOBLIN, 'exile');
    expect(library(g)).toHaveLength(3);
    expect(names(g, ['Island', 'Plains', 'Mountain']).sort()).toEqual([
      'Island',
      'Mountain',
      'Plains',
    ]);
    g.expect.invariants();
  });

  test('the first creature card found is the one put onto the battlefield: a creature further down stays', () => {
    const g = build(2, { library: ['Island', ANGEL, BEARS] });
    attack(g);
    g.act(0).accept();
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.tapped(ANGEL, true);
    expect(names(g, ['Island', ANGEL, BEARS])).toContain(BEARS);
    g.expect.noObject(BEARS, { zone: 'battlefield' });
  });

  test.each([3, 4] as const)(
    '%i seats: the controller chooses which player the new creature attacks, not necessarily the one the Squad attacks (CR 508.4)',
    (seats) => {
      const g = build(seats);
      attack(g);
      g.act(0).accept();
      expect(g.state.pending).toMatchObject({
        kind: 'chooseOption',
        seat: 0,
        purpose: 'attackTarget',
        options: Array.from({ length: seats - 1 }, (_, i) => `player:${i + 1}`),
      });
      const last = seats - 1;
      g.act(0).chooseOption(`player:${last}`);
      const bears = g.object(BEARS);
      expect(g.state.combat?.attackers.find((a) => a.object === bears.id)?.target).toEqual({
        kind: 'player',
        seat: last,
      });
      // The Squad still attacks seat 1.
      expect(g.state.combat?.attackers.find((a) => a.object === g.id(SQUAD.name))?.target).toEqual({
        kind: 'player',
        seat: 1,
      });
      g.expect.tapped(BEARS, true);
      g.expect.invariants();
    },
  );

  test("the new creature may attack a player other than the one the Squad attacks, and the Squad's own target stays as declared", () => {
    const g = build(3);
    g.act(0).declareAttackers([
      { attacker: SQUAD.name, target: { player: 2 } },
      { attacker: GOBLIN, target: { player: 1 } },
    ]);
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseOption('player:1');
    const attackers = g.state.combat?.attackers ?? [];
    expect(attackers.find((a) => a.object === g.object(BEARS).id)?.target).toEqual({
      kind: 'player',
      seat: 1,
    });
    expect(attackers.find((a) => a.object === g.id(SQUAD.name))?.target).toEqual({
      kind: 'player',
      seat: 2,
    });
  });

  test('the new creature deals combat damage to the player it attacks', () => {
    const g = build(3, { library: [BEARS] });
    attack(g);
    g.act(0).accept();
    g.act(0).chooseOption('player:2');
    g.passAll();
    g.advanceTo('endOfCombat', { attack: false });
    // The Squad (4) hits seat 1; Grizzly Bears (2) hits seat 2.
    expect(g.state.seats[1]?.life).toBe(36);
    expect(g.state.seats[2]?.life).toBe(38);
  });
});
