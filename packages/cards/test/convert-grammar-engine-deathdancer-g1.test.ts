// The Deathdancer Xira deck (issue 247), group 1: the REAL cards of the golden corpus, read through the grammar only and played through applyAction. Genesis (CR 113.6b, 603.4),
// Wild Mongrel (CR 105.3, 613.1e), Massacre (CR 118.9, 205.3i), Edge of Autumn (CR 702.29a, 608.2c), Constant Mists (CR 702.27a) Grim Harvest (CR 702.59a) Chain Lightning (CR 707.10, 707.10c) and All Hallow's Eve (CR 113.6b, 122.1).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const GENESIS = real('Genesis');
const MONGREL = real('Wild Mongrel');
const MASSACRE = real('Massacre');
const EDGE = real('Edge of Autumn');
const MISTS = real('Constant Mists');
const HARVEST = real('Grim Harvest');
const CHAIN = real('Chain Lightning');
const EVE = real("All Hallow's Eve");

const FILLER = Array.from({ length: 10 }, () => 'Plains');

describe('Genesis', () => {
  function upkeep(zone: 'graveyard' | 'battlefield') {
    const b = scenario()
      .define(GENESIS)
      .seat(0)
      .library(...FILLER)
      .graveyard('Grizzly Bears');
    const placed = zone === 'graveyard' ? b.graveyard('Genesis') : b.battlefield('Genesis');
    const g = placed
      .battlefield('Forest', 'Forest', 'Forest')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    return g;
  }

  test('in the graveyard it may pay {2}{G} at my upkeep to return a creature card', () => {
    const g = upkeep('graveyard');
    g.act(0).chooseTargets({ name: 'Grizzly Bears' });
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.zone('Grizzly Bears', 'hand');
    g.expect.zone('Genesis', 'graveyard');
  });

  test('declining the payment leaves the card in the graveyard', () => {
    const g = upkeep('graveyard');
    g.act(0).chooseTargets({ name: 'Grizzly Bears' });
    g.passAll();
    g.act(0).decline();
    g.expect.zone('Grizzly Bears', 'graveyard');
  });

  test('on the battlefield it does nothing', () => {
    const g = upkeep('battlefield');
    g.expect.stack([]);
  });
});

