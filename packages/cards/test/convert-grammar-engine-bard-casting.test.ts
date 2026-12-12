// Casting restrictions and plotting by an effect (the Bard deck): the Oracle text of Silence ("Your opponents can't cast spells this turn."), Deafening Silence ("Each player can't cast more
// than one noncreature spell each turn.") and Jace Reawakened (the first line, two +1 abilities and the -6) is read by the grammar with no override and run through `applyAction` with the
// scenario DSL. The cards are built here from that text under SYNTHETIC names (the text is real Oracle text, the names and ids are not), so the test does not depend on the golden corpus.
import { type CardDefinition, getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { ImportedCard, StoredFace } from '../src/index';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const parse = (
  name: string,
  typeLine: string,
  text: string,
  extra: Partial<Pick<StoredFace, 'manaCost' | 'loyalty' | 'colors'>> = {},
): ImportedCard =>
  parseOnly(syntheticCard({ name, typeLine, oracleText: text.replaceAll('~', name), ...extra }));

const supported = (imported: ImportedCard): CardDefinition => {
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.reasons).toEqual([]);
  expect(imported.support.status).toBe('supported');
  expect(validateCard(imported.definition)).toEqual([]);
  return imported.definition;
};

const SILENCE = supported(
  parse('SYNTHETIC Silence', 'Instant', "Your opponents can't cast spells this turn.", {
    manaCost: '{W}',
    colors: ['W'],
  }),
);
const DEAFENING = supported(
  parse(
    'SYNTHETIC Deafening Silence',
    'Enchantment',
    "Each player can't cast more than one noncreature spell each turn.",
    { manaCost: '{W}', colors: ['W'] },
  ),
);
const JACE = supported(
  parse(
    'SYNTHETIC Jace Reawakened',
    'Legendary Planeswalker — Jace',
    [
      "You can't cast ~ during your first, second, or third turns of the game.",
      '+1: Draw a card, then discard a card.',
      '+1: You may exile a nonland card with mana value 3 or less from your hand. If you do, it becomes plotted.',
      '−6: Until end of turn, whenever you cast a spell, copy it. You may choose new targets for the copy.',
    ].join('\n'),
    { manaCost: '{U}{U}', loyalty: '3', colors: ['U'] },
  ),
);

const FILLER = Array.from({ length: 12 }, () => 'Island');
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';

describe('Jace Reawakened reads as one static and three loyalty abilities', () => {
  test('the abilities, in order of the text', () => {
    const abilities = JACE.faces[0]?.abilities ?? [];
    expect(abilities.map((a) => a.kind)).toEqual(['static', 'activated', 'activated', 'activated']);
  });
});

describe('Silence: "Your opponents can\'t cast spells this turn."', () => {
  const start = () =>
    scenario({ seats: 3 })
      .define(SILENCE)
      .seat(0)
      .battlefield('Plains')
      .hand(SILENCE.name)
      .library(...FILLER)
      .seat(1)
      .battlefield('Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .library(...FILLER)
      .seat(2)
      .battlefield('Mountain')
      .hand(BOLT)
      .library(...FILLER)
      .build();

  test('until end of turn every opponent can not cast a spell, in any seat count (CR 101.2)', () => {
    const g = start();
    g.act(0).cast(SILENCE.name, { pay: true });
    g.passAll();
    // Back to seat 0 with an empty stack: the opponents have priority only when it is passed, but their legal actions are what is read.
    g.pass(0);
    expect(getLegalActions(g.state, 1).some((a) => a.kind === 'castSpell')).toBe(false);
    g.pass(1);
    expect(getLegalActions(g.state, 2).some((a) => a.kind === 'castSpell')).toBe(false);
  });

  test('the controller is not stopped, and a spell cast before it resolves is unaffected', () => {
    const g = scenario({ seats: 3 })
      .define(SILENCE)
      .seat(0)
      .battlefield('Plains', 'Mountain')
      .hand(SILENCE.name, BOLT)
      .library(...FILLER)
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .build();
    g.act(0).cast(SILENCE.name, { pay: true });
    g.passAll();
    g.expect.legal(0, { cast: BOLT });
  });

  test('the next turn the opponents cast spells again', () => {
    const g = start();
    g.act(0).cast(SILENCE.name, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.legal(1, { cast: `${BOLT}[0]` });
  });
});

describe('Deafening Silence: one noncreature spell for each player each turn', () => {
  test('the first noncreature spell is cast, the second is not, a creature spell always is', () => {
    const g = scenario()
      .define(DEAFENING)
      .seat(0)
      .battlefield(DEAFENING.name, 'Mountain', 'Mountain', 'Forest', 'Forest')
      .hand(BOLT, BOLT, BEARS)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: BOLT });
    g.expect.legal(0, { cast: BEARS });
  });

  test('the spell that makes it count: casting the enchantment is the noncreature spell of the turn', () => {
    const g = scenario()
      .define(DEAFENING)
      .seat(0)
      .battlefield('Plains', 'Mountain', 'Mountain')
      .hand(DEAFENING.name, BOLT)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast(DEAFENING.name, { pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: BOLT });
  });
});

