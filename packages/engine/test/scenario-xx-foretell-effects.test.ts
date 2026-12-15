// An effect that makes a card foretold (CR 702.143d, 702.143c) and what reads foretell around it: "Draw a card, then exile a card from your hand face down. It becomes foretold. Its
// foretell cost is its mana cost reduced by {2}." (`becomeForetold`), "foretold card you own in exile" (`ObjectFilter.foretold`), "card with foretell" (`hasForetell`), "Spend this mana
// only to foretell cards or cast spells that have foretell" (`spendOnly.foretell`, CR 106.6) and "The first card you foretell each turn costs {0} to foretell" (`firstForetellFree`,
// CR 118.9). Pins: CR 702.143c (a card made foretold was not foretold by the action), 702.143d (it may be cast for any foretell cost it has after the turn it became foretold, even
// without foretell), 116.2h, 106.6, 400.2 (hidden information). Cards are SYNTHETIC (src/cards/fixtures/synthetic-foretell-effects.ts).
import { describe, expect, test } from 'vitest';
import {
  applyAction,
  getLegalActions,
  getView,
  isFeatureSupported,
  syntheticCard,
  validateCard,
} from '../src/index';
import { restrictionAllows } from '../src/mana/pool';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const SPIRIT = 'SYNTHETIC Foretelling Spirit'; // {4}{W}{U} 4/4, enters: draw, exile a card from hand foretold, cost reduced by {2}
const WATCHER = 'SYNTHETIC Foretelling Watcher'; // {2}{W}{U} 2/3, the first card you foretell each turn costs {0} to foretell
const RITUAL = 'SYNTHETIC Foretelling Ritual'; // {W} sorcery, add {W}{U}, only to foretell or to cast spells with foretell
const TITHE = 'SYNTHETIC Foretold Tithe'; // {W} sorcery, gain 2 life for each foretold card you own in exile
const RECALL = 'SYNTHETIC Foretell Recall'; // {U} sorcery, return target card with foretell from your graveyard to your hand
const BOLT = 'SYNTHETIC Foretell Bolt'; // {2}{R} instant, foretell {R}
const GIANT = 'SYNTHETIC Foretell Giant'; // {4}{G} 5/5, foretell {1}{G}
const ANGEL = 'Serra Angel'; // {3}{W}{W} 4/4 flying vigilance, no foretell
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

type Builder = ReturnType<typeof scenario>;

function game(
  configure: (b: Builder) => Builder,
  at: Parameters<Builder['at']>[1] = { active: 0, turn: 3 },
): ScenarioGame {
  return configure(scenario().seat(0).life(20))
    .library(...FILLER)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .at('precombatMain', at)
    .build();
}

const lands = (b: Builder) =>
  b
    .battlefield('Plains', { count: 5 })
    .battlefield('Island', { count: 3 })
    .battlefield('Mountain', { count: 2 })
    .battlefield('Forest', { count: 2 });

const resolveTop = (g: ScenarioGame): void => {
  g.pass();
  g.pass();
};

const exiled = (g: ScenarioGame, name: string) => {
  const [card] = g.find({ name, zone: 'exile' });
  if (card === undefined) throw new Error(`${name} is not in exile`);
  return card;
};

const tapped = (g: ScenarioGame): number =>
  g.state.battlefield.filter((id) => g.state.objects[id]?.tapped).length;

/** Seat 0 casts the Spirit, its trigger resolves and the player exiles `card` from the hand. */
function spiritExiles(card: string, extra?: (b: Builder) => Builder): ScenarioGame {
  const g = game((b) => (extra ?? ((x) => x))(lands(b.seat(0).hand(SPIRIT, card)).seat(0)));
  g.act(0).cast(SPIRIT, { pay: true });
  resolveTop(g);
  resolveTop(g);
  g.expect.pending('chooseCards', 0);
  g.act(0).chooseCards(card);
  return g;
}

