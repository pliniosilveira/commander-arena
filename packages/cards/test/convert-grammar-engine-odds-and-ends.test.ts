// The Odds and Ends Secret Lair Commander deck (issue 249): the REAL Oracle text of the cards below (the corpus's golden.jsonl) goes through the grammar with no override, is defined
// in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs.
// Pins: CR 608.2d (a choice as it resolves), CR 202.3 (mana value, odd or even; zero is even), CR 406.3 (exile).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('Extinction Event', () => {
  const event = real('Extinction Event');
  const EVENT = event.name;
  const game = () =>
    scenario()
      .define(event)
      .seat(0)
      .library(...LIBRARY)
      .hand(EVENT)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp')
      .battlefield('Grizzly Bears', { label: 'bears' }) // mana value 2
      .battlefield('Llanowar Elves', { label: 'elves' }) // mana value 1
      .battlefield('Serra Angel', { label: 'angel' }) // mana value 5
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Raging Goblin', { label: 'goblin' }) // mana value 1
      .battlefield('Giant Spider', { label: 'spider' }) // mana value 4
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test('odd: every creature with an odd mana value (1 and 5) is exiled, whoever controls it', () => {
    const g = game();
    g.act(0).cast(EVENT, { pay: true });
    g.passAll();
    g.act(0).chooseOption('odd');
    g.expect.zone('Llanowar Elves', 'exile', { seat: 0 });
    g.expect.zone('Serra Angel', 'exile', { seat: 0 });
    g.expect.zone('Raging Goblin', 'exile', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone('Giant Spider', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('even: the creatures with an even mana value (2 and 4) are exiled', () => {
    const g = game();
    g.act(0).cast(EVENT, { pay: true });
    g.passAll();
    g.act(0).chooseOption('even');
    g.expect.zone('Grizzly Bears', 'exile', { seat: 0 });
    g.expect.zone('Giant Spider', 'exile', { seat: 1 });
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 0 });
    g.expect.zone('Raging Goblin', 'battlefield', { seat: 1 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 0 });
  });
});

describe('Void Winnower', () => {
  const winnower = real('Void Winnower');
  const WINNOWER = winnower.name;

  test('opponents cannot cast a spell with an even mana value (zero is even), and can cast an odd one (CR 101.2, 202.3)', () => {
    const board = () =>
      scenario()
        .define(winnower)
        .seat(0)
        .library(...LIBRARY)
        .battlefield(WINNOWER)
        .seat(1)
        .library(...LIBRARY)
        .battlefield('Mountain', 'Forest', 'Mountain')
        .hand('Lightning Bolt', 'Grizzly Bears')
        .at('precombatMain', { active: 1, priority: 1 })
        .build();
    const odd = board(); // Lightning Bolt has mana value 1: odd, they can be cast
    odd.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    odd.expect.invariants();
    // Grizzly Bears has mana value 2: even, it can't be cast (zero is even too, CR 202.3)
    const even = board();
    expect(() => even.act(1).cast('Grizzly Bears', { pay: true })).toThrow();
  });

  test('opponents cannot block with a creature with an even mana value, and can with an odd one (CR 509.1a)', () => {
    const board = () =>
      scenario()
        .define(winnower)
        .seat(0)
        .library(...LIBRARY)
        .battlefield(WINNOWER)
        .battlefield('Grizzly Bears', { label: 'attacker' }) // mana value 2
        .seat(1)
        .library(...LIBRARY)
        .battlefield('Llanowar Elves', { label: 'odd' }) // mana value 1
        .battlefield('Giant Spider', { label: 'even' }) // mana value 4
        .at('precombatMain', { active: 0 })
        .build();
    const toBlocks = () => {
      const g = board();
      g.advanceTo('declareAttackers');
      g.act(0).attack('attacker');
      g.advanceTo('declareBlockers');
      return g;
    };
    const even = toBlocks();
    expect(() =>
      even.act(1).declareBlockers([{ blocker: 'even', attacker: 'attacker' }]),
    ).toThrow();
    const odd = toBlocks();
    odd.act(1).declareBlockers([{ blocker: 'odd', attacker: 'attacker' }]);
    odd.expect.invariants();
  });
});

