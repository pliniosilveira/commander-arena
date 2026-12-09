// The Raining Cats and Dogs deck (issue 147), group 1: the REAL Oracle text of Brimaz, King of Oreskos and Nacatl War-Pride (the corpus's golden.jsonl, taken from the issue) goes through the
// grammar as a card with no override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Pins:
// CR 508.4 (a token put onto the battlefield attacking is never declared, so nothing triggers), CR 506.3e and 509.1g (a token put onto the battlefield blocking), CR 509.3b ("blocks a
// creature" triggers once for each creature blocked), CR 509.1c ("must be blocked by exactly one creature if able": a requirement obeyed as far as the rules allow) and CR 603.7c (a
// delayed ability about the tokens one ability made).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 10 }, () => 'Island');

const brimaz = real('Brimaz, King of Oreskos');
const nacatl = real('Nacatl War-Pride');

type Game = ReturnType<ReturnType<typeof scenario>['build']>;

const catSoldiers = (g: Game, seat: number) =>
  g.find({ name: 'Cat Soldier', zone: 'battlefield', seat }).filter((o) => o.token !== null);

/** Seat 0 attacks; `mine` and `theirs` are the creatures of seat 0 and seat 1. */
function attackGame(mine: readonly string[], theirs: readonly string[] = [], active = 0) {
  return scenario()
    .define(brimaz)
    .define(nacatl)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(...mine.filter((n) => n !== ''))
    .seat(1)
    .library(...LIBRARY)
    .battlefield(...theirs)
    .at('precombatMain', { active })
    .build();
}

describe('the cards are valid', () => {
  test('Brimaz and Nacatl War-Pride', () => {
    expect(validateCard(brimaz)).toEqual([]);
    expect(validateCard(nacatl)).toEqual([]);
  });
});

describe('Brimaz, King of Oreskos', () => {
  test('attacks: a token with vigilance that is attacking, untapped, never declared (CR 508.4)', () => {
    const g = attackGame([brimaz.name]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(brimaz.name);
    g.passAll();
    const [token] = catSoldiers(g, 0);
    expect(catSoldiers(g, 0)).toHaveLength(1);
    expect(token?.tapped).toBe(false);
    g.expect.derived(token?.id as string, { keywords: ['vigilance'] });
    const attackers = g.state.combat?.attackers.map((a) => a.object) ?? [];
    expect(attackers).toContain(token?.id);
    expect(attackers).toHaveLength(2);
    g.expect.invariants();
    g.advanceTo('combatDamage');
    g.expect.life(1, 40 - 4);
  });

  test('blocks a creature: a token that is blocking that same creature (CR 509.3b, 506.3e)', () => {
    const g = attackGame([brimaz.name], [BEARS], 1);
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS);
    g.advanceTo('declareBlockers');
    g.act(0).declareBlockers([{ blocker: brimaz.name, attacker: BEARS }]);
    g.passAll();
    const [token] = catSoldiers(g, 0);
    expect(catSoldiers(g, 0)).toHaveLength(1);
    const bears = g.id(BEARS);
    expect(g.state.combat?.blocks.filter((b) => b.attacker === bears)).toHaveLength(2);
    expect(
      g.state.combat?.blocks.some((b) => b.blocker === token?.id && b.attacker === bears),
    ).toBe(true);
    // The token was never declared as a blocker, so it does not make Brimaz trigger again (CR 509.3a, 509.3b): one token only.
    g.expect.invariants();
    g.advanceTo('combatDamage');
    g.act(1).defaultDamage();
    g.expect.life(0, 40);
  });

  test('blocks nothing: no trigger, no token', () => {
    const g = attackGame([brimaz.name], [BEARS], 1);
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS);
    g.advanceTo('declareBlockers');
    g.act(0).noBlocks();
    g.passAll();
    expect(catSoldiers(g, 0)).toHaveLength(0);
  });
});

