// The Graveyard Overdrive deck (issue 116), Coram, the Undertaker: the REAL Oracle text of the golden corpus (taken from the issue) goes through the grammar and is played through
// applyAction. "During each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from libraries this turn." (CR 601.2a, 305.1,
// 404.1, 400.7, 604.1): one land and one spell in the controller's turn (each a slot of its own), from the graveyard of any player, only a card put there from a library this turn (a
// discard is not that), the land play being the turn's land drop. Rulings of the card (Scryfall, 2024-06-07): "You pay all costs and follow all timing rules for lands played and spells
// cast this way", "If you play a land or cast a spell from a graveyard using another permission, it won't stop you from using Coram's permission to do the same thing later in the
// turn", and a new Coram in the same turn has its own permission. The other cards are real basic cards of the engine's fixtures or SYNTHETIC.
import { readFileSync } from 'node:fs';
import { getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const card = GOLDEN.find((c) => c.name === 'Coram, the Undertaker');
if (card === undefined) throw new Error('Coram, the Undertaker is not in the golden corpus');
const CORAM = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);

const MILL_EACH = parsed('SYNTHETIC Mill Each', 'Sorcery', 'Each player mills two cards.', {
  manaCost: '{1}',
});
const DISCARD_HAND = parsed('SYNTHETIC Discard Hand', 'Sorcery', 'Discard your hand.', {
  manaCost: '{1}',
});
const FILLER = Array.from({ length: 30 }, () => 'Island');

const base = () =>
  scenario({ seats: 3 }).define(CORAM.definition).define(MILL_EACH).define(DISCARD_HAND);

/** The plays from a graveyard the seat is offered, as "kind:name". */
function offers(g: { state: Parameters<typeof getLegalActions>[0] }, seat: 0 | 1 | 2 = 0) {
  return getLegalActions(g.state, seat)
    .flatMap((a) => {
      if (a.kind !== 'castSpell' && a.kind !== 'playLand') return [];
      const obj = g.state.objects[a.object];
      if (obj === undefined || obj.zone !== 'graveyard' || obj.card === null) return [];
      const def = g.state.cards[obj.card]?.definition;
      return [`${a.kind}:${def === undefined ? '?' : g.state.definitions[def]?.name}`];
    })
    .sort();
}

describe('Coram, the Undertaker: play a land and cast a spell from the cards put into graveyards from libraries', () => {
  test('it is supported', () => {
    expect(CORAM.support.unparsed).toEqual([]);
    expect(CORAM.support.status).toBe('supported');
  });

  test('its text is the permission of the engine, in one ability', () => {
    expect(CORAM.definition.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'playFromGraveyardsPutFromLibraries' },
    });
  });

  const milled = () =>
    base()
      .seat(0)
      .hand(MILL_EACH.name)
      .battlefield(CORAM.definition.name)
      .battlefield('Forest', { count: 6 })
      .library('Forest', 'Grizzly Bears', ...FILLER)
      .seat(1)
      .library('Giant Spider', 'Mountain', ...FILLER)
      .seat(2)
      .library('Forest', 'Plains', ...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('nothing is offered before a card was put into a graveyard from a library', () => {
    const g = base()
      .seat(0)
      .battlefield(CORAM.definition.name)
      .graveyard('Forest', 'Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .graveyard('Giant Spider')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(offers(g)).toEqual([]);
  });

  test('the cards milled from the libraries of every player are offered, whoever owns them (3 seats)', () => {
    const g = milled();
    g.act(0).cast(MILL_EACH.name, { pay: true });
    g.passAll();
    const found = offers(g);
    expect(found).toContain('castSpell:Giant Spider');
    expect(found).toContain('castSpell:Grizzly Bears');
    expect(found).toContain('playLand:Mountain');
    expect(found).toContain('playLand:Plains');
    expect(found.filter((x) => x === 'playLand:Forest')).toHaveLength(2);
  });

  test('a spell is cast from the graveyard of an opponent and goes onto the battlefield under the caster', () => {
    const g = milled();
    g.act(0).cast(MILL_EACH.name, { pay: true });
    g.passAll();
    g.act(0).cast({ name: 'Giant Spider', zone: 'graveyard', seat: 1 }, { pay: true });
    g.passAll();
    g.expect.zone('Giant Spider', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a land is played from the graveyard of an opponent, uses the land drop and the other land is no longer offered', () => {
    const g = milled();
    g.act(0).cast(MILL_EACH.name, { pay: true });
    g.passAll();
    g.act(0).playLand({ name: 'Mountain', zone: 'graveyard', seat: 1 });
    g.expect.zone('Mountain', 'battlefield', { seat: 0 });
    // One land a turn: the permission, and the land drop, are used.
    expect(offers(g).filter((x) => x.startsWith('playLand'))).toEqual([]);
    // The spell is still free.
    expect(offers(g)).toContain('castSpell:Grizzly Bears');
    g.expect.invariants();
  });

  test('one spell a turn: after the first the other is no longer offered', () => {
    const g = milled();
    g.act(0).cast(MILL_EACH.name, { pay: true });
    g.passAll();
    g.act(0).cast({ name: 'Grizzly Bears', zone: 'graveyard', seat: 0 }, { pay: true });
    g.passAll();
    expect(offers(g).filter((x) => x.startsWith('castSpell'))).toEqual([]);
    // The land is a slot of its own.
    expect(offers(g)).toContain('playLand:Mountain');
  });

  test('a land played from the hand takes the land drop, so no land is offered from the graveyards (CR 305.2)', () => {
    const g = base()
      .seat(0)
      .hand(MILL_EACH.name, 'Forest')
      .battlefield(CORAM.definition.name)
      .battlefield('Forest', { count: 6 })
      .library('Forest', 'Grizzly Bears', ...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MILL_EACH.name, { pay: true });
    g.passAll();
    expect(offers(g)).toContain('playLand:Forest');
    g.act(0).playLand({ name: 'Forest', zone: 'hand' });
    expect(offers(g).filter((x) => x.startsWith('playLand'))).toEqual([]);
  });

  test('a card discarded to the graveyard is not offered', () => {
    const g = base()
      .seat(0)
      .hand(DISCARD_HAND.name, 'Forest', 'Grizzly Bears')
      .battlefield(CORAM.definition.name)
      .battlefield('Forest', { count: 6 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(DISCARD_HAND.name, { pay: true });
    g.passAll();
    expect(offers(g)).toEqual([]);
  });

  test('only in your own turn: another player gets nothing from Coram of seat 0', () => {
    const g = milled();
    g.act(0).cast(MILL_EACH.name, { pay: true });
    g.passAll();
    expect(offers(g, 1)).toEqual([]);
    expect(offers(g, 2)).toEqual([]);
  });

  test('the permission ends with the turn: later the card is no longer one put there this turn', () => {
    const g = milled();
    g.act(0).cast(MILL_EACH.name, { pay: true });
    g.passAll();
    expect(offers(g).length).toBeGreaterThan(0);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(offers(g, 0)).toEqual([]);
    expect(offers(g, 1)).toEqual([]);
  });
});
