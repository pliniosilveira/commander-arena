// Urza's Iron Alliance deck (issue 155), group C: Relic of Progenitus, Chrome Courier, March of Progress, Armix, Filigree Thrasher.
// Pins: CR 701.13 and 404.1 (a player exiles a card from their own graveyard, their choice), CR 701.20a and 608.2c (reveal the top two cards, one into the hand and the other into the
// graveyard, "this way"), CR 115.1, 702.96a, 707.2 and 111.4 (March of Progress and its overload), CR 603.12 (Armix's reflexive ability) and CR 107.3c ("where X is").
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const RELIC = real('Relic of Progenitus');
const COURIER = real('Chrome Courier');
const MARCH = real('March of Progress');
const ARMIX = real('Armix, Filigree Thrasher');

const TRINKET = parsed('SYNTHETIC Trinket', 'Artifact', '', { manaCost: '{1}' });
const GOLEM = parsed('SYNTHETIC Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{2}',
  power: '2',
  toughness: '2',
});
const BEAR = 'Grizzly Bears';

describe('Relic of Progenitus: target player exiles a card from their graveyard', () => {
  const board = (theirs: readonly string[]) => {
    const b = scenario({ seats: 3 })
      .define(RELIC)
      .define(TRINKET)
      .seat(0)
      .library('Plains', { count: 4 })
      .battlefield(RELIC.name, 'Plains')
      .seat(1)
      .library('Forest', { count: 4 })
      .graveyard(...theirs)
      .seat(2)
      .library('Island', { count: 4 })
      .graveyard('Mountain', BEAR);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('the targeted player chooses which card of their own graveyard to exile (CR 701.13)', () => {
    const g = board(['Swamp', 'Forest']);
    g.act(0).activate(RELIC.name, { ability: 0, targets: [{ player: 1 }] });
    g.passAll();
    g.act(1).chooseCards({ name: 'Forest', zone: 'graveyard', seat: 1 });
    g.expect.zone('Forest', 'exile', { seat: 1 });
    g.expect.zone('Swamp', 'graveyard', { seat: 1 });
    // The other graveyards are left alone.
    g.expect.zone('Mountain', 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('a graveyard of one card is exiled without a question, and an empty one does nothing', () => {
    const g = board(['Swamp']);
    g.act(0).activate(RELIC.name, { ability: 0, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.zone('Swamp', 'exile', { seat: 1 });
    const empty = board([]);
    empty.act(0).activate(RELIC.name, { ability: 0, targets: [{ player: 1 }] });
    empty.passAll();
    empty.expect.noObject('Swamp');
    empty.expect.zone(RELIC.name, 'battlefield', { seat: 0 });
  });

  test('a player of a table of three can be the target', () => {
    const g = board([]);
    g.act(0).activate(RELIC.name, { ability: 0, targets: [{ player: 2 }] });
    g.passAll();
    g.act(2).chooseCards({ name: BEAR, zone: 'graveyard', seat: 2 });
    g.expect.zone(BEAR, 'exile', { seat: 2 });
    g.expect.zone('Mountain', 'graveyard', { seat: 2 });
  });

  test('{1}, exile this artifact: every graveyard is exiled and its controller draws a card', () => {
    const g = board(['Swamp', 'Forest']);
    g.act(0).activate(RELIC.name, { ability: 1, pay: true });
    g.passAll();
    g.expect.zone(RELIC.name, 'exile', { seat: 0 });
    g.expect.zone('Swamp', 'exile', { seat: 1 });
    g.expect.zone('Forest', 'exile', { seat: 1 });
    g.expect.zone('Mountain', 'exile', { seat: 2 });
    g.expect.zone(BEAR, 'exile', { seat: 2 });
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });
});

describe('Chrome Courier: reveal the top two cards, one into the hand and the other into the graveyard', () => {
  const board = (top: readonly string[]) => {
    const b = scenario()
      .define(COURIER)
      .define(TRINKET)
      .define(GOLEM)
      .seat(0)
      .library(...top, 'Plains', 'Plains')
      .hand(COURIER.name)
      .battlefield('Plains', 'Island', 'Island');
    return b.seat(1).library('Forest', { count: 4 }).at('precombatMain', { active: 0 }).build();
  };

  test('the artifact card put into the hand gains 3 life (CR 608.2c)', () => {
    const g = board([TRINKET.name, 'Swamp']);
    g.act(0).cast(COURIER.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).chooseCards({ name: TRINKET.name, zone: 'library', seat: 0 });
    g.expect.zone(TRINKET.name, 'hand', { seat: 0 });
    g.expect.zone('Swamp', 'graveyard', { seat: 0 });
    g.expect.life(0, 43);
    g.expect.invariants();
  });

  test('an artifact card that goes into the graveyard instead gains nothing', () => {
    const g = board([TRINKET.name, 'Swamp']);
    g.act(0).cast(COURIER.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).chooseCards({ name: 'Swamp', zone: 'library', seat: 0 });
    g.expect.zone('Swamp', 'hand', { seat: 0 });
    g.expect.zone(TRINKET.name, 'graveyard', { seat: 0 });
    g.expect.life(0, 40);
  });

  test('two artifact cards: the one in the hand counts, so life is gained', () => {
    const g = board([TRINKET.name, GOLEM.name]);
    g.act(0).cast(COURIER.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).chooseCards({ name: GOLEM.name, zone: 'library', seat: 0 });
    g.expect.zone(GOLEM.name, 'hand', { seat: 0 });
    g.expect.zone(TRINKET.name, 'graveyard', { seat: 0 });
    g.expect.life(0, 43);
  });

  test('no artifact among the two cards gains nothing', () => {
    const g = board(['Swamp', 'Forest']);
    g.act(0).cast(COURIER.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).chooseCards({ name: 'Forest', zone: 'library', seat: 0 });
    g.expect.life(0, 40);
    g.expect.zone('Swamp', 'graveyard', { seat: 0 });
  });
});

describe('March of Progress: a token that is a copy of the artifact creature chosen', () => {
  const board = () =>
    scenario()
      .define(MARCH)
      .define(GOLEM)
      .seat(0)
      .library('Plains', { count: 4 })
      .hand(MARCH.name)
      .battlefield(GOLEM.name, GOLEM.name, BEAR, 'Island', 'Island', 'Island')
      .seat(1)
      .library('Forest', { count: 4 })
      .battlefield(GOLEM.name)
      .at('precombatMain', { active: 0 })
      .build();

  test('cast normally it targets one artifact creature you control and makes one copy (CR 115.1, 707.2)', () => {
    const g = board();
    g.act(0).cast(MARCH.name, { targets: [{ name: GOLEM.name, seat: 0, nth: 0 }], pay: true });
    g.passAll();
    expect(g.find({ name: GOLEM.name, zone: 'battlefield', seat: 0 })).toHaveLength(3);
    expect(g.find({ name: GOLEM.name, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    // The token has the copiable values of the Golem (CR 707.2): it is an artifact creature named like it.
    const tokens = g
      .find({ name: GOLEM.name, zone: 'battlefield', seat: 0 })
      .filter((o) => o.token !== null);
    expect(tokens).toHaveLength(1);
    g.expect.invariants();
  });

  test('overloaded it chooses no target and copies each artifact creature you control, and only those (CR 702.96a)', () => {
    const g = scenario({ seats: 3 })
      .define(MARCH)
      .define(GOLEM)
      .seat(0)
      .library('Plains', { count: 4 })
      .hand(MARCH.name)
      .battlefield(GOLEM.name, GOLEM.name, BEAR, ...Array(7).fill('Island'))
      .seat(1)
      .library('Forest', { count: 4 })
      .battlefield(GOLEM.name)
      .seat(2)
      .library('Island', { count: 4 })
      .battlefield(GOLEM.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(MARCH.name, { alternative: 'overload', pay: true });
    g.passAll();
    expect(g.find({ name: GOLEM.name, zone: 'battlefield', seat: 0 })).toHaveLength(4);
    expect(g.find({ name: BEAR, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: GOLEM.name, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: GOLEM.name, zone: 'battlefield', seat: 2 })).toHaveLength(1);
    g.expect.invariants();
  });

  test('the target has to be an artifact creature you control', () => {
    const g = board();
    expect(() =>
      g.act(0).cast(MARCH.name, { targets: [{ name: BEAR, seat: 0 }], pay: true }),
    ).toThrow();
  });
});

describe('Armix, Filigree Thrasher: discard a card, then -X/-X on a creature defending player controls', () => {
  const board = (hand: readonly string[]) => {
    const b = scenario({ seats: 3 })
      .define(ARMIX)
      .define(TRINKET)
      .define(GOLEM)
      .seat(0)
      .library('Plains', { count: 4 })
      .battlefield(ARMIX.name, TRINKET.name)
      .graveyard(TRINKET.name, TRINKET.name, BEAR);
    if (hand.length > 0) b.hand(...hand);
    return b
      .seat(1)
      .library('Forest', { count: 4 })
      .battlefield(BEAR, 'Llanowar Elves')
      .seat(2)
      .library('Island', { count: 4 })
      .battlefield(BEAR)
      .at('precombatMain', { active: 0 })
      .build();
  };
  const attack = (g: ReturnType<typeof board>) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack(ARMIX.name, { player: 1 });
    g.passAll();
  };

  test('X is the artifacts you control plus the artifact cards in your graveyard (CR 107.3c)', () => {
    const g = board(['Swamp']);
    attack(g);
    g.act(0).accept();
    // The only card of the hand is discarded without a question. The Land is no artifact: Armix and the Trinket on the battlefield and two Trinkets in the graveyard make X 4.
    g.act(0).chooseTargets({ name: BEAR, seat: 1 });
    g.passAll();
    g.expect.zone(BEAR, 'graveyard', { seat: 1 });
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 1 });
    g.expect.zone(BEAR, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('the discarded artifact card is in the graveyard when the ability resolves, so it counts (CR 608.2c)', () => {
    // Without it X is 2 (Armix and one Trinket on the battlefield, nothing in the graveyard): a 2/2 dies either way, so a 4/4 would show the difference.
    const g = scenario({ seats: 3 })
      .define(ARMIX)
      .define(TRINKET)
      .define(parsed('SYNTHETIC Wall', 'Creature — Wall', '', { power: '0', toughness: '4' }))
      .seat(0)
      .library('Plains', { count: 4 })
      .battlefield(ARMIX.name, TRINKET.name)
      .hand(TRINKET.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .battlefield('SYNTHETIC Wall')
      .seat(2)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(ARMIX.name, { player: 1 });
    g.passAll();
    g.act(0).accept();
    // The Wall is the only creature the defending player controls: it is the target without a question.
    g.passAll();
    // X is 3 (Armix, the Trinket, the discarded Trinket): the Wall is 0/4 and gets -3/-3, so it survives as a -3/1.
    g.expect.pt({ name: 'SYNTHETIC Wall', seat: 1 }, -3, 1);
  });

  test('declining the discard, or an empty hand, makes no reflexive ability (CR 603.12)', () => {
    const declined = board(['Swamp']);
    attack(declined);
    declined.act(0).decline();
    declined.passAll();
    declined.expect.zone(BEAR, 'battlefield', { seat: 1 });
    declined.expect.zone('Swamp', 'hand', { seat: 0 });
    const empty = board([]);
    attack(empty);
    empty.passAll();
    empty.expect.zone(BEAR, 'battlefield', { seat: 1 });
  });

  test('only a creature the defending player controls can be the target', () => {
    const g = board(['Swamp']);
    attack(g);
    g.act(0).accept();
    expect(() => g.act(0).chooseTargets({ name: BEAR, seat: 2 })).toThrow();
  });
});
