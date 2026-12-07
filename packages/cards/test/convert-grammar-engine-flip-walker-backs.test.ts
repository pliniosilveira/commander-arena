// The planeswalker back faces of Jace, Vryn's Prodigy and Nissa, Vastwood Seer (the REAL Oracle text of the corpus's golden.jsonl): the abilities of the back face read through the
// grammar with no override, and the same lines as SYNTHETIC planeswalkers (the front faces' own "exile ~, then return him transformed" is another gap) are played through applyAction
// with four seats. Pins: CR 306.5 and 606 (loyalty abilities), CR 500.1 and 611.2a ("until your next turn"), CR 601.2 and 614.1a (casting from the graveyard, exile instead), CR 701.20a
// (reveal), CR 205.1b, 611.2a and 613.4b (becoming a creature with no duration). CR numbers unchecked: the CR text was not available when this was written.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly, spellCard } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The abilities of the back face of a real card that the grammar could not read (the front face of these cards is another gap). */
function unreadBack(name: string): readonly string[] {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  return imported.support.unparsed.filter((u) => u.face === 1).map((u) => u.text);
}

const BOLT = 'Lightning Bolt'; // {R}, 3 damage to any target
const BEARS = 'Grizzly Bears'; // 2/2
const FILL = Array.from({ length: 8 }, () => 'Swamp');

describe('the real back faces read', () => {
  test.each([
    "Jace, Vryn's Prodigy // Jace, Telepath Unbound",
    'Nissa, Vastwood Seer // Nissa, Sage Animist',
  ])('%s: no ability of the back face is left unread', (name) => {
    expect(unreadBack(name)).toEqual([]);
  });
});

describe('a permission with no "you may" is not a choice', () => {
  test('"Cast target instant card from your graveyard this turn." of a spell is not run', () => {
    const imported = parseOnly(
      spellCard('SYNTHETIC Forced Cast', 'Cast target instant card from your graveyard this turn.'),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('Jace, Telepath Unbound (the abilities of the real back face)', () => {
  const jace = parsed(
    'SYNTHETIC Telepath',
    'Legendary Planeswalker — Jace',
    [
      '+1: Up to one target creature gets -2/-0 until your next turn.',
      '−3: You may cast target instant or sorcery card from your graveyard this turn. If that spell would be put into your graveyard, exile it instead.',
    ].join('\n'),
    { loyalty: '5' },
  );
  const walker = jace.name;

  const board = () =>
    scenario({ seats: 4 })
      .define(jace)
      .seat(0)
      .library(...FILL)
      .battlefield(walker, { counters: { loyalty: 5 } })
      .battlefield('Mountain', { count: 2 })
      .graveyard(BOLT)
      .seat(1)
      .library(...FILL)
      .battlefield(BEARS)
      .seat(2)
      .library(...FILL)
      .seat(3)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 5 })
      .build();

  test('is valid', () => {
    expect(validateCard(jace)).toEqual([]);
  });

  test('+1: the creature gets -2/-0 through the other three turns and has it back as the next turn of the controller begins', () => {
    const g = board();
    g.act(0).activate(walker, { ability: 0, targets: [BEARS] });
    g.passAll();
    g.expect.counters(walker, { loyalty: 6 });
    g.expect.pt(BEARS, 0, 2);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(BEARS, 0, 2);
    g.advanceTo('upkeep', { turn: 8 });
    g.expect.pt(BEARS, 0, 2);
    g.advanceTo('upkeep', { turn: 9 });
    g.expect.pt(BEARS, 2, 2);
  });

  test('+1: up to one target, so it may have none', () => {
    const g = board();
    g.act(0).activate(walker, { ability: 0, targets: [] });
    g.passAll();
    g.expect.counters(walker, { loyalty: 6 });
    g.expect.pt(BEARS, 2, 2);
  });

  test('-3: the instant is cast from the graveyard this turn, paid for, and exiled instead of going back', () => {
    const g = board();
    g.act(0).activate(walker, { ability: 1, targets: [BOLT] });
    g.passAll();
    g.expect.counters(walker, { loyalty: 2 });
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.zone(BOLT, 'exile');
    g.expect.noObject(BOLT, { zone: 'graveyard' });
    g.expect.invariants();
  });

  test('-3: the permission ends with the turn', () => {
    const g = board();
    g.act(0).activate(walker, { ability: 1, targets: [BOLT] });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    expect(g.act(0).try.cast(BOLT).ok).toBe(false);
  });
});

describe('Nissa, Sage Animist (the abilities of the real back face)', () => {
  const nissa = parsed(
    'SYNTHETIC Animist',
    'Legendary Planeswalker — Nissa',
    [
      "+1: Reveal the top card of your library. If it's a land card, put it onto the battlefield. Otherwise, put it into your hand.",
      "−7: Untap up to six target lands. They become 6/6 Elemental creatures. They're still lands.",
    ].join('\n'),
    { loyalty: '7' },
  );
  const walker = nissa.name;

  const board = (top: string) =>
    scenario({ seats: 4 })
      .define(nissa)
      .seat(0)
      .library(top, ...FILL)
      .battlefield(walker, { counters: { loyalty: 7 } })
      .battlefield('Forest', { tapped: true })
      .battlefield('Island', { tapped: true })
      .seat(1)
      .library(...FILL)
      .battlefield('Mountain', { label: 'theirs' })
      .seat(2)
      .library(...FILL)
      .seat(3)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 5 })
      .build();

  test('is valid', () => {
    expect(validateCard(nissa)).toEqual([]);
  });

  test('+1: a land on top goes onto the battlefield', () => {
    const g = board('Plains');
    g.act(0).activate(walker, { ability: 0 });
    g.passAll();
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    g.expect.counters(walker, { loyalty: 8 });
    g.expect.invariants();
  });

  test('+1: a card that is not a land goes into the hand', () => {
    const g = board(BEARS);
    g.act(0).activate(walker, { ability: 0 });
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('-7: the lands untap and are 6/6 Elemental creatures that are still lands, for good', () => {
    const g = board('Plains');
    const island = { name: 'Island', zone: 'battlefield', seat: 0 } as const;
    g.act(0).activate(walker, { ability: 1, targets: ['Forest', island] });
    g.passAll();
    g.expect.tapped('Forest', false);
    g.expect.tapped(island, false);
    g.expect.derived('Forest', { types: ['land', 'creature'], subtypes: ['Forest', 'Elemental'] });
    g.expect.pt('Forest', 6, 6);
    g.expect.pt(island, 6, 6);
    g.advanceTo('upkeep', { turn: 9 });
    g.expect.pt('Forest', 6, 6);
    g.expect.derived('Forest', { types: ['land', 'creature'] });
    g.expect.derived('theirs', { types: ['land'] });
    g.expect.invariants();
  });
});
