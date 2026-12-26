// Archivist of Oghma, High Tide and Lion's Eye Diamond: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar with no override, is defined in an engine scenario
// and is played through applyAction. Pins: CR 605.1b and 605.4a (a triggered mana ability that lasts the turn), 605.3a and 602.5e ("Activate only as an instant" on a mana
// ability), 601.2g (mana abilities during a payment), 701.23c (a search that finds nothing is a search), 603.2 (the trigger of a search), 723.5 (a search another player controls).
import { readFileSync } from 'node:fs';
import {
  type CardDefinition,
  fixtureCard,
  getLegalActions,
  validateCard,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const ARCHIVIST = 'Archivist of Oghma';
const TIDE = 'High Tide';
const DIAMOND = "Lion's Eye Diamond";
const WILDS = 'Evolving Wilds';
const TUTOR = 'Demonic Tutor';
const AGENT = 'Opposition Agent';
const archivist = real(ARCHIVIST);
const tide = real(TIDE);
const diamond = real(DIAMOND);
const wilds = real(WILDS);
const tutor = real(TUTOR);
const agent = real(AGENT);

test('the three definitions are valid', () => {
  for (const card of [archivist, tide, diamond]) expect(validateCard(card), card.name).toEqual([]);
});

describe('High Tide', () => {
  const board = (hand: readonly string[] = [TIDE]) =>
    scenario()
      .define(tide)
      .seat(0)
      .hand(...hand)
      .library('Island', 'Island', 'Island')
      .battlefield('Island', 'Island', 'Island', 'Island', 'Mountain')
      .seat(1)
      .library('Island', 'Island')
      .battlefield('Island', 'Mountain')
      .at('precombatMain', { active: 0 });

  const resolveTide = (g: ReturnType<ReturnType<typeof board>['build']>) => {
    g.act(0).cast(`${TIDE}[0]`).payManual(['Island[0]']);
    g.passAll();
  };

  test('each Island makes one more blue, for every player; another land does not', () => {
    const g = board().build();
    resolveTide(g);
    g.act(0).tapForMana('Island[1]');
    g.expect.pool(0, { U: 2 });
    g.act(0).tapForMana('Mountain');
    g.expect.pool(0, { U: 2, R: 1 });
    g.act(0).pass();
    g.act(1).tapForMana('Island');
    g.expect.pool(1, { U: 2 });
    g.expect.invariants();
  });

  test('any land with the land type Island counts, whatever its name', () => {
    const printed = fixtureCard('Island');
    const face = printed.faces[0];
    if (face === undefined) throw new Error('no face');
    const name = 'SYNTHETIC Coral Shore';
    const shore: CardDefinition = { ...printed, name, faces: [{ ...face, name, supertypes: [] }] };
    const g = board().define(shore).seat(0).battlefield(name).build();
    resolveTide(g);
    g.act(0).tapForMana(name);
    g.expect.pool(0, { U: 2 });
  });

  test('two of them add two, and an Island that comes later counts', () => {
    const g = board([TIDE, TIDE, 'Island']).build();
    resolveTide(g);
    g.act(0).cast(TIDE).payManual(['Island[1]']);
    // The first High Tide already doubles the Island that pays for the second: {U} is left over.
    g.expect.pool(0, { U: 1 });
    g.passAll();
    g.act(0).playLand('Island');
    g.act(0).tapForMana('Island[4]');
    // The one blue left over and the three of the Island that just came.
    g.expect.pool(0, { U: 4 });
  });

  test('it ends with the turn', () => {
    const g = board().build();
    resolveTide(g);
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(1).tapForMana('Island');
    g.expect.pool(1, { U: 1 });
  });

  test('automatic payment counts it: taps no more than it must and offers no cast it cannot pay', () => {
    const g = board([TIDE, 'Divination']).build();
    g.act(0).cast(TIDE).payManual(['Island[0]']);
    g.passAll();
    // Divination is {2}{U}: two Islands now make four.
    g.act(0).cast('Divination', { pay: true });
    // One Island paid for High Tide; one more (two blue) and the Mountain pay {2}{U} exactly, and two Islands stay untapped.
    const tapped = g.state.battlefield.filter((id) => g.state.objects[id]?.tapped === true);
    expect(tapped).toHaveLength(3);
    g.expect.pool(0, {});
  });

  test('one untapped Island makes two, not three', () => {
    const offered = (islands: number) => {
      const g = scenario()
        .define(tide)
        .seat(0)
        .hand(TIDE, 'Divination')
        .library('Island', 'Island')
        .battlefield(...Array.from({ length: islands + 1 }, () => 'Island'))
        .seat(1)
        .library('Island')
        .at('precombatMain', { active: 0 })
        .build();
      g.act(0).cast(TIDE).payManual(['Island[0]']);
      g.passAll();
      const id = g.id('Divination');
      return getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell' && a.object === id);
    };
    expect(offered(1)).toBe(false);
    expect(offered(2)).toBe(true);
  });

  test('it works as mana is tapped by hand during a payment', () => {
    const g = board([TIDE, 'Divination']).build();
    resolveTide(g);
    g.act(0).cast('Divination').payManual(['Island[1]', 'Island[2]']);
    g.expect.pool(0, { U: 1 });
  });

  test('any player of a table of four gets it', () => {
    const g = scenario({ seats: 4 })
      .define(tide)
      .seat(0)
      .hand(TIDE)
      .library('Island')
      .battlefield('Island')
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .battlefield('Island')
      .seat(3)
      .library('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(TIDE, { pay: true });
    g.passAll();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).tapForMana('Island');
    g.expect.pool(2, { U: 2 });
  });
});

describe("Lion's Eye Diamond", () => {
  const board = (hand: readonly string[] = [DIAMOND, 'Divination', 'Island']) =>
    scenario()
      .define(diamond)
      .seat(0)
      .hand(...hand)
      .library('Island', 'Island')
      .battlefield(DIAMOND)
      .seat(1)
      .library('Island')
      .at('precombatMain', { active: 0 })
      .build();
  const manaPlays = (g: ReturnType<typeof board>) =>
    getLegalActions(g.state, 0).filter((a) => a.kind === 'activateAbility');

  test('with priority: the hand is discarded, it is sacrificed and three mana of one color is added, with no stack', () => {
    const g = board(['Divination', 'Island']);
    g.act(0).tapForMana(DIAMOND, { color: 'R' });
    g.expect.pool(0, { R: 3 });
    g.expect.handSize(0, 0);
    g.expect.zone(DIAMOND, 'graveyard', { seat: 0 });
    g.expect.zone('Divination', 'graveyard', { seat: 0 });
    g.expect.stack([]);
    g.expect.invariants();
  });

  test('the option says that it discards the hand, and an empty hand pays it', () => {
    const g = board([]);
    const d = g.state.pending;
    const options = d?.kind === 'priority' ? d.options : [];
    const plays = options.filter((o) => o.kind === 'activateAbility');
    expect(plays.length).toBe(5);
    expect(plays.every((o) => o.kind === 'activateAbility' && o.discardsHand === true)).toBe(true);
    g.act(0).tapForMana(DIAMOND, { color: 'G' });
    g.expect.pool(0, { G: 3 });
  });

  test('it is never part of automatic payment', () => {
    const g = board(['Divination']);
    const id = g.id('Divination');
    expect(getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell' && a.object === id)).toBe(
      false,
    );
    expect(manaPlays(g).length).toBe(5);
  });

  test('it cannot be activated while a cost is paid', () => {
    const g = scenario()
      .define(diamond)
      .seat(0)
      .hand('Divination')
      .library('Island', 'Island')
      .battlefield(DIAMOND, 'Island', 'Island', 'Island')
      .seat(1)
      .library('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('Divination');
    const d = g.state.pending;
    expect(d?.kind).toBe('payMana');
    const diamondId = g.id(DIAMOND);
    expect(d?.kind === 'payMana' && d.manaSources.some((s) => s.object === diamondId)).toBe(false);
    const refused = g.act(0).try.action({
      kind: 'payManual',
      taps: [{ object: diamondId, abilityIndex: 0, color: 'U' }],
    });
    expect(refused.ok).toBe(false);
    g.expect.zone(DIAMOND, 'battlefield', { seat: 0 });
  });

  test('floating mana from it casts a spell of the command zone or a later draw', () => {
    const g = scenario()
      .define(diamond)
      .seat(0)
      .hand('Lightning Bolt')
      .library('Island', 'Island')
      .battlefield(DIAMOND, 'Mountain')
      .seat(1)
      .library('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    // In response, with the Bolt on the stack: a mana ability of the instant timing.
    g.act(0).tapForMana(DIAMOND, { color: 'U' });
    g.expect.pool(0, { U: 3 });
    g.expect.stack(['Lightning Bolt']);
  });
});

describe('Archivist of Oghma', () => {
  const wildsBoard = (basics: readonly string[], seats: 2 | 4 = 2, searcher = 1) => {
    const b = scenario({ seats }).define(archivist).define(wilds);
    for (let seat = 0; seat < seats; seat += 1) {
      b.seat(seat).library(...(seat === searcher ? [...basics, 'Lightning Bolt'] : ['Swamp']));
      const permanents = [
        ...(seat === 0 ? [ARCHIVIST] : []),
        ...(seat === searcher ? [WILDS] : []),
      ];
      if (permanents.length > 0) b.seat(seat).battlefield(...permanents);
    }
    return b.at('precombatMain', { active: searcher }).build();
  };

  test('an opponent who searches their library: its controller gains 1 life and draws', () => {
    const g = wildsBoard(['Forest']);
    g.act(1).activate(WILDS, {});
    g.passAll();
    g.act(1).chooseCards(g.id('Forest'));
    g.passAll();
    g.expect.life(0, 41);
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('a search that finds nothing triggers too', () => {
    const g = wildsBoard([]);
    g.act(1).activate(WILDS, {});
    g.passAll();
    g.expect.life(0, 41);
    g.expect.handSize(0, 1);
  });

  test('once for each search, at a table of four', () => {
    const g = wildsBoard(['Forest'], 4, 2);
    g.act(2).activate(WILDS, {});
    g.passAll();
    g.act(2).chooseCards(g.id('Forest'));
    g.passAll();
    g.expect.life(0, 41);
    g.expect.handSize(0, 1);
  });

  test("its controller's own search does not trigger", () => {
    const g = wildsBoard(['Forest'], 2, 0);
    g.act(0).activate(WILDS, {});
    g.passAll();
    g.act(0).chooseCards(g.id('Forest'));
    g.passAll();
    g.expect.life(0, 40);
    g.expect.handSize(0, 0);
  });

  test("an opponent's search its controller controls (Opposition Agent) is still the opponent's", () => {
    const g = scenario()
      .define(archivist)
      .define(agent)
      .define(tutor)
      .seat(0)
      .library('Swamp', 'Swamp')
      .battlefield(ARCHIVIST, AGENT)
      .seat(1)
      .hand(TUTOR)
      .library('Forest', 'Island')
      .battlefield('Swamp', 'Swamp')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(TUTOR, { pay: true });
    g.passAll();
    g.act(0).chooseCards(g.id('Forest'));
    g.passAll();
    g.expect.life(0, 41);
    g.expect.handSize(0, 1);
  });
});