describe('an effect that makes a card foretold (CR 702.143d)', () => {
  test('the card is exiled and becomes foretold with a cost of its mana cost reduced by {2}', () => {
    const g = spiritExiles(ANGEL);
    const card = exiled(g, ANGEL);
    expect(card.foretoldTurn).toBe(3);
    expect(card.foretellGrant).toEqual({ reduce: 2 });
    g.expect.invariants();
  });

  test('it was not foretold by the action: no foretold event, and it is not counted as one (CR 702.143c)', () => {
    const g = spiritExiles(ANGEL);
    expect(g.events.some((e) => e.kind === 'foretold')).toBe(false);
    expect(g.state.turnLog.foretold).toBeUndefined();
  });

  test('its owner may look at it, a face-down card to everyone else, and it lists its foretell cost', () => {
    const g = spiritExiles(ANGEL);
    const own = getView(g.state, 0).exile[0];
    expect(own?.name).toBe(ANGEL);
    expect(own?.faceDown).toBe(true);
    expect(own?.foretold).toBe(true);
    // {3}{W}{W} reduced by {2}: {1}{W}{W}.
    expect(own?.alternativeCosts).toEqual([{ kind: 'foretell', cost: ['1', 'W', 'W'] }]);
    const other = getView(g.state, 1);
    expect(other.exile[0]?.name).toBe('Face-down card');
    expect(other.exile[0]?.alternativeCosts).toBeUndefined();
    expect(JSON.stringify(other)).not.toContain(ANGEL);
    expect(JSON.stringify(other)).not.toContain('foretellGrant');
  });

  test('it cannot be cast in the turn it became foretold, but in a later turn for the reduced cost, though it has no foretell', () => {
    const g = spiritExiles(ANGEL);
    g.expect.illegal(0, { cast: ANGEL, alternative: 'foretell' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0, turn: 5 });
    g.expect.legal(0, { cast: ANGEL, alternative: 'foretell' });
    // It is not an ordinary cast from exile.
    g.expect.illegal(0, { cast: ANGEL });
    const before = tapped(g);
    g.act(0).cast(ANGEL, { alternative: 'foretell', pay: true });
    expect(tapped(g) - before).toBe(3);
    g.expect.eventLog([{ kind: 'spellCast', seat: 0, fromZone: 'exile', alternative: 'foretell' }]);
    resolveTop(g);
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a card with a foretell cost of its own is cast for the cheaper of the two', () => {
    // {4}{G} reduced by {2} is {2}{G}; its own foretell cost {1}{G} is cheaper.
    const g = spiritExiles(GIANT);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    const before = tapped(g);
    g.act(0).cast(GIANT, { alternative: 'foretell', pay: true });
    expect(tapped(g) - before).toBe(2);
    resolveTop(g);
    g.expect.zone(GIANT, 'battlefield', { seat: 0 });
  });

  test('the cost follows the card: a different card in the slot has its own mana cost reduced', () => {
    const g = spiritExiles(BOLT);
    const own = getView(g.state, 0).exile[0];
    // {2}{R} reduced by {2} is {R}, the same as its printed foretell cost.
    expect(own?.alternativeCosts).toEqual([{ kind: 'foretell', cost: ['R'] }]);
  });

  test('the sample the AI plays out of an opponent’s hidden foretold card stays valid', () => {
    const g = spiritExiles(ANGEL);
    g.expect.invariants();
    expect(
      applyAction(g.state, 1, {
        kind: 'castSpell',
        object: exiled(g, ANGEL).id,
        alternative: 'foretell',
      }).ok,
    ).toBe(false);
    expect(getLegalActions(g.state, 1).some((a) => a.kind === 'castSpell')).toBe(false);
  });
});

