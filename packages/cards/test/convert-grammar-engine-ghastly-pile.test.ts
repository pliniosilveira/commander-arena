// Faceless Menace deck, group G: the REAL Oracle text of Ghastly Conscription goes through the grammar with no override and is played through applyAction, so the nodes the parser writes
// are what the engine runs. Pins: CR 406.3 (exiled face down), 701.24 (shuffle), 701.40a (manifest), 701.40e (one at a time), 110.2a (controlled by the player who manifests), 115.1.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly, spellCard } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FILLER = Array.from({ length: 6 }, () => 'Plains');
const conscription = real('Ghastly Conscription');

const start = (seats: 2 | 3 = 2) => {
  const b = scenario({ seats })
    .define(conscription)
    .seat(0)
    .hand(conscription.name)
    .battlefield('Swamp', { count: 7 })
    .library(...FILLER)
    .seat(1)
    .graveyard('Grizzly Bears', { label: 'bears' })
    .graveyard('Llanowar Elves', { label: 'elves' })
    .graveyard('Lightning Bolt', { label: 'bolt' })
    .library(...FILLER);
  return (
    seats === 3
      ? b
          .seat(2)
          .graveyard('Serra Angel', { label: 'angel' })
          .library(...FILLER)
      : b
  )
    .at('precombatMain', { active: 0 })
    .build();
};

describe('Ghastly Conscription', () => {
  test('the card is valid and supported', () => {
    expect(validateCard(conscription)).toEqual([]);
  });

  test("the creature cards of the target player's graveyard come back face down under the caster", () => {
    const g = start();
    g.act(0).cast(conscription.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    const down = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.faceDown?.by === 'manifest',
    );
    expect(down).toHaveLength(2);
    for (const o of down) {
      expect(o.controller).toBe(0);
      expect(o.owner).toBe(1);
    }
    expect(g.object('bolt').zone).toBe('graveyard');
    expect(g.state.exile).toEqual([]);
    g.expect.invariants();
  });

  test('three players: only the target graveyard is emptied; with no creature card nothing happens', () => {
    const g = start(3);
    g.act(0).cast(conscription.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.object('angel').zone).toBe('graveyard');
    const none = start();
    none.act(0).cast(conscription.name, { targets: [{ player: 0 }], pay: true });
    none.passAll();
    expect(Object.values(none.state.objects).filter((o) => o.faceDown !== undefined)).toEqual([]);
  });
});

describe('effect.exile-manifest-pile', () => {
  const text = (rest: string) =>
    `Exile all creature cards from target player's graveyard${rest} (To manifest a card, put it onto the battlefield face down as a 2/2 creature. Turn it face up any time for its mana cost if it's a creature card.)`;
  const status = (rest: string) =>
    parseOnly(spellCard('Pile Probe', text(rest), { type: 'Sorcery', manaCost: '{5}{B}{B}' }))
      .support.status;

  test('the whole instruction is read; a pile that is face up, or not shuffled, is not', () => {
    expect(status(' in a face-down pile, shuffle that pile, then manifest those cards.')).toBe(
      'supported',
    );
    expect(status(' in a face-up pile, shuffle that pile, then manifest those cards.')).toBe(
      'unsupported',
    );
    expect(status(' in a face-down pile, then manifest those cards.')).toBe('unsupported');
  });
});
