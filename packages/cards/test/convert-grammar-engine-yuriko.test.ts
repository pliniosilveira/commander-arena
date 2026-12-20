// The Yuriko deck (issue 1120), the ninjutsu group: the REAL Oracle text of Yuriko, the Tiger's Shadow (the corpus's golden.jsonl, taken from the issue) goes through the grammar and
// is played through applyAction with three seats, so the nodes the parser writes are what the engine runs.
// Pins: CR 702.49a and 702.49d (Ninjutsu, Commander ninjutsu), CR 903.8 (commander tax counts casts only), CR 202.3 (mana value), CR 510.2 (combat damage).
import { readFileSync } from 'node:fs';
import { getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function golden(name: string) {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
}

describe("Yuriko, the Tiger's Shadow (CR 702.49d)", () => {
  const imported = golden("Yuriko, the Tiger's Shadow");
  const YURIKO = imported.definition.name;

  test('the whole card is supported, and the keyword is commander ninjutsu {U}{B}', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(imported.definition)).toEqual([]);
    expect(imported.definition.faces[0]?.abilities[0]).toEqual({
      kind: 'keyword',
      keyword: { kind: 'ninjutsu', cost: [{ kind: 'mana', symbols: ['U', 'B'] }], commander: true },
    });
  });

  const build = () =>
    scenario({ seats: 3 })
      .define(imported.definition)
      .seat(0)
      .life(20)
      .commander(YURIKO)
      .battlefield('Grizzly Bears', 'Raging Goblin', 'Island', 'Swamp')
      // The top card has mana value 3.
      .library('Wall of Stone', 'Island', 'Island', 'Island')
      .seat(1)
      .life(20)
      .library('Island', 'Island', 'Island')
      .seat(2)
      .life(20)
      .library('Island', 'Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();

  test('from the command zone she enters attacking the returned creature’s player; her damage reveals the top card and each opponent loses its mana value', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'Raging Goblin', target: { player: 1 } },
      { attacker: 'Grizzly Bears', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    expect(
      getLegalActions(g.state, 0).filter((a) => a.kind === 'activate' && a.object === g.id(YURIKO)),
    ).toHaveLength(1);
    g.act(0).activate({ name: YURIKO, zone: 'command' }, { pay: true });
    g.act(0).choosePermanents('Grizzly Bears');
    g.passAll();
    g.expect.zone(YURIKO, 'battlefield', { seat: 0 });
    g.expect.combat({
      targets: [
        { attacker: 'Raging Goblin', target: { player: 1 } },
        { attacker: YURIKO, target: { player: 2 } },
      ],
    });
    // Yuriko is a Ninja: her own combat damage triggers her. The Goblin is no Ninja.
    g.advanceTo('endOfCombat');
    g.expect.zone('Wall of Stone', 'hand', { seat: 0 });
    // Seat 1: 1 from the Goblin and 3 from the trigger; seat 2: 1 from Yuriko and 3 from the trigger.
    g.expect.life(1, 16);
    g.expect.life(2, 16);
    g.expect.life(0, 20);
    expect(Object.values(g.state.commanderCasts).filter((n) => n > 0)).toEqual([]);
    g.expect.invariants();
  });
});

