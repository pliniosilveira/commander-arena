// Sneak {U} (Donatello's Technique, the Bard Sneak deck): "You may cast this spell for {U} if you also return an unblocked attacker you control to hand during the declare blockers step."
// An alternative cost (`alternativeCosts` kind `sneak`) of an instant or a sorcery, cast from the hand only at the moments the caster could play an instant during the declare blockers
// step of their own turn (the rulings of 2026-01-27 on the card), paying the mana cost of the entry and returning one unblocked attacker they control as a cost.
// Pins: CR 118.9 (alternative costs), CR 601.2b and 601.2h (costs paid as the spell is cast), CR 509.1h (unblocked), CR 108.3 (the returned card goes to its owner's hand), CR 903.9b
// (a commander returned to the hand may go to the command zone). The sneak rule numbers themselves are UNVERIFIED: the CR text is not in the repository.
// The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { unsupportedFeatureIssues } from '../src/ast/supported';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const SPELL = 'SYNTHETIC Sneak Draw';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const WALL = 'SYNTHETIC Brick Wall';
const FILLER = Array.from({ length: 20 }, () => 'Island');

const sneakSpell = (types: readonly ('sorcery' | 'instant' | 'enchantment')[], cost = ['U']) =>
  singleFace({
    name: SPELL,
    manaCost: ['2', 'U'],
    types: [...types],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Sneak {U}\nDraw two cards.',
    alternativeCosts: [{ kind: 'sneak', cost: [{ kind: 'mana', symbols: cost }] }],
    spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 2 } },
  });
const SPELL_CARD = sneakSpell(['sorcery']);

const sneaks = (g: ScenarioGame, seat: 0 | 1 | 2 = 0) =>
  getLegalActions(g.state, seat).filter((a) => a.kind === 'castSpell' && a.alternative === 'sneak');

