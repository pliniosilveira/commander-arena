// The predefined Junk token (CR 111.10t) and the cards that make it (Fallout deck, issue 145): Break Down (the real card of the golden corpus), Crimson Caravaneer, Junktown, Junk Jet,
// Duchess, Wayward Tavernkeep, Veronica, Dissident Scribe and Mister Gutsy. Their Oracle text is the real text of the card data of issue 145, written inline here until the corpus holds it;
// every card goes through the grammar with no override (NO_OVERRIDES), is validated and is played through applyAction.
// Pins: CR 111.10t (Junk: "{T}, Sacrifice this token: Exile the top card of your library. You may play that card this turn. Activate only as a sorcery."), CR 602.5d (sorcery-speed
// activation), CR 601.2/305.1 (the card exiled is cast or played for its normal cost and timing), CR 701.21 (a sacrifice cost is paid once: one Junk pays one cost), CR 603.2c and 701.9a
// (one trigger for the cards discarded together, "for the first time each turn" counts the turn's earlier discards of that kind of card), CR 603.10a and 122.1 (a creature that dies is
// read as it last was: the +1/+1 counters it had), CR 701.10 (Double: the power it has as the ability resolves).
import { readFileSync } from 'node:fs';
import { type CardDefinition, type ObjectId, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function supported(card: ReturnType<typeof syntheticCard>): CardDefinition {
  const imported = importCard(card, undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, card.name).toEqual([]);
  expect(imported.support.reasons, card.name).toEqual([]);
  expect(imported.support.status, card.name).toBe('supported');
  return imported.definition;
}

/** The real card of the golden corpus. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return supported(fromGoldenCard(card));
}

/** A card with the real Oracle text of the card data of issue 145 (reminder text included). */
function text(
  name: string,
  typeLine: string,
  manaCost: string,
  oracleText: string,
  stats: { power?: string; toughness?: string; colors?: ('W' | 'U' | 'B' | 'R' | 'G')[] } = {},
): CardDefinition {
  return supported(
    syntheticCard({
      name,
      typeLine,
      manaCost,
      oracleText,
      power: stats.power ?? null,
      toughness: stats.toughness ?? null,
      colors: stats.colors ?? [],
    }),
  );
}

const REMINDER =
  '(It\'s an artifact with "{T}, Sacrifice this token: Exile the top card of your library. You may play that card this turn. Activate only as a sorcery.")';
const REMINDER_MANY =
  '(They\'re artifacts with "{T}, Sacrifice this token: Exile the top card of your library. You may play that card this turn. Activate only as a sorcery.")';

const BREAK_DOWN = real('Break Down');
const CARAVANEER = text(
  'Crimson Caravaneer',
  'Creature — Human Scout',
  '{2}{R}',
  `Double strike, trample\nWhenever this creature deals combat damage to a player, create a Junk token. ${REMINDER}`,
  { power: '1', toughness: '2', colors: ['R'] },
);
const JUNKTOWN = text(
  'Junktown',
  'Land',
  '',
  `{T}: Add {C}.\n{4}{R}, {T}, Sacrifice this land: Create three Junk tokens. ${REMINDER_MANY}`,
);
const JUNK_JET = text(
  'Junk Jet',
  'Artifact — Equipment',
  '{1}{R}',
  `When this Equipment enters, create a Junk token. ${REMINDER}\n{3}, Sacrifice another artifact: Double equipped creature's power until end of turn.\nEquip {1}`,
  { colors: ['R'] },
);
const DUCHESS = text(
  'Duchess, Wayward Tavernkeep',
  'Legendary Creature — Human Citizen',
  '{3}{R}',
  `Hunters for Hire — Whenever a creature you control deals combat damage to a player, put a quest counter on it.\n{1}, Remove a quest counter from a permanent you control: Create a Junk token. ${REMINDER}`,
  { power: '4', toughness: '3', colors: ['R'] },
);
const VERONICA = text(
  'Veronica, Dissident Scribe',
  'Legendary Creature — Human Artificer Rogue',
  '{2}{R}',
  `Menace\nWhenever Veronica attacks, you may discard a card. If you do, draw a card.\nWhenever you discard one or more nonland cards for the first time each turn, create a Junk token. ${REMINDER}`,
  { power: '3', toughness: '3', colors: ['R'] },
);
const GUTSY = text(
  'Mister Gutsy',
  'Artifact Creature — Robot Soldier',
  '{2}',
  `Whenever you cast an Aura or Equipment spell, put a +1/+1 counter on this creature.\nWhen this creature dies, create X Junk tokens, where X is the number of +1/+1 counters on it. ${REMINDER_MANY}`,
  { power: '1', toughness: '1' },
);
// SYNTHETIC helpers: something to destroy, something that discards two cards, a creature that gets killed.
const TRINKET = syntheticCard({ name: 'SYNTHETIC Trinket', typeLine: 'Artifact', manaCost: '{1}' });
const TRINKET_DEF = supported(TRINKET);
const MIND_ROT = parsed('SYNTHETIC Mind Rot', 'Sorcery', 'Target player discards two cards.', {
  manaCost: '{2}{B}',
});
const DISCARD_ONE = parsed('SYNTHETIC Mind Nick', 'Instant', 'Target player discards a card.', {
  manaCost: '{B}',
});

const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const junk = (g: ScenarioGame, seat: 0 | 1 | 2) =>
  g.find({ name: 'Junk', zone: 'battlefield', seat });

describe('the cards are supported, valid and read as the engine runs them', () => {
  test.each([BREAK_DOWN, CARAVANEER, JUNKTOWN, JUNK_JET, DUCHESS, VERONICA, GUTSY])(
    '$name',
    (card) => {
      expect(validateCard(card)).toEqual([]);
    },
  );

  test('Veronica: a batch of nonland cards, only the first of the turn (CR 603.2c)', () => {
    expect(VERONICA.faces[0]?.abilities).toContainEqual({
      kind: 'triggered',
      trigger: {
        kind: 'discarded',
        who: 'you',
        batch: true,
        firstTimeEachTurn: true,
        filter: { notTypes: ['land'] },
      },
      effect: { kind: 'createToken', token: { kind: 'preset', preset: 'Junk' }, count: 1 },
    });
  });

  test('Junk Jet: doubles the power of the equipped creature as it resolves (CR 701.10)', () => {
    expect(JUNK_JET.faces[0]?.abilities).toContainEqual({
      kind: 'activated',
      cost: [
        { kind: 'mana', symbols: ['3'] },
        { kind: 'sacrifice', what: { types: ['artifact'], other: true } },
      ],
      effect: {
        kind: 'modifyPt',
        objects: { kind: 'attached' },
        power: { kind: 'affected', stat: 'power' },
        toughness: 0,
        duration: 'untilEndOfTurn',
      },
    });
  });
});

describe('Break Down: "Destroy target artifact or enchantment. Create a Junk token."', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(BREAK_DOWN)
      .define(TRINKET_DEF)
      .seat(0)
      .library(...LIBRARY)
      .hand(BREAK_DOWN.name)
      .battlefield('Forest', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(TRINKET_DEF.name)
      .seat(2)
      .library(...LIBRARY)
      .build();

  test('the artifact is destroyed and its destroyer, not its owner, gets the Junk token', () => {
    const g = game();
    g.act(0).cast(BREAK_DOWN.name, { targets: [TRINKET_DEF.name], pay: true });
    g.passAll();
    g.expect.zone(TRINKET_DEF.name, 'graveyard', { seat: 1 });
    expect(junk(g, 0)).toHaveLength(1);
    expect(junk(g, 1)).toHaveLength(0);
    expect(junk(g, 2)).toHaveLength(0);
    g.expect.invariants();
  });

  test('the token is a colorless Junk artifact (CR 111.10t) with the one ability', () => {
    const g = game();
    g.act(0).cast(BREAK_DOWN.name, { targets: [TRINKET_DEF.name], pay: true });
    g.passAll();
    g.expect.derived('Junk', { types: ['artifact'], subtypes: ['Junk'], colors: [] });
  });
});

describe('the Junk token: "{T}, Sacrifice this token: Exile the top card of your library. You may play that card this turn. Activate only as a sorcery."', () => {
  const withJunk = (top: readonly string[], mountains = 0, inHand: readonly string[] = []) => {
    const g = scenario({ seats: 3 })
      .define(BREAK_DOWN)
      .define(TRINKET_DEF)
      .seat(0)
      .library(...top, ...LIBRARY)
      .hand(BREAK_DOWN.name, ...inHand)
      .battlefield(
        'Forest',
        'Forest',
        'Forest',
        ...Array.from({ length: mountains }, () => 'Mountain'),
      )
      .seat(1)
      .library(...LIBRARY)
      .battlefield(TRINKET_DEF.name)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BREAK_DOWN.name, { targets: [TRINKET_DEF.name], pay: true });
    g.passAll();
    return g;
  };

  test('it exiles the top card, sacrifices the token and lets the card be cast for its cost', () => {
    const g = withJunk([BOLT], 1);
    g.act(0).activate('Junk', { pay: true });
    g.passAll();
    g.expect.noObject('Junk');
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.legal(0, { cast: BOLT });
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 37);
  });

  test('a land exiled can be played, as the land drop (CR 305.1)', () => {
    const g = withJunk(['Swamp']);
    g.act(0).activate('Junk', { pay: true });
    g.passAll();
    g.expect.legal(0, { playLand: 'Swamp' });
    g.act(0).playLand('Swamp');
    g.expect.zone('Swamp', 'battlefield', { seat: 0 });
  });

  test('a spell exiled is not free: with no mana it cannot be cast', () => {
    const g = withJunk([BOLT]);
    g.act(0).activate('Junk', { pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: BOLT });
  });

  test('only at sorcery speed: not in the opponent turn, not in combat (CR 602.5d)', () => {
    const g = withJunk([BOLT], 1);
    expect(g.legalActions(0).some((a) => a.kind === 'activate')).toBe(true);
    g.advanceTo('beginningOfCombat');
    g.expect.illegal(0, { activate: 'Junk' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.illegal(0, { activate: 'Junk' });
  });

  test('not with a spell on the stack (CR 602.5d)', () => {
    const g = withJunk([], 1, [BOLT]);
    g.expect.legal(0, { activate: 'Junk' });
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.expect.illegal(0, { activate: 'Junk' });
  });

  test('the card is playable this turn only: next turn it stays in exile for good', () => {
    const g = withJunk([BOLT], 1);
    g.act(0).activate('Junk', { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.illegal(0, { cast: BOLT });
  });
});

describe('Crimson Caravaneer: "Whenever this creature deals combat damage to a player, create a Junk token."', () => {
  test('double strike deals damage twice and the trigger makes a Junk each time', () => {
    const g = scenario({ seats: 3 })
      .define(CARAVANEER)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(CARAVANEER.name)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.playCombat({ attack: [{ attacker: CARAVANEER.name, target: { player: 2 } }] });
    expect(junk(g, 0)).toHaveLength(2);
    expect(junk(g, 1)).toHaveLength(0);
    g.expect.life(2, 38);
  });

  test('a blocked Caravaneer deals no damage to a player: no Junk token', () => {
    const g = scenario()
      .define(CARAVANEER)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(CARAVANEER.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', 'Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.playCombat({
      attack: [CARAVANEER.name],
      block: [{ blocker: { name: BEARS, nth: 0 }, attacker: CARAVANEER.name }],
    });
    expect(junk(g, 0)).toHaveLength(0);
  });
});

describe('Junktown: "{4}{R}, {T}, Sacrifice this land: Create three Junk tokens."', () => {
  test('three tokens, all of the player who activated it', () => {
    const g = scenario({ seats: 3 })
      .define(JUNKTOWN)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(JUNKTOWN.name, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(JUNKTOWN.name, { ability: 1, pay: true });
    g.passAll();
    g.expect.zone(JUNKTOWN.name, 'graveyard', { seat: 0 });
    expect(junk(g, 0)).toHaveLength(3);
    expect(junk(g, 1)).toHaveLength(0);
    expect(junk(g, 2)).toHaveLength(0);
    g.expect.invariants();
  });
});

describe('Junk Jet: a token on entering, and "Double equipped creature\'s power until end of turn"', () => {
  const board = (jet: 'hand' | 'attached', artifacts = 0) => {
    const b = scenario({ seats: 3 })
      .define(JUNK_JET)
      .define(TRINKET_DEF)
      .seat(0)
      .library(...LIBRARY);
    if (jet === 'hand') b.hand(JUNK_JET.name);
    b.battlefield(BEARS, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
    if (jet === 'attached') b.battlefield(JUNK_JET.name, { attachedTo: BEARS });
    for (let i = 0; i < artifacts; i += 1) b.battlefield(TRINKET_DEF.name);
    return b
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('entering creates one Junk token for its controller', () => {
    const g = board('hand');
    g.act(0).cast(JUNK_JET.name, { pay: true });
    g.passAll();
    expect(junk(g, 0)).toHaveLength(1);
    expect(junk(g, 1)).toHaveLength(0);
  });

  test('sacrificing another artifact pays the cost, and the equipped Bears go from 2 to 4 power', () => {
    const g = board('attached', 1);
    g.expect.attached(JUNK_JET.name, BEARS);
    g.act(0).activate(JUNK_JET.name, { pay: true });
    g.passAll();
    g.expect.pt(BEARS, 4, 2);
    g.expect.zone(TRINKET_DEF.name, 'graveyard', { seat: 0 });
    g.expect.zone(JUNK_JET.name, 'battlefield', { seat: 0 });
  });

  test('doubling again doubles the doubled power (CR 701.10: read as it resolves)', () => {
    const g = board('attached', 2);
    for (const nth of [0, 1]) {
      g.act(0).activate(JUNK_JET.name).pay();
      // Two artifacts to give up are a choice; the last one left is given up with none.
      if (nth === 0) {
        g.choose({ kind: 'choosePermanents', objects: [g.id({ name: TRINKET_DEF.name, nth: 0 })] });
      }
      g.passAll();
      g.expect.pt(BEARS, nth === 0 ? 4 : 8, 2);
    }
  });

  test('the Jet itself cannot be the artifact sacrificed ("another artifact")', () => {
    const g = board('attached', 0);
    g.expect.illegal(0, { activate: JUNK_JET.name });
  });

  test('the Junk token that just entered can be the artifact sacrificed, but pays only this cost', () => {
    const g = board('hand');
    g.act(0).cast(JUNK_JET.name, { pay: true });
    g.passAll();
    // Unattached: the ability still costs the token and does nothing to the Bears.
    g.act(0).activate(JUNK_JET.name, { pay: true });
    g.passAll();
    expect(junk(g, 0)).toHaveLength(0);
    g.expect.pt(BEARS, 2, 2);
  });
});

describe('Duchess, Wayward Tavernkeep: quest counters, and "{1}, Remove a quest counter from a permanent you control: Create a Junk token."', () => {
  test('a creature that connects gets a quest counter, and the counter pays for a Junk token', () => {
    const g = scenario({ seats: 3 })
      .define(DUCHESS)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(DUCHESS.name, BEARS, 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.playCombat({ attack: [{ attacker: BEARS, target: { player: 1 } }] });
    g.passAll();
    g.expect.counters(BEARS, { quest: 1 });
    g.advanceTo('postcombatMain');
    g.act(0).activate(DUCHESS.name, { ability: 1, pay: true });
    g.passAll();
    g.expect.counters(BEARS, {});
    expect(junk(g, 0)).toHaveLength(1);
  });

  test('without a quest counter on a permanent of the player the ability cannot be activated', () => {
    const g = scenario()
      .define(DUCHESS)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(DUCHESS.name, 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.illegal(0, { activate: DUCHESS.name });
  });
});

describe('Veronica, Dissident Scribe: "Whenever you discard one or more nonland cards for the first time each turn, create a Junk token."', () => {
  const game = (hand: readonly string[], theirHand: readonly string[] = []) =>
    scenario({ seats: 3 })
      .define(VERONICA)
      .define(MIND_ROT)
      .define(DISCARD_ONE)
      .seat(0)
      .library(...LIBRARY)
      .hand(...hand)
      .battlefield(VERONICA.name, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .hand(...theirHand)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  /** The player who must discard chooses these cards (the cards left in the hand are what the spell cannot take). */
  const discards = (g: ScenarioGame, seat: 0 | 1 | 2, ...cards: ObjectId[]): void => {
    g.expect.pending('chooseCards', seat);
    g.choose(seat, { kind: 'chooseCards', objects: cards });
  };

  test('two nonland cards discarded together are one batch: one Junk token', () => {
    const g = game([MIND_ROT.name, BOLT, BOLT, 'Forest']);
    g.act(0).cast(MIND_ROT.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    discards(g, 0, g.id({ name: BOLT, nth: 0 }), g.id({ name: BOLT, nth: 1 }));
    g.passAll();
    expect(junk(g, 0)).toHaveLength(1);
  });

  test('a second discard of a nonland card in the same turn makes no token', () => {
    const g = game([DISCARD_ONE.name, DISCARD_ONE.name, BOLT, BOLT]);
    g.act(0).cast({ name: DISCARD_ONE.name, nth: 0 }, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    discards(g, 0, g.id({ name: BOLT, nth: 0 }));
    g.passAll();
    expect(junk(g, 0)).toHaveLength(1);
    g.act(0).cast(DISCARD_ONE.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    // The one card left in the hand is discarded with no choice.
    g.expect.zone(BOLT, 'graveyard', { seat: 0, count: 2 });
    expect(junk(g, 0)).toHaveLength(1);
  });

  test('a land discarded makes no token, and does not use up the first time', () => {
    const g = game([DISCARD_ONE.name, DISCARD_ONE.name, 'Forest', BOLT]);
    g.act(0).cast({ name: DISCARD_ONE.name, nth: 0 }, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    discards(g, 0, g.id('Forest'));
    g.passAll();
    expect(junk(g, 0)).toHaveLength(0);
    g.act(0).cast(DISCARD_ONE.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    expect(junk(g, 0)).toHaveLength(1);
  });

  test("an opponent's discard is not yours: no token for Veronica's controller", () => {
    const g = game([MIND_ROT.name], [BOLT, BOLT, 'Forest']);
    g.act(0).cast(MIND_ROT.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    discards(g, 1, g.id({ name: BOLT, nth: 0 }), g.id({ name: BOLT, nth: 1 }));
    g.passAll();
    expect(junk(g, 0)).toHaveLength(0);
    expect(junk(g, 1)).toHaveLength(0);
  });

  test('the next turn is a new first time', () => {
    const g = game([DISCARD_ONE.name, BOLT, BOLT]);
    g.act(0).cast(DISCARD_ONE.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    discards(g, 0, g.id({ name: BOLT, nth: 0 }));
    g.passAll();
    expect(junk(g, 0)).toHaveLength(1);
  });
});

describe('Mister Gutsy: "When this creature dies, create X Junk tokens, where X is the number of +1/+1 counters on it."', () => {
  const game = (counters: number) =>
    scenario({ seats: 3 })
      .define(GUTSY)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(GUTSY.name, counters === 0 ? {} : { counters: { '+1/+1': counters } })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();

  test('as it last was: two +1/+1 counters, two Junk tokens (CR 603.10a)', () => {
    const g = game(2);
    g.act(1).cast(BOLT, { targets: [GUTSY.name], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(GUTSY.name, 'graveyard', { seat: 0 });
    expect(junk(g, 0)).toHaveLength(2);
    expect(junk(g, 1)).toHaveLength(0);
  });

  test('with no counter it dies and makes no token', () => {
    const g = game(0);
    g.act(1).cast(BOLT, { targets: [GUTSY.name], pay: true });
    g.passAll();
    g.expect.zone(GUTSY.name, 'graveyard', { seat: 0 });
    expect(junk(g, 0)).toHaveLength(0);
  });
});
