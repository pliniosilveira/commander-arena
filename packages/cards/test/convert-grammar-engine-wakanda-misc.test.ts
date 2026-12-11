// The Wakanda Forever deck, group "spells and library or graveyard effects": the REAL Oracle text of Ancestral Communion, Hammer of Nazahn, Loyal Retainers, N'Yami-Class Mother Ship,
// Scourglass and Wakanda Forever! from the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction, so the
// nodes the parser writes for the real text are what the engine runs. Pins: CR 110.1 and 205.2a (the permanents that are neither artifacts nor lands), CR 602.5b and 508.1 (activation timing),
// CR 603.2 (a condition of the event, read once), CR 707.10 and 707.10c (a copy of a spell and its new target), CR 701.3 (attach), CR 701.20a, 608.2c and 608.2d (look at and reveal the top
// cards), CR 122.1b and 122.6 (a keyword counter, entering with one).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const SOL_RING = 'Sol Ring';
const SWAMP = 'Swamp';
const LIBRARY = Array.from({ length: 10 }, () => SWAMP);
const LEGEND = parsed('SYNTHETIC Legendary Bear', 'Legendary Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '3',
  toughness: '3',
  colors: ['G'],
});
const PLAIN = parsed('SYNTHETIC Plain Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const ARTIFACT_LAND = parsed('SYNTHETIC Artifact Land', 'Artifact Land', '');
const ENCHANTMENT = parsed('SYNTHETIC Enchantment', 'Enchantment', '', { manaCost: '{1}' });
const ARTIFACT_CREATURE = parsed('SYNTHETIC Iron Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{3}',
  power: '1',
  toughness: '1',
});

/** A scenario that defines every card given, one after the other. */
const define = (seats: 2 | 3 | 4, ...defs: readonly CardDefinition[]) =>
  defs.reduce((builder, def) => builder.define(def), scenario({ seats }));