describe('Nacatl War-Pride', () => {
  test('attacks: a tapped and attacking copy for each creature the defending player controls, exiled at the end step', () => {
    const g = attackGame([nacatl.name], [BEARS, SPIDER]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(nacatl.name);
    g.passAll();
    const all = g.find({ name: nacatl.name, zone: 'battlefield', seat: 0 });
    const copies = all.filter((o) => o.token !== null);
    expect(copies).toHaveLength(2);
    const attacking = g.state.combat?.attackers.map((a) => a.object) ?? [];
    for (const copy of copies) {
      expect(copy.tapped).toBe(true);
      expect(attacking).toContain(copy.id);
    }
    // They entered attacking, so they were never declared: no copy of the trigger (CR 508.4), nothing more than the two.
    expect(attacking).toHaveLength(3);
    g.expect.invariants();
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([
      { blocker: BEARS, attacker: copies[0]?.id as string },
      { blocker: SPIDER, attacker: copies[1]?.id as string },
    ]);
    g.advanceTo('end');
    g.passAll();
    expect(g.find({ name: nacatl.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    expect(
      g.find({ name: nacatl.name, zone: 'exile' }).filter((o) => o.token !== null),
    ).toHaveLength(0);
  });

  test('a defending player with no creatures gets no copies', () => {
    const g = attackGame([nacatl.name]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(nacatl.name);
    g.passAll();
    expect(g.find({ name: nacatl.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  describe('must be blocked by exactly one creature if able (CR 509.1c)', () => {
    // The defender has two creatures, so the attack trigger makes two copies, which have the same requirement: the three attackers want one blocker each, and two blockers can obey two.
    const blockGame = () => {
      const g = attackGame([nacatl.name], [BEARS, SPIDER]);
      g.advanceTo('declareAttackers');
      g.act(0).attack(nacatl.name);
      g.passAll();
      g.advanceTo('declareBlockers');
      const all = g.find({ name: nacatl.name, zone: 'battlefield', seat: 0 });
      const nac = all.find((o) => o.token === null)?.id as string;
      const [copy] = all.filter((o) => o.token !== null).map((o) => o.id);
      return { g, nac, copy: copy as string };
    };

    test('the decision says it: it must be blocked, by at most one creature', () => {
      const { g, nac } = blockGame();
      const d = g.state.pending;
      if (d?.kind !== 'declareBlockers') throw new Error('expected the declaration of blockers');
      expect(d.attackers.find((a) => a.attacker === nac)).toMatchObject({
        mustBeBlocked: true,
        mustBeBlockedByExactlyOne: true,
        maxBlockers: 1,
      });
    });

    test('two blockers on one of them are refused: one each obeys more requirements', () => {
      const { g, nac } = blockGame();
      const result = g.act(1).try.declareBlockers([
        { blocker: BEARS, attacker: nac },
        { blocker: SPIDER, attacker: nac },
      ]);
      expect(result.ok).toBe(false);
    });

    test('no block is refused while creatures could block', () => {
      const { g } = blockGame();
      expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    });

    test('one blocker each is legal', () => {
      const { g, nac, copy } = blockGame();
      g.act(1).declareBlockers([
        { blocker: BEARS, attacker: nac },
        { blocker: SPIDER, attacker: copy },
      ]);
      g.expect.invariants();
    });
  });

  test('with one defending creature and the copy, it cannot be blocked twice and the rest is free (CR 509.1c)', () => {
    const g = attackGame([nacatl.name], [BEARS]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(nacatl.name);
    g.passAll();
    g.advanceTo('declareBlockers');
    const all = g.find({ name: nacatl.name, zone: 'battlefield', seat: 0 });
    // One copy and the original, one blocker: either one is blocked, never none.
    expect(all).toHaveLength(2);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    g.act(1).declareBlockers([{ blocker: BEARS, attacker: all[0]?.id as string }]);
    g.expect.invariants();
  });
});
