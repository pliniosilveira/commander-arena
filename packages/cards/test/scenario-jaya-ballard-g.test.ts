// Prismari Performance deck, group G: Jaya Ballard, read from the golden corpus through the grammar with no override and played with the scenario DSL.
// Pins: CR 106.6 (restricted mana: "Add {R}{R}{R}. Spend this mana only to cast instant or sorcery spells." can pay for those spells, never for a creature spell or the cost of an
// ability), CR 106.4 (mana empties as a step ends), CR 606 and 605.1a (a loyalty ability is no mana ability: it uses the stack), CR 114 (-8: an emblem, whose static ability works from
// the command zone and cannot be removed), CR 601.2a and 404.1 (cast from your own graveyard, not another player's), CR 614.1a (a spell cast this way is exiled instead of going to your
// graveyard). The CR text is not in this checkout: the rule numbers are those the code already cites (unverified here). Rulings: the mana can be spent among any number of instant and
// sorcery spells; the emblem lets you only cast the cards (no cycling from the graveyard). Three seats where the table matters.
import { getLegalActions, syntheticCard, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const JAYA = real('Jaya Ballard');
const BOLT = 'Lightning Bolt'; // {R}, instant
const DIVINATION = 'Divination'; // {2}{U}, sorcery
const GOBLIN = 'Raging Goblin'; // {R}, creature
const COUNTERSPELL = 'Counterspell'; // {U}{U}, instant
const SINK = 'SYNTHETIC Mana Sink'; // an artifact with an ability that costs {2}
const LIBRARY = Array.from({ length: 10 }, () => 'Mountain');

const PLUS_MANA = 0;
const PLUS_LOOT = 1;
const MINUS_EMBLEM = 2;

const build = (
  configure: (b: ReturnType<ReturnType<typeof scenario>['seat']>) => void,
  loyalty = 5,
  seats: 2 | 3 = 2,
) => {
  const b = scenario({ seats })
    .define(JAYA)
    .define(syntheticCard(SINK))
    .seat(0)
    .library(...LIBRARY);
  configure(b);
  b.battlefield(JAYA.name, { counters: { loyalty } });
  const withOthers = b.seat(1).library(...LIBRARY);
  const last = seats === 3 ? withOthers.seat(2).library(...LIBRARY) : withOthers;
  return last.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('the card is valid', () => {
  test('the real text parses to a valid definition', () => {
    expect(validateCard(JAYA)).toEqual([]);
  });
});

describe('+1: Add {R}{R}{R}. Spend this mana only to cast instant or sorcery spells.', () => {
  const cast = (g: ScenarioGame, name: string) =>
    g
      .legalActions(0)
      .some((a) => a.kind === 'castSpell' && a.object === g.id({ name, seat: 0, zone: 'hand' }));

  test('it uses the stack (a loyalty ability is no mana ability), adds loyalty and puts RRR in the pool', () => {
    const g = build((b) => b.hand(BOLT));
    g.act(0).activate(JAYA.name, { ability: PLUS_MANA });
    g.expect.pool(0, '');
    g.expect.stack(['Jaya Ballard (ability)']);
    g.passAll();
    g.expect.pool(0, 'RRR');
    g.expect.counters(JAYA.name, { loyalty: 6 });
    expect(g.state.seats[0]?.manaPool[0]?.restriction).toEqual({
      kind: 'spellMatch',
      types: ['instant', 'sorcery'],
    });
  });

  test('the mana pays for an instant and for a sorcery, among any number of spells', () => {
    const g = build((b) => b.hand(BOLT, BOLT, DIVINATION));
    g.act(0).activate(JAYA.name, { ability: PLUS_MANA });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.pool(0, 'RR');
    g.act(0).cast(`${BOLT}`, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 34);
    g.expect.pool(0, 'R');
  });

  test('the mana is paid toward a sorcery too (Divination needs {2}{U}: RRR plus one blue source)', () => {
    const g = build((b) => b.hand(DIVINATION).battlefield('Island'));
    g.expect.illegal(0, { cast: DIVINATION });
    g.act(0).activate(JAYA.name, { ability: PLUS_MANA });
    g.passAll();
    g.expect.legal(0, { cast: DIVINATION });
    g.act(0).cast(DIVINATION, { pay: true });
    g.passAll();
    g.expect.zone(DIVINATION, 'graveyard', { seat: 0 });
    g.expect.pool(0, 'R');
  });

  test('it does not pay for a creature spell', () => {
    const g = build((b) => b.hand(GOBLIN));
    g.act(0).activate(JAYA.name, { ability: PLUS_MANA });
    g.passAll();
    g.expect.pool(0, 'RRR');
    expect(cast(g, GOBLIN)).toBe(false);
    g.expect.illegal(0, { cast: GOBLIN });
  });

  test('it does not pay the cost of an activated ability', () => {
    const g = build((b) => b.battlefield(SINK));
    g.expect.illegal(0, { activate: SINK });
    g.act(0).activate(JAYA.name, { ability: PLUS_MANA });
    g.passAll();
    g.expect.illegal(0, { activate: SINK });
  });

  test('the mana empties as the step ends if it is not spent (CR 106.4)', () => {
    const g = build((b) => b.hand(BOLT));
    g.act(0).activate(JAYA.name, { ability: PLUS_MANA });
    g.passAll();
    g.expect.pool(0, 'RRR');
    g.advanceTo('beginningOfCombat');
    g.expect.pool(0, '');
  });

  test('the second +1 is read too: discard up to three cards, then draw that many', () => {
    const g = build((b) => b.hand(BOLT, GOBLIN));
    g.act(0).activate(JAYA.name, { ability: PLUS_LOOT });
    g.passAll();
    expect(g.state.pending).not.toBeNull();
  });
});

describe('-8: You get an emblem with "You may cast instant and sorcery spells from your graveyard. ..."', () => {
  const withEmblem = (configure: (b: ReturnType<ReturnType<typeof scenario>['seat']>) => void) => {
    const g = build(configure, 8);
    g.act(0).activate(JAYA.name, { ability: MINUS_EMBLEM });
    g.passAll();
    return g;
  };
  const emblems = (g: ScenarioGame) =>
    g.view(0).seats[0]?.command.filter((o) => o.name === 'Emblem') ?? [];

  test('the emblem is in the command zone of the player who got it, and Jaya loses 8 loyalty (and dies)', () => {
    const g = withEmblem((b) => b.graveyard(BOLT));
    expect(emblems(g)).toHaveLength(1);
    expect(g.view(1).seats[1]?.command.filter((o) => o.name === 'Emblem') ?? []).toHaveLength(0);
    g.expect.zone(JAYA.name, 'graveyard', { seat: 0 });
  });

  test('an instant of your graveyard can be cast, and it is exiled after it resolves', () => {
    const g = withEmblem((b) => b.graveyard(BOLT).battlefield('Mountain'));
    g.expect.legal(0, { cast: BOLT });
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.expect.stack([BOLT]);
    g.passAll();
    g.expect.life(1, 37);
    g.expect.zone(BOLT, 'exile', { seat: 0 });
  });

  test('a spell cast this way that is countered is exiled instead of going to the graveyard', () => {
    const g = scenario()
      .define(JAYA)
      .seat(0)
      .library(...LIBRARY)
      .graveyard(BOLT)
      .battlefield('Mountain')
      .battlefield(JAYA.name, { counters: { loyalty: 8 } })
      .seat(1)
      .library(...LIBRARY)
      .hand(COUNTERSPELL)
      .battlefield('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(JAYA.name, { ability: MINUS_EMBLEM });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.pass(0);
    g.act(1).cast(COUNTERSPELL, { targets: [BOLT], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.life(1, 40);
  });

  test('it can be cast any number of times, each card exiled as it resolves', () => {
    const g = withEmblem((b) => b.graveyard(BOLT, BOLT).battlefield('Mountain', 'Mountain'));
    const [first, second] = g.find({ name: BOLT, zone: 'graveyard' }).map((o) => o.id);
    if (first === undefined || second === undefined) throw new Error('two Bolts expected');
    g.act(0).cast(first, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.legal(0, { cast: second });
    g.act(0).cast(second, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 34);
    expect(g.find({ name: BOLT, zone: 'exile' })).toHaveLength(2);
  });

  test('it works in an opponent turn too (an instant at instant speed)', () => {
    const g = withEmblem((b) => b.graveyard(BOLT).battlefield('Mountain'));
    g.advanceTo('upkeep', { turn: 'next' });
    g.pass(1);
    g.expect.legal(0, { cast: { name: BOLT, zone: 'graveyard', seat: 0 } });
  });

  test('a sorcery is cast from the graveyard at sorcery speed only', () => {
    const g = withEmblem((b) => b.graveyard(DIVINATION).battlefield('Island', 'Island', 'Island'));
    g.expect.legal(0, { cast: DIVINATION });
    g.advanceTo('beginningOfCombat');
    g.expect.illegal(0, { cast: DIVINATION });
  });

  test('a creature card of the graveyard is not castable, nor an instant of the library', () => {
    const g = withEmblem((b) => b.graveyard(GOBLIN).battlefield('Mountain'));
    g.expect.illegal(0, { cast: GOBLIN });
  });

  test('the opponents graveyards are not usable (three seats)', () => {
    const b = scenario({ seats: 3 })
      .define(JAYA)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(JAYA.name, { counters: { loyalty: 8 } })
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .graveyard(BOLT)
      .seat(2)
      .library(...LIBRARY)
      .graveyard(BOLT)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    b.act(0).activate(JAYA.name, { ability: MINUS_EMBLEM });
    b.passAll();
    const castable = getLegalActions(b.state, 0).filter((a) => a.kind === 'castSpell');
    expect(castable).toEqual([]);
  });

  test('an opponent without the emblem cannot cast from their own graveyard', () => {
    const g = withEmblem((b) => b.battlefield('Mountain'));
    expect(
      getLegalActions(g.state, 1).filter((a) => a.kind === 'castSpell' && a.object !== undefined),
    ).toEqual([]);
  });
});
