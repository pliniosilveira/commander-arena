// Aether Syphon, Vnwxt, Verbose Host and The Queen of Dale: the Oracle text of each, read through the grammar only and played through applyAction. The text is the real one (the golden corpus
// has the cards); the stored card around it is SYNTHETIC (name, mana cost, type line, power and toughness are stand-ins).
// Pins: CR 702.178a, 702.179e (Max speed: the ability works only while the speed is 4), CR 614.1a, 614.11a (the replaced draw), CR 504.1 (the draw step), CR 121.1 (a draw is a card drawn),
// CR 701.17a (mill), CR 608.2c and 701.9 (the instructions of "recruit", as its reminder text says them), CR 601.2i (the first noncreature spell an opponent casts each turn).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { SYNTHETIC_VANILLA, syntheticCard } from './convert-helpers';

const FILLER = Array.from({ length: 30 }, () => 'Plains');
const STUDY = 'SYNTHETIC Quick Study'; // an instant that draws a card (the engine's synthetic fixtures)

const SYPHON = importCard(
  syntheticCard({
    name: 'SYNTHETIC Aether Syphon',
    manaCost: '{3}{U}',
    typeLine: 'Artifact',
    oracleText:
      'Start your engines!\n{2}, {T}: Draw a card.\nMax speed — Whenever you draw a card, each opponent mills two cards.',
    colors: ['U'],
  }),
  undefined,
  NO_OVERRIDES,
);
const VNWXT = importCard(
  syntheticCard({
    name: 'SYNTHETIC Verbose Host',
    manaCost: '{1}{U}',
    typeLine: 'Legendary Creature — Homunculus',
    oracleText:
      'Start your engines!\nYou have no maximum hand size.\nMax speed — If you would draw a card, draw two cards instead.',
    power: '1',
    toughness: '3',
    colors: ['U'],
  }),
  undefined,
  NO_OVERRIDES,
);
const QUEEN = importCard(
  syntheticCard({
    name: 'SYNTHETIC Queen of the Dale',
    manaCost: '{2}{W}',
    typeLine: 'Legendary Creature — Human Noble',
    oracleText: 'Whenever an opponent casts their first noncreature spell each turn, you recruit.',
    power: '2',
    toughness: '3',
    colors: ['W'],
  }),
  undefined,
  NO_OVERRIDES,
);

describe('the cards read whole', () => {
  test.each([
    ['Aether Syphon', SYPHON],
    ['Vnwxt, Verbose Host', VNWXT],
    ['The Queen of Dale', QUEEN],
  ] as const)('%s is supported with nothing dropped', (_name, imported) => {
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
  });

  test('the Max speed label gates each kind of ability with the condition of the engine', () => {
    const syphon = SYPHON.definition.faces[0]?.abilities ?? [];
    const trigger = syphon.find((a) => a.kind === 'triggered');
    expect(trigger?.kind === 'triggered' && trigger.triggerCondition).toEqual({
      kind: 'maxSpeed',
      player: { kind: 'you' },
    });
    const vnwxt = VNWXT.definition.faces[0]?.abilities ?? [];
    const replacement = vnwxt.find((a) => a.kind === 'replacement');
    expect(replacement).toEqual({
      kind: 'replacement',
      replacement: {
        kind: 'drawInstead',
        count: 2,
        while: { kind: 'maxSpeed', player: { kind: 'you' } },
      },
    });
  });
});

describe('Aether Syphon', () => {
  const game = (speed: number) =>
    scenario({ seats: 3 })
      .define(SYPHON.definition)
      .seat(0)
      .hand(STUDY)
      .battlefield('Island', 'Island', 'Island')
      .battlefield(SYPHON.definition.name)
      .library(...FILLER)
      .speed(speed)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('at max speed each opponent mills two cards whenever its controller draws', () => {
    const g = game(4);
    g.act(0).cast(STUDY, { pay: true });
    g.passAll();
    g.expect.librarySize(1, 28);
    g.expect.librarySize(2, 28);
    // The controller does not mill their own library: the card they drew came from it.
    g.expect.librarySize(0, 29);
  });

  test('below max speed nothing is milled', () => {
    const g = game(3);
    g.act(0).cast(STUDY, { pay: true });
    g.passAll();
    g.expect.librarySize(1, 30);
    g.expect.librarySize(2, 30);
  });

  test("an opponent's draw does not trigger it", () => {
    const g = game(4);
    g.act(0).pass();
    g.advanceTo('draw', { turn: 'next' });
    g.expect.librarySize(0, 30);
  });
});