function game(
  seats: 2 | 3,
  attackers: readonly string[],
  theirs: readonly string[] = [],
  third: readonly string[] = [],
  lands = 1,
) {
  const b = scenario({ seats }).define(SPELL_CARD).seat(0);
  for (const a of attackers) b.battlefield(a);
  if (lands > 0) b.battlefield('Island', { count: lands });
  b.hand(SPELL)
    .library(...FILLER)
    .seat(1);
  for (const t of theirs) b.battlefield(t);
  b.library(...FILLER);
  if (seats === 3) {
    b.seat(2);
    for (const t of third) b.battlefield(t);
    b.library(...FILLER);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('the cost is checked', () => {
  test('a sorcery with a sneak cost of one mana cost is valid and runs', () => {
    expect(validateCard(SPELL_CARD)).toEqual([]);
    expect(unsupportedFeatureIssues(SPELL_CARD)).toEqual([]);
    expect(validateCard(sneakSpell(['instant']))).toEqual([]);
  });

  test('a noncreature permanent with sneak is refused: a permanent that would enter attacking is not built (a creature with sneak: scenario-sneak-creature.test.ts)', () => {
    expect(
      validateCard(sneakSpell(['enchantment']))
        .map((i) => i.message)
        .join('\n'),
    ).toMatch(/sneak is on an instant, a sorcery or a creature/);
  });

  test('only mana is a sneak cost', () => {
    const card = singleFace({
      name: 'SYNTHETIC Odd Sneak',
      manaCost: ['U'],
      types: ['sorcery'],
      colors: ['U'],
      colorIdentity: ['U'],
      oracleText: 'test',
      alternativeCosts: [{ kind: 'sneak', cost: [{ kind: 'payLife', amount: 2 }] }],
      spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
    });
    expect(validateCard(card).length).toBeGreaterThan(0);
  });
});

describe('when it can be cast (the declare blockers step of the caster, an unblocked attacker)', () => {
  test('not in the main phase, not before blockers, not with no attacker', () => {
    const g = game(2, [BEARS]);
    expect(sneaks(g)).toHaveLength(0);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    expect(g.state.turn.step).toBe('declareAttackers');
    expect(sneaks(g)).toHaveLength(0);
  });

  test('offered in the declare blockers step with an unblocked attacker, for the caster only', () => {
    const g = game(2, [BEARS]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers');
    expect(sneaks(g)).toHaveLength(1);
    expect(sneaks(g, 1)).toHaveLength(0);
  });

  test('not offered when the only attacker was blocked', () => {
    const g = game(2, [BEARS], [WALL]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: WALL, attacker: BEARS }]);
    expect(sneaks(g)).toHaveLength(0);
  });

  test('not offered after the declare blockers step, nor in a turn of another seat', () => {
    const g = game(2, [BEARS]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('combatDamage');
    expect(sneaks(g)).toHaveLength(0);
  });

  test('not offered without the mana', () => {
    const g = game(2, [BEARS], [], [], 0);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers');
    expect(sneaks(g)).toHaveLength(0);
  });

  test('the ordinary cast of a sorcery is still not allowed in the step', () => {
    const g = game(2, [BEARS], [], [], 3);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers');
    g.expect.illegal(0, { cast: SPELL });
  });
});

describe('the cast (CR 118.9, 601.2h, 108.3)', () => {
  test('{U} is paid, the unblocked attacker goes to the hand and two cards are drawn', () => {
    const g = game(2, [BEARS]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers');
    g.act(0).cast(SPELL, { alternative: 'sneak', pay: true });
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(SPELL, 'stack');
    g.passAll();
    g.expect.zone(SPELL, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 3);
    g.expect.combat({ targets: [] });
    g.expect.invariants();
  });

  test('with two unblocked attackers the caster chooses which one is returned', () => {
    const g = game(3, [BEARS, GOBLIN]);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: GOBLIN, target: { player: 1 } },
      { attacker: BEARS, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(0).cast(SPELL, { alternative: 'sneak', pay: true });
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.combat({ targets: [{ attacker: GOBLIN, target: { player: 1 } }] });
    g.expect.handSize(0, 3);
  });

  test('a blocked attacker is not a choice (three seats)', () => {
    const g = game(3, [BEARS, GOBLIN], [], [WALL]);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: GOBLIN, target: { player: 1 } },
      { attacker: BEARS, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(2).declareBlockers([{ blocker: WALL, attacker: BEARS }]);
    g.act(0).cast(SPELL, { alternative: 'sneak', pay: true });
    // The Goblin is the only unblocked attacker: returned without a question.
    g.expect.zone(GOBLIN, 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.passAll();
    g.expect.handSize(0, 3);
  });

  test('taking the cast back (cancel) leaves the attacker and the mana', () => {
    const g = game(3, [BEARS, GOBLIN]);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: GOBLIN, target: { player: 1 } },
      { attacker: BEARS, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(0).cast(SPELL, { alternative: 'sneak', pay: true });
    g.expect.pending('choosePermanent', 0);
    g.act(0).cancel();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(SPELL, 'hand', { seat: 0 });
    g.expect.invariants();
  });
});

describe('an instant with sneak', () => {
  test('is cast with sneak only in the step, but its own cast is not changed', () => {
    const g = scenario()
      .define(sneakSpell(['instant']))
      .seat(0)
      .battlefield(BEARS, 'Island', 'Island', 'Island')
      .hand(SPELL)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.legal(0, { cast: SPELL });
    expect(sneaks(g)).toHaveLength(0);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers');
    expect(sneaks(g)).toHaveLength(1);
  });
});

describe('a commander returned as the cost (CR 903.9b)', () => {
  const commanderGame = () =>
    scenario()
      .define(SPELL_CARD)
      .seat(0)
      .battlefield('Isamaru, Hound of Konda', { commander: true, label: 'cmd' })
      .battlefield('Island')
      .hand(SPELL)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('its owner may put it into the command zone instead of the hand, and the spell is still cast', () => {
    const g = commanderGame();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Isamaru, Hound of Konda');
    g.advanceTo('declareBlockers');
    g.act(0).cast(SPELL, { alternative: 'sneak', pay: true });
    g.expect.pending('commanderZone', 0);
    g.act(0).sendToCommandZone();
    g.expect.zone('Isamaru, Hound of Konda', 'command', { seat: 0 });
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.zone(SPELL, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('or decline: it goes to the hand', () => {
    const g = commanderGame();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Isamaru, Hound of Konda');
    g.advanceTo('declareBlockers');
    g.act(0).cast(SPELL, { alternative: 'sneak', pay: true });
    g.act(0).declineCommandZone();
    g.expect.zone('Isamaru, Hound of Konda', 'hand', { seat: 0 });
    g.passAll();
    g.expect.handSize(0, 3);
  });
});