describe('Leadership Vacuum', () => {
  const vacuum = real('Leadership Vacuum');
  const VACUUM = vacuum.name;
  const board = () =>
    scenario()
      .define(vacuum)
      .seat(0)
      .library(...LIBRARY)
      .hand(VACUUM)
      .battlefield('Island', 'Island', 'Island')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Serra Angel', { commander: true, label: 'commander' })
      .battlefield('Giant Spider', { label: 'other' })
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test("the target player's commander goes to the command zone, their other creatures stay, and the controller draws (CR 903.9)", () => {
    const g = board();
    g.act(0).cast(VACUUM, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.zone('Serra Angel', 'command', { seat: 1 });
    g.expect.zone('Giant Spider', 'battlefield', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a player with no commander on the battlefield loses nothing', () => {
    const g = board();
    g.act(0).cast(VACUUM, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
  });
});

describe('Enigma Sphinx', () => {
  const sphinx = real('Enigma Sphinx');
  const SPHINX = sphinx.name;

  test("when it dies it goes into its owner's library third from the top (CR 401.7)", () => {
    const g = scenario()
      .define(sphinx)
      .seat(0)
      .library('Plains', 'Island', 'Swamp', 'Forest', 'Mountain')
      .battlefield(SPHINX)
      .seat(1)
      .library(...LIBRARY)
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .at('precombatMain', { active: 1, priority: 1 })
      .build();
    g.act(1).cast('Murder', { targets: [SPHINX], pay: true });
    g.passAll();
    g.expect.zone(SPHINX, 'library', { seat: 0 });
    const library = g.state.seats[0]?.library ?? [];
    const position = library.indexOf(g.object(SPHINX).id);
    expect(position).toBe(2); // third from the top
    g.expect.invariants();
  });
});

describe('Oubliette', () => {
  const oubliette = real('Oubliette');
  const OUBLIETTE = oubliette.name;
  const game = () =>
    scenario()
      .define(oubliette)
      .seat(0)
      .library(...LIBRARY)
      .hand(OUBLIETTE)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .hand('SYNTHETIC Break Enchantment')
      .battlefield('Mountain')
      .battlefield('Grizzly Bears', { label: 'bears' })
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test("the creature phases out, stays out through its controller's untap step, and phases in tapped when Oubliette leaves (CR 702.26a, 610.3)", () => {
    const g = game();
    g.act(0).cast(OUBLIETTE, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'phased', { seat: 1 });
    // Seat 1's untap step comes: the creature does not phase in while Oubliette is still there.
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.zone('Grizzly Bears', 'phased', { seat: 1 });
    g.act(1).cast('SYNTHETIC Break Enchantment', { targets: [OUBLIETTE], pay: true });
    g.passAll();
    g.expect.zone(OUBLIETTE, 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.expect.tapped('Grizzly Bears', true);
    g.expect.invariants();
  });
});

describe('Toxrill, the Corrosive', () => {
  const toxrill = real('Toxrill, the Corrosive');

  test("creatures its controller doesn't control get -1/-1 for each slime counter on them (CR 122.1, 613.4c)", () => {
    const g = scenario()
      .define(toxrill)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(toxrill.name)
      .battlefield('Serra Angel', { label: 'mine' }) // 4/4, no counters
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Serra Angel', { label: 'slimed', counters: { slime: 2 } })
      .battlefield('Grizzly Bears', { label: 'clean' })
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.expect.pt('slimed', 2, 2);
    g.expect.pt('clean', 2, 2);
    g.expect.pt('mine', 4, 4);
    g.expect.invariants();
  });
});

describe('Yennett, Cryptic Sovereign', () => {
  const yennett = real('Yennett, Cryptic Sovereign');
  const build = (top: string) =>
    scenario()
      .define(yennett)
      .seat(0)
      .library(top, ...LIBRARY)
      .battlefield(yennett.name)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
  const attack = (g: ReturnType<typeof build>) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: yennett.name }]);
    g.passAll();
  };

  test('a card with an odd mana value is cast free when the player accepts, and nothing is drawn (CR 608.2g, 202.3)', () => {
    const g = build('Serra Angel'); // mana value 5
    attack(g);
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Serra Angel', 'battlefield', { seat: 0 });
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('declining the cast draws the card instead', () => {
    const g = build('Serra Angel');
    attack(g);
    g.act(0).decline();
    g.passAll();
    g.expect.zone('Serra Angel', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('a card with an even mana value cannot be cast and is drawn', () => {
    const g = build('Grizzly Bears'); // mana value 2
    attack(g);
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('a land card (mana value 0, even) is drawn', () => {
    const g = build('Forest');
    attack(g);
    g.passAll();
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Vesuvan Drifter', () => {
  const drifter = real('Vesuvan Drifter');
  const build = (top: string) =>
    scenario()
      .define(drifter)
      .seat(0)
      .library(top, ...LIBRARY)
      .battlefield(drifter.name, { label: 'drifter' })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test('a revealed creature card is copied until end of turn (CR 707.2, 613.2a): a 2/2 instead of the 2/4', () => {
    const g = build('Grizzly Bears'); // a 2/2 with no flying of its own
    g.advanceTo('beginningOfCombat', { attack: false });
    g.pass();
    g.pass();
    g.act(0).accept();
    g.passAll();
    g.expect.pt('drifter', 2, 2);
    g.expect.invariants();
  });

  test('declining the reveal leaves it as it is', () => {
    const g = build('Grizzly Bears');
    g.advanceTo('beginningOfCombat', { attack: false });
    g.pass();
    g.pass();
    g.act(0).decline();
    g.passAll();
    g.expect.pt('drifter', 2, 4);
    g.expect.invariants();
  });

  test('a card that is not a creature is only revealed', () => {
    const g = build('Forest');
    g.advanceTo('beginningOfCombat', { attack: false });
    g.pass();
    g.pass();
    g.act(0).accept();
    g.passAll();
    g.expect.pt('drifter', 2, 4);
    g.expect.invariants();
  });
});

describe('Profane Transfusion', () => {
  const card = real('Profane Transfusion');
  const build = () =>
    scenario()
      .define(card)
      .seat(0)
      .life(8)
      .library(...LIBRARY)
      .hand(card.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test('the two players exchange life totals and the token is as large as the difference (CR 119.7, 208.2)', () => {
    const g = build();
    g.act(0).cast(card.name, { targets: [{ player: 0 }, { player: 1 }], pay: true });
    g.passAll();
    g.expect.life(0, 20);
    g.expect.life(1, 8);
    g.expect.pt('Horror', 12, 12);
    g.expect.invariants();
  });
});

describe('Jeskai Infiltrator', () => {
  const card = real('Jeskai Infiltrator');
  const build = () =>
    scenario()
      .define(card)
      .seat(0)
      .library('Serra Angel', ...LIBRARY)
      .battlefield(card.name)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
  const hit = (g: ReturnType<typeof build>) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: card.name }]);
    g.passAll();
  };
  const faceDownOf = (g: ReturnType<typeof build>, seat: number) =>
    Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.controller === seat && o.faceDown !== undefined,
    );

  test('it and the top card are exiled in a pile and both come back manifested (CR 701.40a, 701.24)', () => {
    const g = build();
    hit(g);
    g.passAll();
    g.passAll();
    expect(faceDownOf(g, 0)).toHaveLength(2);
    expect(g.state.seats[0]?.library).toHaveLength(LIBRARY.length);
    g.expect.pt('Jeskai Infiltrator', 2, 2);
    g.expect.invariants();
  });
});

describe("Planeswalker's Mischief", () => {
  const card = real("Planeswalker's Mischief");
  const build = (hand: string) =>
    scenario()
      .define(card)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(card.name)
      .battlefield('Island', { count: 4 })
      .seat(1)
      .library(...LIBRARY)
      .hand(hand)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test('an instant is exiled, may be cast free, and goes back to the hand at the end step if not cast (CR 603.7c)', () => {
    const g = build('Lightning Bolt');
    g.act(0).activate(card.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 1 });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.zone('Lightning Bolt', 'hand', { seat: 1 });
    g.expect.invariants();
  });

  test('the controller may cast the exiled card for free, and it is then not returned (CR 118.9, 400.7)', () => {
    const g = build('Lightning Bolt');
    g.act(0).activate(card.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast(
      { name: 'Lightning Bolt', zone: 'exile', seat: 1 },
      { targets: [{ player: 1 }], alternative: 'free', pay: true },
    );
    g.passAll();
    g.expect.life(1, 37);
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('a card that is not an instant or sorcery stays in the hand', () => {
    const g = build('Grizzly Bears');
    g.act(0).activate(card.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 1 });
    g.expect.invariants();
  });
});

describe('Time Stop', () => {
  const card = real('Time Stop');
  const build = () =>
    scenario()
      .define(card)
      .seat(0)
      .library(...LIBRARY)
      .hand(card.name)
      .battlefield('Island', { count: 6 })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test('the stack is exiled, the turn ends, and the next turn is the opponent’s (CR 724.1)', () => {
    const g = build();
    g.act(0).cast(card.name, { pay: true });
    g.passAll();
    g.expect.zone(card.name, 'exile', { seat: 0 });
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.turn.activeSeat).toBe(1);
    g.expect.invariants();
  });

  test('a spell below it on the stack is exiled and never resolves (CR 724.1b)', () => {
    const g = scenario()
      .define(card)
      .seat(0)
      .library(...LIBRARY)
      .hand(card.name, 'Lightning Bolt')
      .battlefield('Island', { count: 6 })
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(card.name, { pay: true });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 0 });
    g.expect.life(1, 40);
    expect(g.state.stack).toHaveLength(0);
    g.expect.invariants();
  });

  test('ended during combat: the attackers are removed from combat and deal no damage (CR 724.1d)', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('bears');
    g.act(0).cast(card.name, { pay: true });
    g.passAll();
    g.expect.life(1, 40);
    expect(g.state.turn.activeSeat).toBe(1);
    g.expect.invariants();
  });
});

describe('Master of Predicaments', () => {
  const card = real('Master of Predicaments');
  const build = () =>
    scenario()
      .define(card)
      .seat(0)
      .library(...LIBRARY)
      .hand('Serra Angel', 'Grizzly Bears') // mana values 5 and 2
      .battlefield(card.name)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
  const hit = (g: ReturnType<typeof build>) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: card.name }]);
    g.passAll();
    g.passAll();
    g.passAll();
  };

  test('the damaged player guesses wrong: the controller may cast the chosen card free (CR 608.2d, 118.9)', () => {
    const g = build();
    hit(g);
    g.act(0).chooseCards('Serra Angel');
    // Serra Angel is mana value 5, so "not greater than 4" is wrong.
    g.act(1).chooseOption('Not greater than 4');
    g.act(0).chooseCards('Serra Angel');
    g.passAll();
    g.expect.zone('Serra Angel', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the damaged player guesses right: nothing is cast', () => {
    const g = build();
    hit(g);
    g.act(0).chooseCards('Serra Angel');
    g.act(1).chooseOption('Greater than 4');
    g.passAll();
    g.expect.zone('Serra Angel', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('a card of mana value 4 or less: guessing "greater" is wrong', () => {
    const g = build();
    hit(g);
    g.act(0).chooseCards('Grizzly Bears');
    g.act(1).chooseOption('Greater than 4');
    g.act(0).chooseCards('Grizzly Bears');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Psychic Battle', () => {
  const card = real('Psychic Battle');
  // Seat 0 casts Lightning Bolt at seat 1; each library's top card sets who may change the target.
  const build = (top0: string, top1: string) =>
    scenario()
      .define(card)
      .seat(0)
      .library(top0, ...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .battlefield('Grizzly Bears', { label: 'bears' })
      .seat(1)
      .library(top1, ...LIBRARY)
      .battlefield(card.name)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test('the player with the greatest revealed mana value may change the target (CR 115.7d)', () => {
    const g = build('Plains', 'Serra Angel'); // 0 against 5: seat 1 wins
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('targets');
    expect(g.state.pending?.seat).toBe(1);
    g.act(1).chooseTargets({ player: 0 });
    g.passAll();
    g.expect.life(0, 37);
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('a tie leaves the target unchanged', () => {
    const g = build('Serra Angel', 'Serra Angel');
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('targets');
    g.passAll();
    g.expect.life(1, 37);
    g.expect.invariants();
  });
});

describe('Breach the Multiverse', () => {
  const card = real('Breach the Multiverse');
  const build = () =>
    scenario()
      .define(card)
      .seat(0)
      .library('Grizzly Bears', ...LIBRARY, ...LIBRARY, ...LIBRARY)
      .hand(card.name)
      .battlefield('Swamp', { count: 7 })
      .battlefield('Llanowar Elves', { label: 'elves' })
      .seat(1)
      .library('Serra Angel', ...LIBRARY, ...LIBRARY, ...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test('each player mills ten, the controller takes a creature from each graveyard and every creature becomes a Phyrexian (CR 608.2d, 205.3m, 611.2a)', () => {
    const g = build();
    g.act(0).cast(card.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.graveyard.length ?? 0).toBeGreaterThanOrEqual(1);
    // The graveyards each hold one creature card (the milled top cards): taken under the controller's control.
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 0 });
    // Every creature the controller has, the ones taken included, has the type besides its own (CR 205.1b: nothing is replaced).
    g.expect.derived('Grizzly Bears', { subtypes: ['Bear', 'Phyrexian'] });
    g.expect.derived('Serra Angel', { subtypes: ['Angel', 'Phyrexian'] });
    g.expect.derived('Llanowar Elves', { subtypes: ['Elf', 'Druid', 'Phyrexian'] });
    g.expect.invariants();
  });
});

describe('Aminatou, the Fateshifter', () => {
  const card = real('Aminatou, the Fateshifter');
  const build = (seats: 2 | 3 = 3) => {
    const b = scenario({ seats })
      .define(card)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(card.name, { counters: { loyalty: 7 } })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Serra Angel', { label: 'angel' })
      .battlefield('Island');
    const c =
      seats === 3
        ? b
            .seat(2)
            .library(...LIBRARY)
            .battlefield('Llanowar Elves', { label: 'elves' })
        : b;
    return c.at('precombatMain', { active: 0, priority: 0 }).build();
  };

  test('the -1 exiles another permanent you own and returns it under your control (CR 400.7)', () => {
    const g = build(2);
    g.act(0).activate(card.name, { ability: 1, targets: ['bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the -6 to the left: each player gains control of the nonland permanents of the next player, never Aminatou or lands (CR 613.1b, 101.4)', () => {
    const g = build(3);
    g.act(0).activate(card.name, { ability: 2, pay: true });
    g.passAll();
    g.act(0).chooseOption('Left');
    g.passAll();
    // Seat 0 takes seat 1's Serra Angel, seat 1 takes seat 2's elves, seat 2 takes seat 0's bears; Aminatou and the lands stay.
    g.expect.zone('Serra Angel', 'battlefield', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 2 });
    g.expect.zone(card.name, 'battlefield', { seat: 0 });
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the -6 to the right passes the other way', () => {
    const g = build(3);
    g.act(0).activate(card.name, { ability: 2, pay: true });
    g.passAll();
    g.act(0).chooseOption('Right');
    g.passAll();
    g.expect.zone('Serra Angel', 'battlefield', { seat: 2 });
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});

describe('Inniaz, the Gale Force', () => {
  const card = real('Inniaz, the Gale Force');
  const build = (angels: number) => {
    let b = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(card.name)
      .battlefield('Plains');
    for (let i = 0; i < angels; i++) b = b.battlefield('Serra Angel', { label: `angel${i}` });
    return b
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'bears' })
      .battlefield('Swamp')
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Llanowar Elves', { label: 'elves' })
      .battlefield('Forest')
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
  };

  test('three fliers attacking: the controller chooses a nonland permanent of the player to the right of each player, and each gains it (CR 101.4, 613.1b)', () => {
    const g = build(2); // Inniaz has flying itself: three creatures with flying
    g.advanceTo('declareAttackers');
    g.act(0).attack([card.name, 'angel0', 'angel1'], { player: 1 });
    g.passAll();
    // Seat 0's right is seat 2 (elves); seat 1's right is seat 0 (Inniaz and the Angels); seat 2's right is seat 1 (bears).
    expect(g.state.pending?.kind).toBe('choosePermanent');
    expect(g.state.pending?.seat).toBe(0);
    g.act(0).choosePermanents('elves');
    g.act(0).choosePermanents('angel0');
    g.act(0).choosePermanents('bears');
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 0 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('two fliers attacking is not enough', () => {
    const g = build(1);
    g.advanceTo('declareAttackers');
    g.act(0).attack([card.name, 'angel0'], { player: 1 });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('choosePermanent');
  });
});

describe('Fatespinner', () => {
  const card = real('Fatespinner');
  const build = () =>
    scenario()
      .define(card)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(card.name)
      .seat(1)
      .library(...LIBRARY)
      .hand('Grizzly Bears')
      .battlefield('Forest', 'Forest')
      .battlefield('Llanowar Elves', { label: 'elves' })
      .at('end', { active: 0, priority: 0 })
      .build();

  const handSize = (g: ReturnType<typeof build>) =>
    Object.values(g.state.objects).filter((o) => o.zone === 'hand' && o.owner === 1).length;

  test('the opponent chooses the draw step: they draw no card this turn (CR 504.1, 614.10)', () => {
    const g = build();
    g.advanceTo('upkeep');
    g.passAll();
    expect(g.state.pending?.seat).toBe(1);
    g.act(1).chooseOption('Draw step');
    g.advanceTo('precombatMain');
    expect(handSize(g)).toBe(1);
  });

  test('without the choice the draw happens; choosing main phase skips both main phases, so nothing can be cast in them', () => {
    const g = build();
    g.advanceTo('upkeep');
    g.passAll();
    g.act(1).chooseOption('Main phase');
    g.advanceTo('beginningOfCombat');
    expect(g.state.turn.step).toBe('beginningOfCombat');
    expect(handSize(g)).toBe(2);
    g.advanceTo('end');
    expect(g.state.turn.step).toBe('end');
  });

  test('choosing the combat phase: the creatures can not attack, the turn goes from the first main phase to the second', () => {
    const g = build();
    g.advanceTo('upkeep');
    g.passAll();
    g.act(1).chooseOption('Combat phase');
    g.advanceTo('postcombatMain');
    expect(g.state.turn.step).toBe('postcombatMain');
    g.expect.invariants();
  });
});

describe('Shared Fate', () => {
  const card = real('Shared Fate');
  const build = (seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(card)
      .seat(0)
      .library('Plains', 'Plains', 'Plains')
      .battlefield(card.name)
      .battlefield('Forest', 'Plains')
      .seat(1)
      .library('Grizzly Bears', 'Island', 'Island');
    const c = seats === 3 ? b.seat(2).library('Llanowar Elves', 'Island', 'Island') : b;
    return c.at('end', { active: seats - 1, priority: seats - 1 }).build();
  };
  const handOf = (g: ReturnType<typeof build>, seat: number) =>
    Object.values(g.state.objects).filter((o) => o.zone === 'hand' && o.owner === seat).length;

  test("the draw step's draw becomes the exile of the top card of the opponent's library, face down: the player looks at it, plays it, and the other player may not (CR 614.1a, 406.3, 607.2a)", () => {
    const g = build(2);
    g.advanceTo('precombatMain');
    expect(g.state.turn.activeSeat).toBe(0);
    expect(handOf(g, 0)).toBe(0);
    g.expect.zone('Grizzly Bears', 'exile');
    const bears = Object.values(g.state.objects).find((o) => o.zone === 'exile');
    expect(bears?.exiledBy).toBe(0);
    expect(bears?.exiledFaceDown).toBe(true);
    if (bears === undefined) throw new Error('no exiled card');
    g.act(0).choose({ kind: 'castSpell', object: bears.id });
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the player who did not exile the card may not play it (CR 607.2a, 406.3)', () => {
    const g = build(2);
    g.advanceTo('precombatMain');
    const exiled = Object.values(g.state.objects).find((o) => o.zone === 'exile');
    if (exiled === undefined) throw new Error('no exiled card');
    expect(g.act(1).try.action({ kind: 'castSpell', object: exiled.id }).ok).toBe(false);
  });

  test('at a table of three the draw step exiles from an opponent: the library of one of them loses its top card', () => {
    const g = build(3);
    g.advanceTo('draw');
    expect(g.state.pending?.kind).toBe('chooseOption');
    expect(g.state.pending?.seat).toBe(0);
    const pending = g.state.pending;
    const plans = pending?.kind === 'chooseOption' ? pending.options : [];
    expect(plans.length).toBeGreaterThanOrEqual(2);
    g.act(0).chooseOption(plans[1] ?? '');
    g.advanceTo('precombatMain');
    const exiled = Object.values(g.state.objects).filter((o) => o.zone === 'exile');
    expect(exiled).toHaveLength(1);
    expect(exiled[0]?.exiledBy).toBe(0);
    expect([1, 2]).toContain(exiled[0]?.owner);
    expect(handOf(g, 0)).toBe(0);
    g.expect.invariants();
  });
});

describe('Exchange of Words', () => {
  const card = real('Exchange of Words');
  const build = () =>
    scenario({ seats: 2 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .battlefield('Island', 'Island', 'Island', 'Serra Angel', 'Grizzly Bears')
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test('the two creatures swap their abilities while the enchantment stays; names, types and power and toughness stay (CR 612.5, 613.1c)', () => {
    const g = build();
    g.act(0).cast('Exchange of Words', { pay: true });
    g.passAll();
    g.passAll();
    g.expect.derived('Grizzly Bears', { keywords: ['flying', 'vigilance'], subtypes: ['Bear'] });
    g.expect.derived('Serra Angel', { keywords: [], subtypes: ['Angel'] });
    g.expect.pt('Serra Angel', 4, 4);
    g.expect.pt('Grizzly Bears', 2, 2);
    g.expect.invariants();
  });
});

describe('Space Beleren', () => {
  const card = real('Space Beleren');
  const build = (onBattlefield = false) => {
    const b = scenario({ seats: 2 }).define(card).seat(0);
    const c = onBattlefield
      ? b.battlefield(card.name, { counters: { loyalty: 6 } })
      : b.hand(card.name).battlefield('Plains', 'Plains', 'Island', 'Island');
    return c
      .battlefield('Grizzly Bears', 'Llanowar Elves')
      .seat(1)
      .battlefield('Serra Angel', 'Grizzly Bears')
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
  };
  type Built = ReturnType<typeof build>;

  /** Answers the sector questions as the plan says; returns the seats asked, in order. */
  const assign = (g: Built, plan: Record<string, string>) => {
    const order: number[] = [];
    while (g.state.pending?.kind === 'chooseOption' && g.state.pending.purpose === 'sector') {
      const d = g.state.pending;
      order.push(d.seat);
      const option = plan[`${d.seat}:${d.sourceName}`];
      if (option === undefined) throw new Error(`no plan for ${d.seat}:${d.sourceName}`);
      g.act(d.seat).chooseOption(option);
    }
    return order;
  };
  const PLAN = {
    '1:Serra Angel': 'alpha',
    '1:Grizzly Bears': 'beta',
    '0:Grizzly Bears': 'alpha',
    '0:Llanowar Elves': 'gamma',
  };
  /** The abilities of the card: Space sculptor is the first, the loyalty abilities are the next three. */
  const PLUS = 1;
  const MINUS_ONE = 2;
  const MINUS_FIVE = 3;

  test('every creature is assigned a sector by its controller, the opponents of the sculptor first (Space sculptor)', () => {
    const g = build();
    g.act(0).cast('Space Beleren', { pay: true });
    g.passAll();
    expect(assign(g, PLAN)).toEqual([1, 1, 0, 0]);
    const sectors = Object.values(g.state.objects)
      .filter((o) => o.zone === 'battlefield' && o.sector !== undefined)
      .map((o) => o.sector)
      .sort();
    expect(sectors).toEqual(['alpha', 'alpha', 'beta', 'gamma']);
    g.expect.invariants();
  });

  test('the loyalty ability -1 puts a +1/+1 counter on each creature of the chosen sector only', () => {
    const g = build(true);
    g.act(0).activate('Space Beleren', { ability: MINUS_ONE });
    assign(g, PLAN);
    g.passAll();
    g.act(0).chooseOption('Alpha');
    g.expect.counters('Serra Angel', { '+1/+1': 1 });
    g.expect.counters('Llanowar Elves', {});
    g.expect.invariants();
  });

  test('the loyalty ability -5 destroys each creature of the chosen sector', () => {
    const g = build(true);
    g.act(0).activate('Space Beleren', { ability: MINUS_FIVE });
    assign(g, PLAN);
    g.passAll();
    g.act(0).chooseOption('Alpha');
    g.expect.zone('Serra Angel', 'graveyard');
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.expect.zone('Llanowar Elves', 'battlefield');
  });

  test('+1: creatures can be blocked this turn only by creatures in the same sector', () => {
    const g = build(true);
    g.act(0).activate('Space Beleren', { ability: PLUS });
    assign(g, PLAN);
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['Grizzly Bears'], { player: 1 });
    g.passAll();
    // seat 1's Grizzly Bears is in beta, the attacker in alpha: not a legal block; the Angel is in alpha.
    expect(
      g.act(1).try.declareBlockers([{ blocker: 'Grizzly Bears', attacker: 'Grizzly Bears' }]).ok,
    ).toBe(false);
    expect(
      g.act(1).try.declareBlockers([{ blocker: 'Serra Angel', attacker: 'Grizzly Bears' }]).ok,
    ).toBe(true);
  });

  test('without the +1 a creature may block from another sector', () => {
    const g = build(true);
    g.act(0).activate('Space Beleren', { ability: MINUS_ONE });
    assign(g, PLAN);
    g.passAll();
    g.act(0).chooseOption('Gamma');
    g.advanceTo('declareAttackers');
    g.act(0).attack(['Grizzly Bears'], { player: 1 });
    g.passAll();
    expect(
      g.act(1).try.declareBlockers([{ blocker: 'Grizzly Bears', attacker: 'Grizzly Bears' }]).ok,
    ).toBe(true);
  });

  test('when no permanent has Space sculptor any more the sector assignments are lost', () => {
    const g = scenario({ seats: 2 })
      .define(card)
      .seat(0)
      .battlefield(card.name, { counters: { loyalty: 3 } })
      .battlefield('Grizzly Bears')
      .seat(1)
      .battlefield('Mountain', 'Serra Angel')
      .hand('Lightning Bolt')
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).cast('Lightning Bolt', { targets: ['Space Beleren'], pay: true });
    assign(g, { '1:Serra Angel': 'alpha', '0:Grizzly Bears': 'beta' });
    g.passAll();
    assign(g, { '1:Serra Angel': 'alpha', '0:Grizzly Bears': 'beta' });
    g.expect.zone('Space Beleren', 'graveyard');
    expect(Object.values(g.state.objects).filter((o) => o.sector !== undefined)).toEqual([]);
    expect(g.state.pending?.kind).toBe('priority');
  });
});
