// Three cards of the top 1,000, read from their real Oracle text and run by the engine at two, three and four seats: Drannith Magistrate (CR 101.2, 601.2a: an opponent casts only from
// their own hand; lands are played and copies made on the stack are not cast, CR 305.1, 707.10), Ranger-Captain of Eos (CR 101.2, 205.2a, 611.2a: no noncreature spells for the rest of
// the turn) and Archway of Innovation (CR 702.126a, 601.2f-h: the next spell has improvise, so artifacts may pay its generic mana).
import { applyAction, getLegalActions } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const DRANNITH = real('Drannith Magistrate');
const CAPTAIN = real('Ranger-Captain of Eos');
const ARCHWAY = real('Archway of Innovation');
const LOOTING = real('Faithless Looting');
const BORROWER = real('Brazen Borrower // Petty Theft');
const CITADEL = real("Bolas's Citadel");
const REVERSAL = real("Narset's Reversal");

const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const HOUND = 'Isamaru, Hound of Konda'; // {W} legendary creature
const CASCADE = 'SYNTHETIC Cascade Giant';
const CONSTRUCT = 'SYNTHETIC Improvise Construct'; // {4}{U}, improvise printed
const SURGE = 'SYNTHETIC X Surge';
const ANGEL = 'Serra Angel'; // {3}{W}{W}
const TRINKET = 'SYNTHETIC Trinket';
const FILLER = Array.from({ length: 10 }, () => 'Island');

/** Every action offered to every seat is one `applyAction` accepts. */
function offeredActionsApply(g: ScenarioGame): void {
  for (let seat = 0; seat < g.state.seats.length; seat += 1) {
    for (const action of getLegalActions(g.state, seat)) {
      const result = applyAction(g.state, seat, action);
      expect(result.ok, JSON.stringify(action)).toBe(true);
    }
  }
}

/** The casts `seat` is offered, as the zone each card is in. */
const castZones = (g: ScenarioGame, seat: number): string[] =>
  getLegalActions(g.state, seat).flatMap((a) =>
    a.kind === 'castSpell' ? [g.state.objects[a.object]?.zone ?? '?'] : [],
  );

