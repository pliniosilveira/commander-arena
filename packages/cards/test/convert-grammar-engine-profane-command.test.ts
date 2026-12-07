// Issue 156 (Profane Command): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override and is played through applyAction on a four-seat
// table. Pins: CR 107.3a and 601.2b (X is announced before modes' targets, and the X of the spell is every X of its text), CR 700.2 (two modes), CR 202.3 (mana value X or less of a
// card in a graveyard), CR 608.2b (a target that is no longer legal is skipped).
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

/** A card of the golden corpus with its text replaced, imported through the grammar. */
function withText(name: string, text: string) {
  const card = GOLDEN.find((c) => c.name === name);
  const [face] = card?.faces ?? [];
  if (card === undefined || face === undefined) throw new Error(`${name} is not in the corpus`);
  return importCard(
    fromGoldenCard({ ...card, faces: [{ ...face, oracleText: text }] }),
    undefined,
    NO_OVERRIDES,
  );
}

const BEARS = 'Grizzly Bears'; // mana value 2
const SPIDER = 'Giant Spider'; // mana value 4
const ELVES = 'Llanowar Elves'; // mana value 1

describe('Profane Command', () => {
  const command = real('Profane Command');
  const NAME = command.name;

  const table = (graveyard: readonly string[]) =>
    scenario({ seats: 4 })
      .define(command)
      .seat(0)
      .hand(NAME)
      .battlefield('Swamp', { count: 6 })
      .graveyard(...graveyard)
      .seat(1)
      .battlefield(ELVES)
      .seat(2)
      .battlefield('Serra Angel')
      .seat(3)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is valid and its graveyard target reads the X of the spell', () => {
    expect(validateCard(command)).toEqual([]);
    expect(JSON.stringify(command)).toContain('"manaValueAtMost":{"kind":"x"}');
  });

  test('target player loses X life and the creature card with mana value X or less returns under your control', () => {
    const g = table([BEARS, SPIDER]);
    g.act(0).cast(NAME, { x: 3, modes: [0, 1], targets: [{ player: 2 }, BEARS], pay: true });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.life(1, 40);
    g.expect.life(3, 40);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a creature card with a mana value above X is no target: the values of X offered leave one, and X at the mana value is enough', () => {
    const g = table([SPIDER]);
    g.act(0).cast(NAME, { modes: [0, 1] });
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', seat: 0 });
    expect(g.act(0).try.action({ kind: 'chooseX', value: 3 }).ok).toBe(false);
    g.act(0).chooseX(4);
    g.act(0).chooseTargets({ player: 1 }, SPIDER);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.life(1, 36);
    g.expect.invariants();
  });

  test('target creature gets -X/-X and up to X creatures gain fear, both with the X announced', () => {
    const g = table([]);
    g.act(0).cast(NAME, { x: 2, modes: [2, 3], targets: [ELVES, 'Serra Angel'], pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.derived('Serra Angel', { keywords: ['flying', 'vigilance', 'fear'] });
    g.expect.pt('Serra Angel', 4, 4);
    g.expect.invariants();
  });
});

describe('X of a graveyard target outside a spell or activated ability is not read (SYNTHETIC)', () => {
  test('a triggered ability announces no X', () => {
    const imported = withText(
      'Scythe Specter',
      'Whenever this creature attacks, return target creature card with mana value X or less from your graveyard to the battlefield.',
    );
    expect(imported.support.status).not.toBe('supported');
  });
});