describe('Satoru Umezawa (CR 702.49a, 613.1f, 603.2h)', () => {
  const imported = golden('Satoru Umezawa');
  const SATORU = imported.definition.name;

  test('the whole card is supported', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(imported.definition)).toEqual([]);
  });

  const build = () =>
    scenario({ seats: 3 })
      .define(imported.definition)
      .seat(0)
      .life(20)
      .battlefield(SATORU, 'Grizzly Bears', 'Raging Goblin')
      .battlefield('Island', { count: 4 })
      .battlefield('Swamp', { count: 4 })
      .hand('Giant Spider', 'Serra Angel')
      // The top three cards: one goes to the hand, the other two to the bottom.
      .library('Wall of Stone', 'Typhoid Rats', 'Llanowar Elves', 'Island', 'Island')
      .seat(1)
      .life(20)
      .library('Island', 'Island', 'Island')
      .seat(2)
      .life(20)
      .library('Island', 'Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();

  test('a creature card in hand has ninjutsu {2}{U}{B}; activating it looks at the top three, once each turn', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'Raging Goblin', target: { player: 1 } },
      { attacker: 'Grizzly Bears', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    expect(
      getLegalActions(g.state, 0).filter(
        (a) => a.kind === 'activate' && a.object === g.id('Giant Spider'),
      ),
    ).toHaveLength(1);
    g.act(0).activate('Giant Spider', { pay: true });
    g.act(0).choosePermanents('Grizzly Bears');
    // Satoru's trigger is on top of the ninjutsu ability.
    expect(g.state.stack).toHaveLength(2);
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Typhoid Rats');
    g.expect.pending('arrangeCards', 0);
    g.act(0).arrange({ top: [], other: ['Llanowar Elves', 'Wall of Stone'] });
    const library = g.state.seats[0]?.library ?? [];
    expect(library.slice(-2)).toEqual([g.id('Llanowar Elves'), g.id('Wall of Stone')]);
    g.passAll();
    g.expect.zone('Typhoid Rats', 'hand', { seat: 0 });
    g.expect.zone('Giant Spider', 'battlefield', { seat: 0 });
    g.expect.combat({
      targets: [
        { attacker: 'Raging Goblin', target: { player: 1 } },
        { attacker: 'Giant Spider', target: { player: 2 } },
      ],
    });
    // A second ninjutsu ability this turn does not trigger Satoru again (CR 603.2h).
    g.act(0).activate('Serra Angel', { pay: true });
    g.act(0).choosePermanents('Raging Goblin');
    expect(g.state.stack).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('Silver-Fur Master: "Ninjutsu abilities you activate cost {1} less to activate." (CR 702.49a, 601.2f)', () => {
  const imported = golden('Silver-Fur Master');

  test('the cost reduction line reads as the engine’s reduction of ninjutsu abilities', () => {
    expect(imported.definition.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'abilityCostReduction', abilities: 'ninjutsu', amount: 1 },
    });
    expect(
      imported.support.unparsed.some((u) => u.text.startsWith('Ninjutsu abilities you activate')),
    ).toBe(false);
  });

  test('with it on the battlefield, Satoru’s granted ninjutsu {2}{U}{B} costs {1}{U}{B}', () => {
    const satoru = golden('Satoru Umezawa').definition;
    const g = scenario({ seats: 3 })
      .define(imported.definition)
      .define(satoru)
      .seat(0)
      .battlefield(imported.definition.name, satoru.name, 'Grizzly Bears', 'Raging Goblin')
      .battlefield('Island', 'Swamp', 'Swamp')
      .hand('Giant Spider')
      .library('Island', { count: 6 })
      .seat(1)
      .library('Island', { count: 6 })
      .seat(2)
      .library('Island', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'Raging Goblin', target: { player: 1 } },
      { attacker: 'Grizzly Bears', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    expect(
      getLegalActions(g.state, 0).filter(
        (a) => a.kind === 'activate' && a.object === g.id('Giant Spider'),
      ),
    ).toHaveLength(1);
  });
});

describe('Thousand-Faced Shadow (CR 603.6a, 603.4, 707.2, 508.4)', () => {
  const imported = golden('Thousand-Faced Shadow');
  const SHADOW = imported.definition.name;

  test('the whole card is supported', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(imported.definition)).toEqual([]);
  });

  const build = () =>
    scenario({ seats: 3 })
      .define(imported.definition)
      .seat(0)
      .battlefield('Grizzly Bears', 'Raging Goblin', 'Giant Spider')
      .battlefield('Island', { count: 4 })
      .hand(SHADOW)
      .library('Island', { count: 6 })
      .seat(1)
      .library('Island', { count: 6 })
      .seat(2)
      .library('Island', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test('by ninjutsu it enters from the hand attacking: the copy of another attacker enters tapped and attacking whom its controller chooses', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'Grizzly Bears', target: { player: 1 } },
      { attacker: 'Raging Goblin', target: { player: 1 } },
      { attacker: 'Giant Spider', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(0).activate(SHADOW, { pay: true });
    g.act(0).choosePermanents('Raging Goblin');
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets('Giant Spider');
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'attackTarget') {
      throw new Error(`expected the choice of what to attack, got ${d?.kind}`);
    }
    g.act(0).chooseOption('player:1');
    const token = Object.values(g.state.objects).find(
      (o) => o.zone === 'battlefield' && o.card === null,
    );
    expect(token?.tapped).toBe(true);
    expect(g.state.combat?.attackers.find((a) => a.object === token?.id)?.target).toEqual({
      kind: 'player',
      seat: 1,
    });
    g.advanceTo('endOfCombat');
    // Seat 1: the Bears (2), the Shadow (1) and the Spider's copy (2); seat 2: the Spider (2).
    g.expect.life(1, 35);
    g.expect.life(2, 38);
    g.expect.invariants();
  });

  test('cast in a main phase it is not attacking: nothing happens', () => {
    const g = build();
    g.act(0).cast(SHADOW, { pay: true });
    g.passAll();
    g.expect.zone(SHADOW, 'battlefield', { seat: 0 });
    expect(g.state.stack).toEqual([]);
    expect(Object.values(g.state.objects).some((o) => o.card === null)).toBe(false);
  });
});