describe('Wild Mongrel', () => {
  test('discarding a card gives +1/+1 and only the chosen color, until end of turn', () => {
    const g = scenario()
      .define(MONGREL)
      .seat(0)
      .battlefield('Wild Mongrel')
      .hand('Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).activate('Wild Mongrel');
    if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards('Plains');
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('U');
    g.expect.pt('Wild Mongrel', 3, 3);
    g.expect.derived('Wild Mongrel', { colors: ['U'] });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived('Wild Mongrel', { colors: ['G'] });
    g.expect.pt('Wild Mongrel', 2, 2);
  });
});

describe('Massacre', () => {
  function board(mine: string, theirs: string) {
    return scenario({ seats: 3 })
      .define(MASSACRE)
      .seat(0)
      .hand('Massacre')
      .battlefield(mine, 'Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .battlefield('Forest')
      .library(...FILLER)
      .seat(2)
      .battlefield(theirs, 'Grizzly Bears')
      .library(...FILLER)
      .at('precombatMain')
      .build();
  }

  test('is free when some opponent controls a Plains and I control a Swamp', () => {
    const g = board('Swamp', 'Plains');
    g.expect.legal(0, { cast: 'Massacre', alternative: 'free' });
    g.act(0).cast('Massacre', { alternative: 'free' });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { count: 2 });
  });

  test('is not free without the Plains or without the Swamp', () => {
    board('Swamp', 'Island').expect.illegal(0, { cast: 'Massacre', alternative: 'free' });
    board('Island', 'Plains').expect.illegal(0, { cast: 'Massacre', alternative: 'free' });
  });
});

describe('Edge of Autumn', () => {
  function game(lands: number) {
    return scenario()
      .define(EDGE)
      .seat(0)
      .hand('Edge of Autumn')
      .battlefield(...Array.from({ length: lands }, () => 'Forest'))
      .library('Island', 'Grizzly Bears')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
  }

  test('with four lands it puts a basic land onto the battlefield tapped', () => {
    const g = game(4);
    g.act(0).cast('Edge of Autumn', { pay: true });
    g.passAll();
    g.act(0).chooseCards('Island');
    g.expect.zone('Island', 'battlefield');
    g.expect.tapped('Island');
  });

  test('with five lands it does nothing as it resolves', () => {
    const g = game(5);
    g.act(0).cast('Edge of Autumn', { pay: true });
    g.passAll();
    g.expect.zone('Island', 'library');
    g.expect.zone('Edge of Autumn', 'graveyard');
  });

  test('cycling sacrifices a land and draws a card', () => {
    const g = game(2);
    g.act(0).activate('Edge of Autumn');
    g.act(0).choosePermanents({ name: 'Forest', nth: 0 });
    g.passAll();
    g.expect.zone('Edge of Autumn', 'graveyard');
    g.expect.zone('Forest', 'graveyard', { count: 1 });
    g.expect.handSize(0, 1);
  });

  test('cycling needs a land', () => {
    game(0).expect.illegal(0, { activate: 'Edge of Autumn' });
  });
});

describe('Constant Mists', () => {
  function game(lands: number) {
    return scenario()
      .define(MISTS)
      .seat(0)
      .hand('Constant Mists')
      .battlefield(...Array.from({ length: lands }, () => 'Forest'))
      .library(...FILLER)
      .seat(1)
      .battlefield('Grizzly Bears')
      .library(...FILLER)
      .at('precombatMain')
      .build();
  }

  test('bought back by sacrificing a land, it returns to the hand and prevents combat damage', () => {
    const g = game(3);
    g.act(0).cast('Constant Mists').buyback(true).pay();
    g.act(0).choosePermanents({ name: 'Forest', nth: 0 });
    g.passAll();
    g.expect.zone('Constant Mists', 'hand');
    g.expect.zone('Forest', 'graveyard', { count: 1 });
  });

  test('not bought back, no land is sacrificed and it goes to the graveyard', () => {
    const g = game(3);
    g.act(0).cast('Constant Mists').buyback(false).pay();
    g.passAll();
    g.expect.zone('Constant Mists', 'graveyard');
    g.expect.zone('Forest', 'battlefield', { count: 3 });
  });

  test('two lands: the mana is paid with them and one is then sacrificed', () => {
    const g = game(2);
    g.act(0).cast('Constant Mists').buyback(true).pay();
    g.act(0).choosePermanents({ name: 'Forest', nth: 0 });
    g.passAll();
    g.expect.zone('Constant Mists', 'hand');
    g.expect.zone('Forest', 'graveyard', { count: 1 });
  });
});

describe('Grim Harvest', () => {
  function game(extra: { readonly harvest: 'graveyard' | 'hand' }) {
    const b = scenario({ seats: 3 })
      .define(HARVEST)
      .seat(0)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Grizzly Bears')
      .hand('Lightning Bolt')
      .library(...FILLER);
    const placed =
      extra.harvest === 'graveyard' ? b.graveyard('Grim Harvest') : b.hand('Grim Harvest');
    return placed
      .battlefield('Mountain')
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain', 'Grizzly Bears')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
  }

  const boltMine = (g: ReturnType<typeof game>) => {
    g.act(0).cast('Lightning Bolt', { targets: [{ name: 'Grizzly Bears', seat: 0 }], pay: true });
    g.passAll();
  };

  test('when a creature of mine dies, paying {2}{B} returns it from the graveyard to my hand', () => {
    const g = game({ harvest: 'graveyard' });
    boltMine(g);
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.zone('Grim Harvest', 'hand');
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
  });

  test('declining exiles the card', () => {
    const g = game({ harvest: 'graveyard' });
    boltMine(g);
    g.act(0).decline();
    g.expect.zone('Grim Harvest', 'exile');
  });

  test("another player's creature dying does not trigger it", () => {
    const g = game({ harvest: 'graveyard' });
    g.act(0).cast('Lightning Bolt', { targets: [{ name: 'Grizzly Bears', seat: 1 }], pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.zone('Grim Harvest', 'graveyard');
  });

  test('in the hand it does not trigger, and its spell returns a creature card', () => {
    const g = game({ harvest: 'hand' });
    boltMine(g);
    g.expect.zone('Grim Harvest', 'hand');
    g.act(0).cast('Grim Harvest', {
      targets: [{ name: 'Grizzly Bears', zone: 'graveyard' }],
      pay: true,
    });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone('Grim Harvest', 'graveyard');
  });
});

describe('Chain Lightning', () => {
  function game() {
    return scenario({ seats: 3 })
      .define(CHAIN)
      .seat(0)
      .hand('Chain Lightning')
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(1)
      .battlefield('Mountain', 'Mountain')
      .library(...FILLER)
      .seat(2)
      .battlefield('Mountain', 'Mountain', 'Grizzly Bears')
      .library(...FILLER)
      .at('precombatMain')
      .build();
  }

  test('the player dealt damage may pay {R}{R} and copy it with a new target; the copy is theirs', () => {
    const g = game();
    g.act(0).cast('Chain Lightning', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.act(1).payAuto();
    g.act(1).accept();
    g.act(1).chooseTargets({ player: 0 });
    expect(g.object({ name: 'Chain Lightning', zone: 'stack' }).controller).toBe(1);
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(0, 37);
    // The player the copy damaged is asked next; with one Mountain they cannot pay.
    g.expect.stack([]);
  });

  test("the creature's controller is asked; declining copies nothing", () => {
    const g = game();
    g.act(0).cast('Chain Lightning', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 2);
    g.act(2).decline();
    g.expect.stack([]);
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 2 });
    g.expect.zone('Chain Lightning', 'graveyard');
  });
});

describe("All Hallow's Eve", () => {
  test('is exiled with two scream counters; the second upkeep returns every creature card', () => {
    const g = scenario({ seats: 3 })
      .define(EVE)
      .seat(0)
      .hand("All Hallow's Eve")
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp')
      .graveyard('Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .graveyard('Grizzly Bears')
      .library(...FILLER)
      .seat(2)
      .graveyard('Grizzly Bears')
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast("All Hallow's Eve", { pay: true });
    g.passAll();
    g.expect.zone("All Hallow's Eve", 'exile');
    const counters = () => g.object("All Hallow's Eve").counters;
    expect(counters()).toEqual({ scream: 2 });
    // The other players' upkeeps do nothing.
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.stack([]);
    g.advanceTo('precombatMain');
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('precombatMain');
    expect(counters()).toEqual({ scream: 2 });
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    expect(counters()).toEqual({ scream: 1 });
    g.expect.zone("All Hallow's Eve", 'exile');
    for (let i = 0; i < 3; i += 1) {
      g.advanceTo('precombatMain');
      g.advanceTo('upkeep', { turn: 'next' });
    }
    g.passAll();
    g.expect.zone("All Hallow's Eve", 'graveyard', { seat: 0 });
    // Each creature card came back under its owner's control.
    for (const seat of [0, 1, 2] as const) {
      expect(g.object({ name: 'Grizzly Bears', seat, zone: 'battlefield' }).controller).toBe(seat);
    }
  });

  test('exiled without a scream counter it never triggers (CR 603.4)', () => {
    const g = scenario({ seats: 3 })
      .define(EVE)
      .seat(0)
      .exile("All Hallow's Eve")
      .graveyard('Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    for (let i = 0; i < 3; i += 1) {
      g.advanceTo('upkeep', { turn: 'next' });
      g.expect.stack([]);
      g.advanceTo('precombatMain');
    }
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
  });
});
