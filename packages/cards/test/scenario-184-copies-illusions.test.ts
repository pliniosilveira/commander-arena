// Dungeons of Death deck (issue 184), copies and Illusions: Phantasmal Image, Phantom Steed and Minn, Wily Illusionist read from their real Oracle text and run by the engine at three
// seats. Pins: CR 614.12 and 707.9a-b (a permanent enters as a copy, and the exceptions are part of its copiable values), CR 603.2 (becomes the target), CR 610.3 and 607.2a (exiled
// until this leaves, "the exiled card"), CR 508.4 (a token put onto the battlefield attacking), CR 603.7c (a delayed trigger at end of combat), CR 611.3a (a counted bonus),
// CR 608.2h (last-known information of a creature that died).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const IMAGE = real('Phantasmal Image');
const STEED = real('Phantom Steed');
const MINN = real('Minn, Wily Illusionist');
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function library(b: ReturnType<typeof scenario>): void {
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
}

describe('Phantasmal Image', () => {
  /** Seat 0 holds the Image with Islands; seat 1 controls Serra Angel, seat 2 Grizzly Bears and Mountains for a Bolt. */
  function board(): ScenarioGame {
    const b = scenario({ seats: 3 }).define(IMAGE);
    library(b);
    b.seat(0).hand(IMAGE.name).battlefield('Island', { count: 2 });
    b.seat(1).battlefield(ANGEL, { label: 'angel' });
    b.seat(2).battlefield(BEARS, { label: 'bears' }).hand(BOLT).battlefield('Mountain');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('the lowering is a copy of any creature, an Illusion in addition, with the sacrifice trigger as part of the copy', () => {
    const replacement = IMAGE.faces[0]?.abilities.find((a) => a.kind === 'replacement');
    expect(replacement).toMatchObject({
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        what: { types: ['creature'] },
        optional: true,
        duration: 'permanent',
        addSubtypes: ['Illusion'],
        addTriggered: [
          {
            kind: 'triggered',
            trigger: { kind: 'becomesTarget', what: { kind: 'this' }, by: 'any' },
            effect: { kind: 'sacrifice', objects: { kind: 'this' } },
          },
        ],
      },
    });
  });

  test('it may copy a creature of any player, and is the copy with the Illusion type besides its own (CR 707.9b)', () => {
    const g = board();
    g.act(0).cast(IMAGE.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('choosePermanent');
    if (d?.kind !== 'choosePermanent') return;
    expect(d.purpose).toBe('entersCopy');
    expect(d.legal).toHaveLength(2);
    g.act(0).choosePermanents('angel');
    const copy = { name: ANGEL, seat: 0 };
    g.expect.pt(copy, 4, 4);
    g.expect.derived(copy, { subtypes: ['Angel', 'Illusion'], keywords: ['flying', 'vigilance'] });
    g.expect.invariants();
  });

  test('a copy of the copy has the Illusion type and the sacrifice trigger too: they are copiable values (CR 707.9b)', () => {
    const b = scenario({ seats: 3 }).define(IMAGE);
    library(b);
    b.seat(0).hand(IMAGE.name, IMAGE.name).battlefield('Island', { count: 4 });
    b.seat(1).battlefield(ANGEL, { label: 'angel' });
    b.seat(2).hand(BOLT).battlefield('Mountain');
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast({ name: IMAGE.name, nth: 0 }, { pay: true });
    g.passAll();
    g.act(0).choosePermanents('angel');
    g.act(0).cast(IMAGE.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: ANGEL, zone: 'battlefield', seat: 0 });
    // The second Image copied the first one (the event of its copy names the first copy, not seat 1's Angel).
    const copies = g.events.flatMap((e) => (e.kind === 'enteredAsCopy' ? [e] : []));
    expect(copies).toHaveLength(2);
    const [first, last] = copies;
    expect(last?.copied).toBe(first?.object);
    const nth = g
      .find({ name: ANGEL, zone: 'battlefield', seat: 0 })
      .findIndex((o) => o.id === last?.object);
    const second = { name: ANGEL, zone: 'battlefield' as const, seat: 0 as const, nth };
    g.expect.derived(second, { subtypes: ['Angel', 'Illusion'] });
    g.advanceTo('end');
    g.pass(0);
    g.pass(1);
    g.act(2).cast(BOLT, { pay: true, targets: [second] });
    g.passAll();
    // The second copy was sacrificed by its own trigger; the first one and seat 1's Angel stay.
    expect(g.find({ name: ANGEL, zone: 'battlefield' })).toHaveLength(2);
    expect(g.find({ name: IMAGE.name, zone: 'graveyard' })).toHaveLength(1);
    g.expect.invariants();
  });

  test('when the copy becomes the target of a spell, it is sacrificed before the spell resolves (CR 603.2, 701.21a)', () => {
    const g = board();
    g.act(0).cast(IMAGE.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents('bears');
    const copy = { name: BEARS, zone: 'battlefield' as const, seat: 0 };
    g.expect.derived(copy, { subtypes: ['Bear', 'Illusion'] });
    g.advanceTo('end');
    g.pass(0);
    g.pass(1);
    g.act(2).cast(BOLT, { pay: true, targets: [copy] });
    // The trigger goes on the stack above the Bolt and resolves first.
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield' }).map((o) => o.owner)).toEqual([2]);
    expect(g.find({ name: IMAGE.name, zone: 'graveyard' })).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('Phantom Steed', () => {
  /** At the end step of seat 2, seat 0 flashes in the Steed over its Grizzly Bears; seat 1 has a Bolt. */
  function board(): ScenarioGame {
    const b = scenario({ seats: 3 }).define(STEED);
    library(b);
    b.seat(0)
      .hand(STEED.name)
      .battlefield('Island', { count: 4 })
      .battlefield(BEARS, { label: 'bears' });
    b.seat(1).hand(BOLT).battlefield('Mountain');
    const g = b.at('end', { active: 2, turn: 3, priority: 0 }).build();
    g.act(0).cast(STEED.name, { pay: true });
    // The Steed resolves, then its enters trigger, which targets the Bears, the only other creature seat 0 controls.
    g.passAll();
    return g;
  }

  test('the enters trigger exiles the Bears until the Steed leaves, linked for the attack trigger (CR 610.3, 607.2a)', () => {
    const enters = STEED.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'entersBattlefield',
    );
    expect(enters).toMatchObject({
      effect: { kind: 'exile', until: 'sourceLeaves', linked: true },
    });
    const g = board();
    expect(g.object('bears').zone).toBe('exile');
    g.expect.invariants();
  });

  test('attacking makes a tapped and attacking token copy of the exiled card, an Illusion too, sacrificed at end of combat (CR 508.4, 603.7c)', () => {
    const g = board();
    g.advanceTo('declareAttackers', { turn: 4, attack: false });
    expect(g.state.turn.activeSeat).toBe(0);
    g.act(0).attack([STEED.name], { player: 1 });
    g.passAll();
    const token = { name: BEARS, zone: 'battlefield' as const };
    g.expect.pt(token, 2, 2);
    g.expect.tapped(token, true);
    g.expect.derived(token, { subtypes: ['Bear', 'Illusion'] });
    // CR 508.4: the controller of a token put onto the battlefield attacking chooses whom it attacks.
    g.act(0).chooseOption('player:2');
    g.expect.combat({ attackers: [STEED.name, token] });
    g.advanceTo('endOfCombat');
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(0);
    expect(g.object('bears').zone).toBe('exile');
    g.expect.invariants();
  });

  test('when the Steed leaves the battlefield, the exiled card returns (CR 610.3)', () => {
    const g = board();
    g.advanceTo('draw', { turn: 4 });
    g.pass(0);
    g.act(1).cast(BOLT, { pay: true, targets: [STEED.name] });
    g.passAll();
    g.expect.zone(STEED.name, 'graveyard');
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield' }).map((o) => o.owner)).toEqual([0]);
    g.expect.invariants();
  });
});

describe('Minn, Wily Illusionist', () => {
  /** Seat 0 controls Minn and the Steed (an Illusion), and holds Divination, Grizzly Bears and Serra Angel; seat 1 has a Bolt. */
  function board(): ScenarioGame {
    const b = scenario({ seats: 3 }).define(MINN).define(STEED);
    library(b);
    b.seat(0)
      .battlefield(MINN.name)
      .battlefield(STEED.name)
      .battlefield('Island', { count: 3 })
      .hand('Divination', BEARS, ANGEL);
    b.seat(1).hand(BOLT).battlefield('Mountain');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('drawing the second card of the turn makes an Illusion that gets +1/+0 for each other Illusion (CR 611.3a)', () => {
    const g = board();
    g.act(0).cast('Divination', { pay: true });
    g.passAll();
    g.passAll();
    const token = { name: 'Illusion', zone: 'battlefield' as const };
    // The Steed is another Illusion: 1/1 + 1/+0.
    g.expect.pt(token, 2, 1);
    g.expect.derived(token, { subtypes: ['Illusion'], colors: ['U'] });
    g.expect.invariants();
  });

  test('when an Illusion dies, a permanent card with mana value up to its last power may be put onto the battlefield (CR 608.2h)', () => {
    const g = board();
    g.act(0).cast('Divination', { pay: true });
    g.passAll();
    g.passAll();
    g.pass(0);
    g.act(1).cast(BOLT, { pay: true, targets: [{ name: 'Illusion', zone: 'battlefield' }] });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    // The token had power 2 as it died: the Bears (mana value 2) may enter, the Angel (5) may not.
    const legal = g.legalActions(0);
    expect(JSON.stringify(legal)).toContain(String(g.id(BEARS)));
    expect(JSON.stringify(legal)).not.toContain(String(g.id(ANGEL)));
    g.act(0).chooseCards(BEARS);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'hand');
    g.expect.invariants();
  });
});