describe('Vnwxt, Verbose Host', () => {
  const game = (speed: number) =>
    scenario()
      .define(VNWXT.definition)
      .seat(0)
      .hand(STUDY)
      .battlefield('Island')
      .battlefield(VNWXT.definition.name)
      .library(...FILLER)
      .speed(speed)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('at max speed a draw is two draws', () => {
    const g = game(4);
    g.act(0).cast(STUDY, { pay: true });
    g.passAll();
    g.expect.handSize(0, 2);
  });

  test('below max speed a draw is one draw', () => {
    const g = game(3);
    g.act(0).cast(STUDY, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('at max speed the draw step draws two cards too', () => {
    const g = scenario()
      .define(VNWXT.definition)
      .seat(0)
      .battlefield(VNWXT.definition.name)
      .library(...FILLER)
      .speed(4)
      .seat(1)
      .library(...FILLER)
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.passAll();
    g.expect.step('draw', { active: 0 });
    g.expect.handSize(0, 2);
  });
});

describe('The Queen of Dale', () => {
  const game = (hand1: readonly string[], library0: readonly string[] = FILLER) => {
    const b = scenario({ seats: 3 })
      .define(QUEEN.definition)
      .seat(0)
      .battlefield(QUEEN.definition.name)
      .library(...library0)
      .seat(1)
      .hand(...hand1)
      .battlefield('Island', 'Island')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 2 });
    return b.build();
  };

  test('an opponent casting a noncreature spell makes its controller recruit: draw, discard, and no token for a land', () => {
    const g = game([STUDY]);
    g.act(1).cast(STUDY, { pay: true });
    g.passAll();
    // A land was drawn; the one card in hand is discarded (the choice is made when there is one to make).
    if (g.state.pending?.kind === 'discard' || g.state.pending?.kind === 'chooseCards') {
      g.act(0).chooseCards('Plains');
    }
    g.expect.handSize(0, 0);
    g.expect.zone('Plains', 'graveyard', { seat: 0 });
    // Only the Queen: no token for a land card.
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.owner === 0),
    ).toHaveLength(1);
  });

  test('discarding a nonland card makes a 1/1 white Human Soldier creature token', () => {
    const g = game([STUDY], [STUDY, ...FILLER]);
    g.act(1).cast(STUDY, { pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'discard' || g.state.pending?.kind === 'chooseCards') {
      g.act(0).chooseCards(STUDY);
    }
    g.expect.handSize(0, 0);
    g.expect.derived('Human Soldier', {
      types: ['creature'],
      subtypes: ['Human', 'Soldier'],
      colors: ['W'],
    });
    g.expect.pt('Human Soldier', 1, 1);
  });

  test('only the first noncreature spell of the turn of each opponent triggers it', () => {
    const g = game([STUDY, STUDY], [...FILLER]);
    g.act(1).cast(`${STUDY}[1]`, { pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'discard' || g.state.pending?.kind === 'chooseCards') {
      g.act(0).chooseCards('Plains');
    }
    const afterFirst = g.state.seats[0]?.library.length;
    g.act(1).cast(STUDY, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.library.length).toBe(afterFirst);
  });

  test('a creature spell is not a noncreature spell and does not trigger it', () => {
    const bear = importCard(SYNTHETIC_VANILLA, undefined, NO_OVERRIDES).definition;
    const g = scenario({ seats: 3 })
      .define(QUEEN.definition)
      .define(bear)
      .seat(0)
      .battlefield(QUEEN.definition.name)
      .library(...FILLER)
      .seat(1)
      .hand(bear.name)
      .battlefield('Forest', 'Forest')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast(bear.name, { pay: true });
    g.passAll();
    g.expect.librarySize(0, 30);
    g.expect.handSize(0, 0);
  });

  test("each opponent's first noncreature spell of the turn counts on its own (three seats)", () => {
    const g = scenario({ seats: 3 })
      .define(QUEEN.definition)
      .seat(0)
      .battlefield(QUEEN.definition.name)
      .library(...FILLER)
      .seat(1)
      .hand(STUDY)
      .battlefield('Island', 'Island')
      .library(...FILLER)
      .seat(2)
      .hand(STUDY)
      .battlefield('Island', 'Island')
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast(STUDY, { pay: true });
    g.act(1).pass();
    g.act(2).cast(STUDY, { pay: true });
    // Both spells triggered it: its controller recruits twice (two cards drawn, two discarded).
    for (let i = 0; i < 12 && g.state.stack.length > 0; i += 1) {
      const kind = g.state.pending?.kind;
      if (kind === 'discard' || kind === 'chooseCards') g.act(0).chooseCards('Plains');
      else g.passAll();
    }
    expect(g.state.seats[0]?.library.length).toBe(28);
    g.expect.handSize(0, 0);
  });
});