describe('foretold cards you own in exile, and cards with foretell (CR 702.143a, 702.143c, 702.143d)', () => {
  test('"2 life for each foretold card you own in exile" counts the special action and the effect, your cards only', () => {
    const g = spiritExiles(ANGEL, (b) => b.seat(0).hand(BOLT, TITHE).seat(0));
    // One card foretold by the effect; one more by the special action.
    g.act(0).foretell(BOLT, { pay: true });
    g.act(0).cast(TITHE, { pay: true });
    resolveTop(g);
    expect(g.state.seats[0]?.life).toBe(24);
  });

  test('a foretold card of the opponent is not counted', () => {
    const g = game((b) =>
      lands(b.seat(0).hand(TITHE)).seat(1).hand(BOLT).battlefield('Mountain', { count: 3 }).seat(0),
    );
    g.act(0).cast(TITHE, { pay: true });
    resolveTop(g);
    expect(g.state.seats[0]?.life).toBe(20);
  });

  test('"a card with foretell" is one that lists a foretell cost, in any zone', () => {
    const g = game((b) => lands(b.seat(0).hand(RECALL).graveyard(BOLT, 'Grizzly Bears')).seat(0));
    g.act(0).cast(RECALL, { targets: [BOLT], pay: true });
    resolveTop(g);
    g.expect.zone(BOLT, 'hand', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
  });

  test('a card without foretell is not a legal target', () => {
    const g = game((b) => lands(b.seat(0).hand(RECALL).graveyard('Grizzly Bears')).seat(0));
    g.expect.illegal(0, { cast: RECALL });
  });
});

describe('mana only for foretelling (CR 106.6)', () => {
  const mana = (spec: { types?: string[]; ability?: true; foretell?: true; hasForetell?: true }) =>
    spec.ability === true
      ? { ability: true as const, ...(spec.foretell === true ? { foretell: true as const } : {}) }
      : {
          types: spec.types ?? ['instant'],
          ...(spec.hasForetell === true ? { hasForetell: true } : {}),
        };

  test('it can pay the foretell action and a spell with foretell, nothing else', () => {
    const r = { kind: 'foretell' } as const;
    expect(restrictionAllows(r, mana({ ability: true, foretell: true }))).toBe(true);
    expect(restrictionAllows(r, mana({ types: ['instant'], hasForetell: true }))).toBe(true);
    expect(restrictionAllows(r, mana({ types: ['instant'] }))).toBe(false);
    expect(restrictionAllows(r, mana({ ability: true }))).toBe(false);
    // The foretell cost is not an ability and not a spell cost for other restrictions.
    expect(
      restrictionAllows({ kind: 'abilitiesOnly' }, mana({ ability: true, foretell: true })),
    ).toBe(false);
    expect(restrictionAllows({ kind: 'turnFaceUp' }, mana({ ability: true, foretell: true }))).toBe(
      false,
    );
    expect(restrictionAllows({ kind: 'notGeneric' }, mana({ ability: true, foretell: true }))).toBe(
      true,
    );
  });

  test('{W}{U} from the ritual pays to foretell a card: no land is tapped for it', () => {
    const g = game((b) => b.battlefield('Plains', { count: 1 }).hand(RITUAL, BOLT).seat(0));
    g.act(0).cast(RITUAL, { pay: true });
    resolveTop(g);
    expect(tapped(g)).toBe(1);
    g.act(0).foretell(BOLT, { pay: true });
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    expect(tapped(g)).toBe(1);
    g.expect.invariants();
  });

  test('it is not spent on a spell without foretell', () => {
    const g = game((b) => b.battlefield('Plains', { count: 1 }).hand(RITUAL, TITHE).seat(0));
    g.act(0).cast(RITUAL, { pay: true });
    resolveTop(g);
    // {W} in the pool is restricted: the Tithe ({W}, no foretell) cannot be paid with it.
    g.expect.illegal(0, { cast: TITHE });
  });
});

describe('the first card you foretell each turn costs {0} (CR 702.143a, 116.2h, 118.9)', () => {
  test('the first foretell is free, the second costs {2}', () => {
    const g = game((b) => lands(b.seat(0).battlefield(WATCHER).hand(BOLT, GIANT)).seat(0));
    g.expect.legal(0, { foretell: BOLT });
    g.act(0).foretell(BOLT);
    // No payment is asked: the special action is taken at once.
    g.expect.pending('priority', 0);
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    expect(tapped(g)).toBe(0);
    expect(g.state.turnLog.foretold).toEqual([0]);
    g.act(0).foretell(GIANT, { pay: true });
    expect(tapped(g)).toBe(2);
  });

  test('it needs no mana at all for the first one', () => {
    const g = game((b) => b.battlefield(WATCHER).hand(BOLT).seat(0));
    g.expect.legal(0, { foretell: BOLT });
    g.act(0).foretell(BOLT);
    g.expect.zone(BOLT, 'exile', { seat: 0 });
  });

  test('without the permanent the cost is {2}', () => {
    const g = game((b) => b.hand(BOLT).seat(0));
    g.expect.illegal(0, { foretell: BOLT });
  });

  test('the next turn it is free again', () => {
    const g = game((b) => lands(b.seat(0).battlefield(WATCHER).hand(BOLT, GIANT)).seat(0));
    g.act(0).foretell(BOLT);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(0).foretell(GIANT);
    g.expect.pending('priority', 0);
    g.expect.zone(GIANT, 'exile', { seat: 0 });
  });

  test('a card an effect made foretold does not use it up (CR 702.143c)', () => {
    const g = spiritExiles(ANGEL, (b) => b.seat(0).battlefield(WATCHER).hand(BOLT).seat(0));
    g.act(0).foretell(BOLT);
    g.expect.pending('priority', 0);
    expect(tapped(g)).toBe(6); // only the Spirit's {4}{W}{U}
  });

  test('it only helps its controller', () => {
    const g = game((b) =>
      b.seat(1).battlefield(WATCHER).seat(0).battlefield('Plains', { count: 2 }).hand(BOLT).seat(0),
    );
    g.act(0).foretell(BOLT);
    g.expect.pending('payMana', 0);
  });
});

describe('validation and support', () => {
  test('the new shapes are valid and supported', () => {
    for (const name of [SPIRIT, WATCHER, RITUAL, TITHE, RECALL]) {
      expect(validateCard(syntheticCard(name)), name).toEqual([]);
    }
    for (const f of [
      'effect:becomeForetold',
      'static:firstForetellFree',
      'selector:foretold',
      'selector:hasForetell',
      'ability:manaSpendOnlyForetell',
    ] as const) {
      expect(isFeatureSupported(f), f).toBe(true);
    }
  });

  test('foretell mana stands alone in the restriction of an effect and of a mana ability', () => {
    const base = syntheticCard(RITUAL);
    const face = base.faces[0];
    if (face === undefined) throw new Error('no face');
    const bad = {
      ...base,
      faces: [
        {
          ...face,
          spell: {
            effect: {
              kind: 'addMana',
              mana: { kind: 'fixed', mana: ['W'], spendOnly: { foretell: true, anySpell: true } },
            },
          },
        },
      ],
    } as never;
    expect(validateCard(bad)).not.toEqual([]);
  });
});