describe('Scourglass: "Destroy all permanents except for artifacts and lands. Activate only during your upkeep."', () => {
  const scourglass = real('Scourglass');
  const NAME = scourglass.name;

  const start = (step: 'upkeep' | 'precombatMain', active: 0 | 1 = 0) =>
    define(2, scourglass, LEGEND, PLAIN, ARTIFACT_LAND, ENCHANTMENT, ARTIFACT_CREATURE)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME, BEARS, ENCHANTMENT.name, ARTIFACT_LAND.name, SOL_RING, SWAMP)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER, LEGEND.name, ARTIFACT_CREATURE.name, ENCHANTMENT.name, SWAMP)
      .at(step, { active, turn: 3, priority: 0 })
      .build();

  test('its AST: the destroy selects the permanents that are neither artifacts nor lands', () => {
    const ability = scourglass.faces[0]?.abilities.find((a) => a.kind === 'activated');
    expect(ability).toMatchObject({
      kind: 'activated',
      effect: {
        kind: 'destroy',
        objects: { kind: 'each', filter: { notTypes: ['artifact', 'land'] } },
      },
    });
  });

  test('during its controller’s upkeep it destroys every nonartifact nonland permanent of every player', () => {
    const g = start('upkeep');
    g.act(0).activate(NAME);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(ENCHANTMENT.name, 'graveyard', { seat: 0 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.zone(LEGEND.name, 'graveyard', { seat: 1 });
    g.expect.zone(ENCHANTMENT.name, 'graveyard', { seat: 1 });
    // CR 205.2a: an artifact creature is an artifact, so it stays; artifacts and lands stay.
    g.expect.zone(ARTIFACT_CREATURE.name, 'battlefield', { seat: 1 });
    g.expect.zone(ARTIFACT_LAND.name, 'battlefield', { seat: 0 });
    g.expect.zone(SOL_RING, 'battlefield', { seat: 0 });
    g.expect.zone(SWAMP, 'battlefield', { seat: 0 });
    g.expect.zone(SWAMP, 'battlefield', { seat: 1 });
    // The sacrifice is a cost: Scourglass itself is in the graveyard.
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('it cannot be activated outside the upkeep of its controller (CR 602.5b)', () => {
    const main = start('precombatMain');
    main.expect.illegal(0, { activate: NAME });
    main.expect.legal(0, 'pass');
    const theirs = start('upkeep', 1);
    theirs.expect.illegal(0, { activate: NAME });
    const upkeep = start('upkeep');
    upkeep.expect.legal(0, { activate: NAME });
  });
});

const yard = (name: string, seat: 0 | 1) => ({ name, zone: 'graveyard' as const, seat });

describe('Loyal Retainers: "Activate only during your turn, before attackers are declared."', () => {
  const retainers = real('Loyal Retainers');
  const NAME = retainers.name;

  const start = (
    step: 'upkeep' | 'precombatMain' | 'beginningOfCombat' | 'declareAttackers' | 'postcombatMain',
    active: 0 | 1 = 0,
  ) =>
    define(2, retainers, LEGEND, PLAIN)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME)
      .graveyard(LEGEND.name, PLAIN.name)
      .seat(1)
      .library(...LIBRARY)
      .graveyard(SPIDER)
      .at(step, { active, turn: 3, priority: 0 })
      .build();

  test('its AST: a sacrifice cost, a legendary creature card of your graveyard, your turn before attackers', () => {
    const ability = retainers.faces[0]?.abilities.find((a) => a.kind === 'activated');
    expect(ability).toMatchObject({
      kind: 'activated',
      activateOnlyIf: {
        kind: 'and',
        terms: [{ kind: 'yourTurn' }, { kind: 'beforeAttackers' }],
      },
    });
    expect(ability).toMatchObject({
      targets: [
        {
          what: {
            kind: 'object',
            filter: { zone: 'graveyard', controller: 'you', supertypes: ['legendary'] },
          },
        },
      ],
    });
  });

  test('in the precombat main phase it returns a legendary creature card to the battlefield under its controller', () => {
    const g = start('precombatMain');
    g.act(0).activate(NAME, { targets: [yard(LEGEND.name, 0)] });
    g.passAll();
    g.expect.zone(LEGEND.name, 'battlefield', { seat: 0 });
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.expect.zone(PLAIN.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a creature card that is not legendary, and a card of another graveyard, are not legal targets', () => {
    const g = start('precombatMain');
    expect(() => g.act(0).activate(NAME, { targets: [yard(PLAIN.name, 0)] })).toThrow();
    const h = start('precombatMain');
    expect(() => h.act(0).activate(NAME, { targets: [yard(SPIDER, 1)] })).toThrow();
  });

  test('it is legal in every step before the declare attackers step and in none after (CR 508.1, 602.5b)', () => {
    for (const step of ['upkeep', 'precombatMain', 'beginningOfCombat'] as const) {
      start(step).expect.legal(0, { activate: NAME });
    }
    for (const step of ['declareAttackers', 'postcombatMain'] as const) {
      start(step).expect.illegal(0, { activate: NAME });
    }
  });

  test('it is never legal in an opponent’s turn, even before their attackers', () => {
    start('precombatMain', 1).expect.illegal(0, { activate: NAME });
  });
});

describe('Hammer of Nazahn: "attach that Equipment to target creature you control"', () => {
  const hammer = real('Hammer of Nazahn');
  const NAME = hammer.name;
  const BLADE = parsed(
    'SYNTHETIC Blade',
    'Artifact — Equipment',
    'Equipped creature gets +1/+1.\nEquip {1}',
    { manaCost: '{1}' },
  );

  const start = () =>
    define(2, hammer, BLADE)
      .seat(0)
      .library(...LIBRARY)
      .hand(NAME, BLADE.name)
      .battlefield(BEARS, SPIDER)
      .battlefield(SWAMP, { count: 8 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the first sentence is two triggers, ~ entering and another Equipment of yours entering, each attaching the subject', () => {
    const triggers = hammer.faces[0]?.abilities.filter((a) => a.kind === 'triggered') ?? [];
    expect(triggers).toHaveLength(2);
    for (const t of triggers) {
      expect(t).toMatchObject({
        optional: true,
        effect: { kind: 'attach', object: { kind: 'triggerSubject' } },
      });
    }
  });

  test('the Hammer entering attaches itself to the creature chosen as the trigger goes on the stack, when its controller says yes', () => {
    const g = start();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.act(0).accept();
    g.expect.attached(NAME, BEARS);
    g.expect.pt(BEARS, 4, 2);
    g.expect.invariants();
  });

  test('"you may": declining leaves the Hammer unattached', () => {
    const g = start();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.act(0).decline();
    g.expect.attached(NAME, null);
    g.expect.pt(BEARS, 2, 2);
  });

  test('another Equipment entering under the controller’s control is attached by the same ability, and not the Hammer', () => {
    const g = define(2, hammer, BLADE)
      .seat(0)
      .library(...LIBRARY)
      .hand(BLADE.name)
      .battlefield(BEARS, SPIDER)
      .battlefield(NAME)
      .battlefield(SWAMP, { count: 8 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BLADE.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(SPIDER);
    g.passAll();
    g.act(0).accept();
    g.expect.attached(BLADE.name, SPIDER);
    g.expect.attached(NAME, null);
    g.expect.pt(SPIDER, 3, 5);
  });

  test('an Equipment that enters under another player’s control does not trigger it, at a table of three', () => {
    const g = define(3, hammer, BLADE)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .battlefield(NAME)
      .seat(1)
      .library(...LIBRARY)
      .hand(BLADE.name)
      .battlefield(SWAMP, { count: 2 })
      .battlefield(SPIDER)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(BLADE.name, { pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.attached(BLADE.name, null);
    g.expect.pending('priority', 1);
  });
});

describe('Ancestral Communion: "When you cast this spell while you control your commander, copy this spell."', () => {
  const communion = real('Ancestral Communion');
  const NAME = communion.name;
  const ELVES = 'Llanowar Elves';

  /** Seat 0 holds the sorcery with {1}{G} to pay; its commander (the Bears) is where `commanderAt` says; the Spider and the Elves lie in its graveyard. */
  const start = (commanderAt: 'battlefield' | 'command', seats: 2 | 3 = 2) => {
    const b = define(seats, communion)
      .seat(0)
      .library(...LIBRARY)
      .hand(NAME)
      .battlefield('Forest', { count: 2 })
      .graveyard(SPIDER, ELVES);
    const withCommander =
      commanderAt === 'battlefield'
        ? b.battlefield(BEARS, { commander: true })
        : b.command(BEARS, { commander: true });
    const rest = withCommander.seat(1).library(...LIBRARY);
    return (seats === 3 ? rest.seat(2).library(...LIBRARY) : rest)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('its AST: a cast trigger of the spell itself, read once as it is cast, that copies the spell with new targets', () => {
    const trigger = communion.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'castSpell', self: true, by: 'you' },
      triggerCondition: { kind: 'controlCommander', yours: true },
      effect: { kind: 'copySpell', spell: { kind: 'triggerSubject' }, newTargets: 'may' },
    });
    expect(trigger).not.toHaveProperty('interveningIf');
  });

  test('with the commander on the battlefield the cast puts a trigger above the spell, and the copy returns a second card', () => {
    const g = start('battlefield');
    g.act(0).cast(NAME, { targets: [yard(SPIDER, 0)], pay: true });
    g.expect.stack([`${NAME} (ability)`, NAME]);
    g.passAll();
    // The copy is on the stack with the same target; its controller may choose a new one (CR 707.10c).
    g.act(0).chooseTargets(ELVES);
    g.passAll();
    g.expect.zone(ELVES, 'hand', { seat: 0 });
    g.expect.zone(SPIDER, 'hand', { seat: 0 });
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.expect.noObject(NAME, { zone: 'stack' });
    g.expect.invariants();
  });

  test('the copy may keep the target of the original, which is then gone for the original (it fizzles)', () => {
    const g = start('battlefield');
    g.act(0).cast(NAME, { targets: [yard(SPIDER, 0)], pay: true });
    g.passAll();
    g.act(0).chooseTargets(SPIDER);
    g.passAll();
    g.expect.zone(SPIDER, 'hand', { seat: 0 });
    g.expect.zone(ELVES, 'graveyard', { seat: 0 });
  });

  test('with the commander in the command zone nothing triggers: the spell is alone on the stack', () => {
    const g = start('command');
    g.act(0).cast(NAME, { targets: [yard(SPIDER, 0)], pay: true });
    g.expect.stack([NAME]);
    g.passAll();
    g.expect.zone(SPIDER, 'hand', { seat: 0 });
    g.expect.zone(ELVES, 'graveyard', { seat: 0 });
  });

  test('it is read as the spell is cast and not again as the trigger resolves (CR 603.2, not the intervening "if" of CR 603.4)', () => {
    const g = define(2, communion)
      .seat(0)
      .library(...LIBRARY)
      .hand(NAME)
      .battlefield('Forest', { count: 2 })
      .battlefield(BEARS, { commander: true })
      .graveyard(SPIDER, ELVES)
      .seat(1)
      .library(...LIBRARY)
      .hand('Murder')
      .battlefield(SWAMP, { count: 3 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { targets: [yard(SPIDER, 0)], pay: true });
    g.expect.stack([`${NAME} (ability)`, NAME]);
    // The opponent destroys the commander with the trigger on the stack: the trigger still copies the spell.
    g.pass(0);
    g.act(1).cast('Murder', { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.noObject(BEARS, { zone: 'battlefield' });
    // CR 903.9a: the commander went to the graveyard; its owner leaves it there.
    g.act(0).declineCommandZone();
    g.passAll();
    g.act(0).chooseTargets(ELVES);
    g.passAll();
    g.expect.zone(ELVES, 'hand', { seat: 0 });
    g.expect.zone(SPIDER, 'hand', { seat: 0 });
  });

  test('at a table of three the commander of another player does not count: only your own commander does', () => {
    const g = define(3, communion)
      .seat(0)
      .library(...LIBRARY)
      .hand(NAME)
      .battlefield('Forest', { count: 2 })
      .command(BEARS, { commander: true })
      .graveyard(SPIDER)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ELVES, { commander: true })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { targets: [yard(SPIDER, 0)], pay: true });
    g.expect.stack([NAME]);
  });
});

describe("N'Yami-Class Mother Ship: look at the top card; a permanent card may enter, otherwise it goes to your hand", () => {
  const ship = real("N'Yami-Class Mother Ship");
  const NAME = ship.name;
  const BOLT = 'Lightning Bolt';

  /** Seat 0 controls the crewed ship and a legendary 3/3 that crews it; its library has `top` on top. */
  const start = (top: string) =>
    define(2, ship, LEGEND)
      .seat(0)
      .library(top, ...LIBRARY)
      .battlefield(NAME, LEGEND.name)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const hitWithShip = (g: ReturnType<typeof start>) => {
    g.act(0).activate(NAME);
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(NAME);
    g.advanceTo('combatDamage');
    // The trigger is on the stack; resolving it asks the question, if there is one.
    g.passAll();
  };

  test('its AST: one card looked at, a permanent card taken onto the battlefield, otherwise into the hand, unrevealed', () => {
    const trigger = ship.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'dealsCombatDamage', to: 'player' },
      effect: {
        kind: 'lookAtTop',
        count: 1,
        take: { max: 1, to: 'battlefield', hidden: true, elseAnyToHand: true },
      },
    });
    expect(trigger?.kind === 'triggered' && trigger.effect).not.toHaveProperty('revealAll');
    expect(trigger?.kind === 'triggered' && trigger.effect).not.toMatchObject({
      take: { tapped: true },
    });
  });

  test('a permanent card on top may be put onto the battlefield, untapped', () => {
    const g = start(BEARS);
    hitWithShip(g);
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards(BEARS);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.tapped(BEARS, false);
    g.expect.handSize(0, 0);
    g.expect.librarySize(0, 10);
  });

  test('a permanent card the player declines to put onto the battlefield goes into the hand', () => {
    const g = start(BEARS);
    hitWithShip(g);
    g.act(0).chooseCards();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.librarySize(0, 10);
  });

  test('a card that is not a permanent card goes into the hand too, and the player is asked nothing', () => {
    const g = start(BOLT);
    hitWithShip(g);
    g.expect.zone(BOLT, 'hand', { seat: 0 });
    g.expect.librarySize(0, 10);
  });

  test('nothing is revealed: no cardsRevealed event, only the looking', () => {
    const g = start(BEARS);
    hitWithShip(g);
    g.act(0).chooseCards(BEARS);
    g.expect.noEvent({ kind: 'cardsRevealed' });
  });
});

describe('Wakanda Forever!: reveal the top six, a permanent card with an indestructible counter, a permanent card to hand, the rest to the graveyard', () => {
  const forever = real('Wakanda Forever!');
  const NAME = forever.name;
  const BOLT = 'Lightning Bolt';
  const ELVES = 'Llanowar Elves';
  const MURDER = 'Murder';
  const TOP_SIX = [BOLT, SPIDER, SOL_RING, BEARS, MURDER, ELVES] as const;

  const start = () =>
    define(2, forever)
      .seat(0)
      .library(...TOP_SIX, SWAMP, ...LIBRARY)
      .hand(NAME)
      .battlefield('Forest', { count: 6 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('its AST: a reveal of six, one card with a keyword counter, one more into the hand, the rest into the graveyard', () => {
    expect(forever.faces[0]?.spell?.effect).toMatchObject({
      kind: 'lookAtTop',
      count: 6,
      revealAll: true,
      take: {
        max: 1,
        to: 'battlefield',
        withCounters: { counter: 'indestructible', count: 1 },
        alsoHand: { anyOf: expect.any(Array) },
      },
      rest: 'graveyard',
    });
  });

  test('the six cards are revealed, one enters with an indestructible counter and has indestructible, one goes to the hand, four go to the graveyard', () => {
    const g = start();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.eventLog([{ kind: 'cardsRevealed', seat: 0 }]);
    g.act(0).chooseCards(BEARS);
    g.act(0).chooseCards(SPIDER);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.counters(BEARS, { indestructible: 1 });
    g.expect.derived(BEARS, { keywords: ['indestructible'] });
    g.expect.zone(SPIDER, 'hand', { seat: 0 });
    for (const card of [BOLT, SOL_RING, MURDER, ELVES])
      g.expect.zone(card, 'graveyard', { seat: 0 });
    g.expect.librarySize(0, 11);
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('lethal damage does not destroy the permanent with the counter (CR 702.12b, 122.1b)', () => {
    const g = define(2, forever)
      .seat(0)
      .library(...TOP_SIX, SWAMP, ...LIBRARY)
      .hand(NAME)
      .battlefield('Forest', { count: 6 })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 0, turn: 3, priority: 0 })
      .build();
    // The Bolt in the opponent's hand is another card than the one in the library of seat 0.
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).chooseCards(BEARS);
    g.act(0).chooseCards();
    g.pass(0);
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.damage(BEARS, 3);
    g.expect.invariants();
  });

  test('an instant or a sorcery card is not a permanent card: it cannot be chosen for either place', () => {
    const g = start();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseCards(BOLT)).toThrow();
    g.act(0).chooseCards();
    expect(() => g.act(0).chooseCards(MURDER)).toThrow();
  });

  test('both takes are optional: with none taken, all six cards go to the graveyard', () => {
    const g = start();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.act(0).chooseCards();
    for (const card of TOP_SIX) g.expect.zone(card, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 0);
    g.expect.librarySize(0, 11);
  });

  test('the card put into the hand is another card than the one put onto the battlefield', () => {
    const g = start();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).chooseCards(BEARS);
    expect(() => g.act(0).chooseCards(BEARS)).toThrow();
    g.act(0).chooseCards();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });
});