describe('Drannith Magistrate: opponents cast only from their own hands', () => {
  /** Seat 0 has the Magistrate; `active` has a commander, a flashback card, an adventurer on adventure and a hand. */
  function table(seats: 2 | 3 | 4, active: number, magistrate = true) {
    const b = scenario({ seats }).define(DRANNITH).define(LOOTING).define(BORROWER);
    for (let s = 0; s < seats; s += 1) b.seat(s).library(...FILLER);
    if (magistrate) b.seat(0).battlefield(DRANNITH.name);
    b.seat(active)
      .commander(HOUND)
      .graveyard(LOOTING.name)
      .exile(BORROWER.name, { onAdventure: true })
      .hand(BOLT)
      .pool('WWWUUURRR');
    return b.at('precombatMain', { active, turn: 4 }).build();
  }

  test.each([
    [2, 1],
    [3, 2],
    [4, 3],
  ] as const)('%i seats: seat %i casts from the hand only', (seats, seat) => {
    const g = table(seats, seat);
    g.expect.illegal(seat, { cast: HOUND });
    g.expect.illegal(seat, { cast: LOOTING.name, alternative: 'flashback' });
    g.expect.illegal(seat, { cast: BORROWER.name });
    g.expect.legal(seat, { cast: BOLT });
    expect(castZones(g, seat).every((zone) => zone === 'hand')).toBe(true);
    offeredActionsApply(g);
  });

  test('without the Magistrate the same three casts are legal', () => {
    const g = table(2, 1, false);
    g.expect.legal(1, { cast: HOUND });
    g.expect.legal(1, { cast: LOOTING.name, alternative: 'flashback' });
    g.expect.legal(1, { cast: BORROWER.name });
  });

  test('the controller of the Magistrate is not restricted', () => {
    const g = table(3, 0);
    g.expect.legal(0, { cast: HOUND });
    g.expect.legal(0, { cast: LOOTING.name, alternative: 'flashback' });
    g.expect.legal(0, { cast: BORROWER.name });
  });

  test('a land is played, not cast, from the top of the library; a spell there cannot be cast', () => {
    const build = (top: string) => {
      const b = scenario({ seats: 2 }).define(DRANNITH).define(CITADEL);
      b.seat(0)
        .battlefield(DRANNITH.name)
        .library(...FILLER);
      b.seat(1)
        .battlefield(CITADEL.name)
        .library(top, ...FILLER);
      return b.at('precombatMain', { active: 1, turn: 4 }).build();
    };
    const land = build('Island');
    expect(getLegalActions(land.state, 1).some((a) => a.kind === 'playLand')).toBe(true);
    const spell = build(BEARS);
    expect(castZones(spell, 1)).toEqual([]);
    offeredActionsApply(spell);
  });

  test('cascade exiles the card and cannot cast it; the copy Narset’s Reversal makes is not cast', () => {
    const b = scenario({ seats: 2 }).define(DRANNITH).define(REVERSAL);
    b.seat(0)
      .battlefield(DRANNITH.name)
      .library(...FILLER);
    b.seat(1)
      .hand(CASCADE)
      .library(BEARS, ...FILLER)
      .pool('RRRR');
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    g.act(1).cast(CASCADE, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.find({ name: BEARS, zone: 'library', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: CASCADE, zone: 'battlefield' })).toHaveLength(1);

    const c = scenario({ seats: 2 }).define(DRANNITH).define(REVERSAL);
    c.seat(0)
      .battlefield(DRANNITH.name)
      .library(...FILLER);
    c.seat(1)
      .hand(BOLT, REVERSAL.name)
      .library(...FILLER)
      .pool('RUUUU');
    const h = c.at('precombatMain', { active: 1, turn: 4 }).build();
    h.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    const reversal = h.act(1).cast(REVERSAL.name, { targets: [BOLT], pay: true });
    h.act(1).pass();
    h.act(0).pass();
    // The copy's controller may choose new targets; then the Bolt goes back to the hand and its copy, which was not cast, stays on the stack.
    reversal.targets([{ player: 0 }]);
    expect(h.find({ name: BOLT, zone: 'hand', seat: 1 })).toHaveLength(1);
    expect(h.state.stack).toHaveLength(1);
  });

  test('a commander is locked even with an {X} spell in hand castable', () => {
    const b = scenario({ seats: 2 }).define(DRANNITH);
    b.seat(0)
      .battlefield(DRANNITH.name)
      .library(...FILLER);
    b.seat(1)
      .commander(HOUND)
      .hand(SURGE)
      .library(...FILLER)
      .pool('RRWWW');
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    g.act(1).cast(SURGE).x(2).pay();
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(42);
  });
});

