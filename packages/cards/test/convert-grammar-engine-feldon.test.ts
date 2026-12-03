// Lorehold Legacies deck: Feldon of the Third Path. "{2}{R}, {T}: Create a token that's a copy of target creature card in your graveyard, except it's an artifact in addition to its other
// types. It gains haste. Sacrifice it at the beginning of the next end step." (CR 707.2 and 111.4: the token has the copiable values of the card as printed; CR 707.9b: the exception is part
// of them; CR 603.7c: the delayed sacrifice is about the tokens made; CR 107.3b: X in the mana cost of a card that is not on the stack is 0). The cards are SYNTHETIC stand-ins carrying
// the Oracle text of the real card (the golden corpus holds the real one), read through the grammar only and played through applyAction. CR text unverified (absent from the checkout).
import { type Action, type GameState, getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const FOE_CARD = 'Grizzly Bears';
const MINE = (name: string) => ({ name, zone: 'graveyard', seat: 0 }) as const;
const FILLER = Array.from({ length: 30 }, () => 'Island');

const FELDON = parsed(
  'SYNTHETIC Parsed Feldon',
  'Legendary Creature — Human Artificer',
  "{2}{R}, {T}: Create a token that's a copy of target creature card in your graveyard, except it's an artifact in addition to its other types. It gains haste. Sacrifice it at the beginning of the next end step.",
  { manaCost: '{1}{R}{R}', power: '2', toughness: '3', colors: ['R'] },
);
const BEAR = parsed('SYNTHETIC Parsed Reborn Bear', 'Creature — Bear', 'Vigilance', {
  manaCost: '{1}{G}',
  power: '3',
  toughness: '3',
  colors: ['G'],
});
const PRIEST = parsed(
  'SYNTHETIC Parsed Reborn Priest',
  'Legendary Creature — Cleric',
  'When ~ enters, you gain 3 life.',
  { manaCost: '{2}{W}', power: '1', toughness: '4', colors: ['W'] },
);
const HYDRA = parsed(
  'SYNTHETIC Parsed Reborn Hydra',
  'Creature — Hydra',
  '~ enters with X +1/+1 counters on it.',
  { manaCost: '{X}{G}', power: '1', toughness: '1', colors: ['G'] },
);
const DOUBLER = parsed(
  'SYNTHETIC Parsed Token Doubler',
  'Enchantment',
  'If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead.',
  { manaCost: '{4}{G}', colors: ['G'] },
);

const defineAll = (g: ReturnType<typeof scenario>) =>
  g.define(FELDON).define(BEAR).define(PRIEST).define(HYDRA).define(DOUBLER);

type Seat = 0 | 1 | 2;
const life = (state: GameState, seat: Seat): number => getView(state, seat).seats[seat]?.life ?? 0;
const bf = (name: string, seat: Seat = 0) => ({ name, zone: 'battlefield', seat }) as const;
const tokensNamed = (g: ScenarioGame, name: string, seat: Seat = 0) =>
  g.find({ name, zone: 'battlefield', seat }).filter((o) => o.token !== null);

/** Passes priority until the stack is empty, ordering triggers as offered. */
function settle(g: ScenarioGame) {
  for (let i = 0; i < 16; i += 1) {
    const d = g.state.pending;
    if (d !== null && d.kind === 'orderTriggers') {
      g.choose(d.seat as Seat, g.legalActions(d.seat as Seat)[0] as Action);
    } else if (g.state.stack.length > 0) g.passAll();
    else break;
  }
}

/** Why the engine refuses Feldon's ability with this target ('' when it is accepted). */
function refusal(g: ScenarioGame, target: Parameters<ScenarioGame['find']>[0]): string {
  try {
    g.act(0).activate(FELDON.name, { targets: [target], pay: true });
    return '';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

const start = (graveyard: readonly string[], opts: { seats?: 2 | 3; extra?: string[] } = {}) => {
  const g = defineAll(scenario(opts.seats === 3 ? { seats: 3 } : {}))
    .seat(0)
    .library(...FILLER)
    .graveyard(...graveyard)
    .battlefield(FELDON.name, 'Mountain', 'Mountain', 'Mountain', ...(opts.extra ?? []))
    .seat(1)
    .library(...FILLER)
    .graveyard(FOE_CARD);
  return (opts.seats === 3 ? g.seat(2).library(...FILLER) : g)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
};

describe('the readings are not guessed', () => {
  const read = (text: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Parsed Probe',
        typeLine: 'Sorcery',
        manaCost: '{R}',
        oracleText: text,
      }),
    );

  test('"it" after both a return to the battlefield and a token made is not read', () => {
    const imported = read(
      'Return target creature card from your graveyard to the battlefield. Create a 1/1 white Spirit creature token. It gains haste.',
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('the copy of a creature card of any graveyard, or with another added type, is not read by this rule', () => {
    for (const text of [
      "Create a token that's a copy of target creature card in a graveyard, except it's an artifact in addition to its other types.",
      "Create a token that's a copy of target creature card in your graveyard, except it's a land in addition to its other types.",
    ]) {
      expect(read(text).support.status, text).toBe('unsupported');
    }
  });

  test('the copy of a creature card in your graveyard is read', () => {
    const imported = read(
      "Create a token that's a copy of target creature card in your graveyard, except it's an artifact in addition to its other types.",
    );
    expect(imported.support.status).toBe('supported');
  });
});

describe('Feldon of the Third Path: a token copy of a creature card in your graveyard', () => {
  test('the token has the printed characteristics of the card, is also an artifact, and has haste', () => {
    const g = start([BEAR.name]);
    g.act(0).activate(FELDON.name, { targets: [MINE(BEAR.name)], pay: true });
    settle(g);
    expect(tokensNamed(g, BEAR.name)).toHaveLength(1);
    g.expect.pt(bf(BEAR.name), 3, 3);
    g.expect.derived(bf(BEAR.name), {
      types: ['artifact', 'creature'],
      subtypes: ['Bear'],
      colors: ['G'],
      keywords: ['vigilance', 'haste'],
    });
    const shown = getView(g.state, 0).battlefield.find((o) => o.name === BEAR.name);
    expect(shown?.isToken).toBe(true);
    expect(shown?.manaCost).toEqual(['1', 'G']);
    g.expect.invariants();
  });

  test('the card stays in the graveyard', () => {
    const g = start([BEAR.name]);
    g.act(0).activate(FELDON.name, { targets: [MINE(BEAR.name)], pay: true });
    settle(g);
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
  });

  test('the token is sacrificed at the beginning of the next end step, and only the token', () => {
    const g = start([BEAR.name]);
    g.act(0).activate(FELDON.name, { targets: [MINE(BEAR.name)], pay: true });
    settle(g);
    expect(tokensNamed(g, BEAR.name)).toHaveLength(1);
    g.advanceTo('end');
    settle(g);
    expect(tokensNamed(g, BEAR.name)).toHaveLength(0);
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.zone(FELDON.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the token has haste: it can attack the turn it is made (CR 702.10)', () => {
    const g = start([BEAR.name]);
    g.act(0).activate(FELDON.name, { targets: [MINE(BEAR.name)], pay: true });
    settle(g);
    g.playCombat({
      attack: [{ attacker: BEAR.name, target: { player: 1 } }],
      until: 'postcombatMain',
    });
    expect(life(g.state, 1)).toBe(37);
  });

  test('an enters trigger of the copied card triggers for the token (CR 707.2, 603.6a)', () => {
    const g = start([PRIEST.name]);
    const before = life(g.state, 0);
    g.act(0).activate(FELDON.name, { targets: [MINE(PRIEST.name)], pay: true });
    settle(g);
    expect(life(g.state, 0)).toBe(before + 3);
    g.expect.derived(bf(PRIEST.name), {
      types: ['artifact', 'creature'],
      supertypes: ['legendary'],
    });
  });

  test('X in the mana cost of the copied card is 0: the token enters with no counters (CR 107.3b)', () => {
    const g = start([HYDRA.name]);
    g.act(0).activate(FELDON.name, { targets: [MINE(HYDRA.name)], pay: true });
    settle(g);
    expect(tokensNamed(g, HYDRA.name)).toHaveLength(1);
    // The card is a 1/1 with "enters with X +1/+1 counters": with X = 0 the token is a plain 1/1.
    g.expect.counters(bf(HYDRA.name), {});
    g.expect.pt(bf(HYDRA.name), 1, 1);
  });

  test('a replacement that doubles tokens: both tokens have haste and both are sacrificed', () => {
    const g = start([BEAR.name], { extra: [DOUBLER.name] });
    g.act(0).activate(FELDON.name, { targets: [MINE(BEAR.name)], pay: true });
    settle(g);
    const made = tokensNamed(g, BEAR.name);
    expect(made).toHaveLength(2);
    for (const nth of [0, 1]) {
      g.expect.derived(
        { name: BEAR.name, zone: 'battlefield', seat: 0, nth },
        { keywords: ['vigilance', 'haste'], types: ['artifact', 'creature'] },
      );
    }
    g.advanceTo('end');
    settle(g);
    expect(tokensNamed(g, BEAR.name)).toHaveLength(0);
  });

  test('the target must be a creature card in your own graveyard', () => {
    // The only creature card is in the opponent's graveyard.
    const g = start([]);
    const theirs = { name: FOE_CARD, zone: 'graveyard', seat: 1 } as const;
    expect(refusal(g, theirs)).toMatch(/^The engine rejected/);
    g.expect.zone(FOE_CARD, 'graveyard', { seat: 1 });
    expect(tokensNamed(g, FOE_CARD)).toHaveLength(0);
  });

  test('a creature on the battlefield is not a target, and neither is a card that is no creature', () => {
    const g = start(['Lightning Bolt'], { extra: [BEAR.name] });
    const onBattlefield = { name: BEAR.name, zone: 'battlefield', seat: 0 } as const;
    expect(refusal(g, onBattlefield)).toMatch(/^The engine rejected/);
    expect(refusal(g, MINE('Lightning Bolt'))).toMatch(/^The engine rejected/);
  });

  test('it costs {2}{R} and tapping Feldon, which is summoning sick on the turn it enters (CR 302.6)', () => {
    const g = start([BEAR.name]);
    g.act(0).activate(FELDON.name, { targets: [MINE(BEAR.name)], pay: true });
    settle(g);
    g.expect.tapped(FELDON.name);
    expect(
      getView(g.state, 0).battlefield.filter((o) => o.name === 'Mountain' && o.tapped),
    ).toHaveLength(3);
    // Tapped: not again this turn.
    expect(refusal(g, MINE(BEAR.name))).toMatch(/^The engine rejected/);

    const sick = defineAll(scenario())
      .seat(0)
      .library(...FILLER)
      .graveyard(BEAR.name)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .battlefield(FELDON.name, { fresh: true })
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(refusal(sick, MINE(BEAR.name))).toMatch(/^The engine rejected/);
  });

  test('without the mana it cannot be activated', () => {
    const g = defineAll(scenario())
      .seat(0)
      .library(...FILLER)
      .graveyard(BEAR.name)
      .battlefield(FELDON.name, 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(refusal(g, MINE(BEAR.name))).toMatch(/^The engine rejected/);
  });

  test('three seats: the opponents never see the token as theirs, and it is sacrificed at the next end step', () => {
    const g = start([BEAR.name], { seats: 3 });
    g.act(0).activate(FELDON.name, { targets: [MINE(BEAR.name)], pay: true });
    settle(g);
    expect(tokensNamed(g, BEAR.name, 0)).toHaveLength(1);
    expect(tokensNamed(g, BEAR.name, 1)).toHaveLength(0);
    expect(tokensNamed(g, BEAR.name, 2)).toHaveLength(0);
    g.advanceTo('end');
    settle(g);
    expect(tokensNamed(g, BEAR.name, 0)).toHaveLength(0);
    g.expect.invariants();
  });
});
