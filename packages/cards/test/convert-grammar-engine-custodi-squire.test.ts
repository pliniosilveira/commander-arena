// Custodi Squire (deck support issue 178; CR 701.38a, 701.38b, 404.1, 400.7): the REAL Oracle text of the golden corpus goes through the grammar with no override and is played in an
// engine scenario with 3 and 4 seats. "Starting with you, each player votes for an artifact, creature, or enchantment card in your graveyard. Return each card with the most votes or tied
// for most votes to your hand." The other cards are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const SQUIRE = real('Custodi Squire');
const FILLER = Array.from({ length: 12 }, () => 'Plains');
type Game = ReturnType<ReturnType<typeof scenario>['build']>;

function table(seats: 3 | 4): Game {
  let b = scenario({ seats }).define(SQUIRE);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b.seat(seat).library(...FILLER);
    if (seat === 0) {
      b = b
        .hand(SQUIRE.name)
        .battlefield('Plains', { count: 5 })
        .graveyard('Sol Ring', 'Grizzly Bears', 'Island');
    }
    if (seat === 1) b = b.graveyard('Llanowar Elves');
  }
  return b.at('precombatMain', { active: 0 }).build();
}

function optionOf(g: Game, name: string): string {
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption') throw new Error('no vote pending');
  const c = d.vote?.choices?.find((x) => x.kind === 'object' && x.name === name);
  if (c?.kind !== 'object') throw new Error(`no choice for ${name}`);
  return `object:${c.object}`;
}

const vote = (g: Game, seat: number, name: string) => g.act(seat).chooseOption(optionOf(g, name));

describe('Custodi Squire', () => {
  test('is valid', () => expect(validateCard(SQUIRE)).toEqual([]));

  test('offers the artifact and creature cards of your graveyard only (3 seats)', () => {
    const g = table(3);
    g.act(0).cast(SQUIRE.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('no vote pending');
    const names = (d.vote?.choices ?? []).flatMap((c) => (c.kind === 'object' ? [c.name] : []));
    expect(names.sort()).toEqual(['Grizzly Bears', 'Sol Ring']);
  });

  test('returns the card with the most votes to your hand (3 seats)', () => {
    const g = table(3);
    g.act(0).cast(SQUIRE.name, { pay: true });
    g.passAll();
    vote(g, 0, 'Sol Ring');
    vote(g, 1, 'Grizzly Bears');
    vote(g, 2, 'Sol Ring');
    g.expect.zone('Sol Ring', 'hand', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('returns every card tied for the most votes (4 seats)', () => {
    const g = table(4);
    g.act(0).cast(SQUIRE.name, { pay: true });
    g.passAll();
    vote(g, 0, 'Sol Ring');
    vote(g, 1, 'Grizzly Bears');
    vote(g, 2, 'Sol Ring');
    vote(g, 3, 'Grizzly Bears');
    g.expect.zone('Sol Ring', 'hand', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
  });
});