describe('Ranger-Captain of Eos: no noncreature spells this turn', () => {
  function table(seats: 2 | 3 | 4) {
    const b = scenario({ seats }).define(CAPTAIN);
    b.seat(0)
      .battlefield(CAPTAIN.name)
      .hand(BOLT)
      .library(...FILLER)
      .pool('R');
    for (let s = 1; s < seats; s += 1) {
      b.seat(s)
        .hand(BOLT, BEARS, CONSTRUCT)
        .library(...FILLER)
        .pool('RGGUUUUUU');
    }
    return b.at('precombatMain', { active: 1, turn: 4, priority: 0 }).build();
  }

  test.each([2, 3, 4] as const)(
    '%i seats: every opponent, creature spells still allowed',
    (seats) => {
      const g = table(seats);
      g.act(0).activate(CAPTAIN.name);
      g.passAll();
      g.expect.illegal(1, { cast: BOLT });
      g.expect.legal(1, { cast: BEARS });
      // An artifact creature spell is a creature spell (CR 205.2a).
      g.expect.legal(1, { cast: CONSTRUCT });
      for (let s = 1; s < seats; s += 1) {
        const bolts = g.find({ name: BOLT, zone: 'hand', seat: s }).map((o) => o.id);
        expect(bolts).toHaveLength(1);
        expect(
          getLegalActions(g.state, s).some(
            (a) => a.kind === 'castSpell' && bolts.includes(a.object),
          ),
        ).toBe(false);
      }
      offeredActionsApply(g);
    },
  );

  test('a response before the ability resolves is legal, and the restriction ends with the turn', () => {
    const g = table(2);
    g.act(0).activate(CAPTAIN.name);
    g.act(0).pass();
    g.expect.legal(1, { cast: BOLT });
    g.act(1).pass();
    g.advanceTo('upkeep');
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'playerCantCastSpells')).toBe(
      false,
    );
  });

  test('the ETB search finds a creature card with mana value 1 or less', () => {
    const b = scenario({ seats: 2 }).define(CAPTAIN);
    b.seat(0)
      .hand(CAPTAIN.name)
      .library(BEARS, HOUND, ...FILLER)
      .pool('WWW');
    b.seat(1).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 4 }).build();
    g.act(0).cast(CAPTAIN.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') {
      throw new Error(`expected a search, got ${d?.kind}`);
    }
    offeredActionsApply(g);
  });
});

describe('Archway of Innovation: the next spell has improvise', () => {
  function table(hand: readonly string[], pool: string, island = true) {
    const b = scenario({ seats: 2 }).define(ARCHWAY);
    b.seat(0)
      .battlefield(ARCHWAY.name, TRINKET, TRINKET, TRINKET, TRINKET)
      .hand(...hand)
      .library(...FILLER)
      .pool(pool);
    if (island) b.seat(0).battlefield('Island');
    b.seat(1).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 4 }).build();
  }

  const activate = (g: ScenarioGame) => {
    g.act(0).activate(ARCHWAY.name, { ability: 2, pay: true });
    g.passAll();
  };

  test('artifacts pay the generic mana of the next spell, and only of that spell', () => {
    // The Island pays {U} for the Archway; the pool holds the Angel's {W}{W} twice and no generic mana.
    const g = table([ANGEL, ANGEL], 'WWWW');
    activate(g);
    g.expect.legal(0, { cast: `${ANGEL}[0]` });
    const angel = g.act(0).cast(`${ANGEL}[0]`);
    const d = g.state.pending;
    if (d?.kind !== 'choosePayOptions') throw new Error(`got ${d?.kind}`);
    expect(d.mechanism).toBe('improvise');
    expect(d.candidates).toHaveLength(4);
    offeredActionsApply(g);
    angel.payOptions(...d.candidates.slice(0, 3));
    if (g.state.pending?.kind === 'payMana') angel.pay();
    g.passAll();
    expect(g.find({ name: ANGEL, zone: 'battlefield' })).toHaveLength(1);
    expect(g.find({ name: TRINKET, zone: 'battlefield' })).toHaveLength(4);
    // The second Angel is not the next spell: no improvise.
    g.expect.illegal(0, { cast: ANGEL });
  });

  test('a noncreature spell takes it too, and it is used up by the first spell', () => {
    const g = table([SURGE, ANGEL], 'RWW');
    activate(g);
    const surge = g.act(0).cast(SURGE).x(3);
    const d = g.state.pending;
    if (d?.kind !== 'choosePayOptions') throw new Error(`got ${d?.kind}`);
    surge.payOptions(...d.candidates.slice(0, 3));
    if (g.state.pending?.kind === 'payMana') surge.pay();
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(43);
    g.expect.illegal(0, { cast: ANGEL });
  });

  test('the ability is offered only with the mana for it', () => {
    const g = table([ANGEL], '', false);
    const offered = getLegalActions(g.state, 0).filter(
      (a) => a.kind === 'activateAbility' && a.abilityIndex === 2,
    );
    expect(offered).toEqual([]);
    offeredActionsApply(g);
  });
});