describe('Jace Reawakened', () => {
  const WALKER = JACE.name;
  const start = (hand: readonly string[]) =>
    scenario()
      .define(JACE)
      .seat(0)
      .battlefield(WALKER, 'Island', 'Island', 'Mountain', 'Mountain')
      .hand(...hand)
      .library(...FILLER)
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 5 })
      .build();

  test('+1: a nonland card with mana value 3 or less is exiled from the hand and becomes plotted', () => {
    const g = start([BEARS, 'Serra Angel', 'Forest']);
    g.act(0).activate(WALKER, { ability: 2 });
    g.passAll();
    // Only nonland cards with mana value 3 or less are offered.
    g.expect.pending('chooseCards', 0);
    const d = g.state.pending;
    const offered = d?.kind === 'chooseCards' ? d.legal : [];
    expect(offered).toEqual([g.id(BEARS)]);
    g.act(0).chooseCards(BEARS);
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    expect(g.object({ name: BEARS, zone: 'exile', seat: 0 }).plottedTurn).toBe(g.state.turn.number);
    // CR 702.170d: not in the turn it became plotted.
    const freeNow = getLegalActions(g.state, 0).filter(
      (a) => a.kind === 'castSpell' && a.alternative === 'free',
    );
    expect(freeNow).toEqual([]);
  });

  test("the plotted card is cast for free in the owner's main phase of a later turn", () => {
    const g = start([BEARS]);
    g.act(0).activate(WALKER, { ability: 2 });
    g.passAll();
    g.act(0).chooseCards(BEARS);
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(0).cast(BEARS, { alternative: 'free' });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('declining the offer exiles nothing and plots nothing', () => {
    const g = start([BEARS]);
    g.act(0).activate(WALKER, { ability: 2 });
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('with no card of the kind in the hand nothing happens', () => {
    const g = start(['Serra Angel', 'Forest']);
    g.act(0).activate(WALKER, { ability: 2 });
    g.passAll();
    g.passAll();
    g.expect.zone('Serra Angel', 'hand', { seat: 0 });
    g.expect.zone('Forest', 'hand', { seat: 0 });
  });

  test('-6: until end of turn each spell its controller casts is copied, and the copy may have new targets', () => {
    const g = scenario()
      .define(JACE)
      .seat(0)
      .battlefield(WALKER, { counters: { loyalty: 6 } })
      .battlefield('Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 5 })
      .build();
    g.act(0).activate(WALKER, { ability: 3 });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 1 }], pay: true });
    // The delayed ability triggers on the cast and copies the spell.
    g.passAll();
    // The copy is put onto the stack and its controller may choose new targets for it (CR 707.10c): this one aims at the controller.
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 0 });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(0, 37);
  });

  test('-6: the copy is not cast, so a second spell is copied once and the copy does not copy itself', () => {
    const g = scenario()
      .define(JACE)
      .seat(0)
      .battlefield(WALKER, { counters: { loyalty: 6 } })
      .battlefield('Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 5 })
      .build();
    g.act(0).activate(WALKER, { ability: 3 });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 34);
    g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 28);
  });
});
