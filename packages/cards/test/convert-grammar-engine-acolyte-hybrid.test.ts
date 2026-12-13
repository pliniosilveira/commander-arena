// Acolyte Hybrid: the REAL card of the golden corpus, read through the grammar only and played through applyAction. "Whenever ~ attacks, destroy up to one target artifact. If an
// artifact is destroyed this way, its controller draws a card." (CR 701.8, 608.2c, 603.2). Rulings: an indestructible artifact is not destroyed and nobody draws; one that is destroyed
// but put into another zone still draws. Built for several seats: the artifact may be any player's.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly, spellCard } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const HYBRID = real('Acolyte Hybrid');
const IDOL = parsed('Test Idol', 'Artifact', 'Indestructible');
const RING = 'Sol Ring';

function game(artifactOwner: 0 | 1 | 2, artifact: string) {
  const b = scenario({ seats: 3 }).define(HYBRID).define(IDOL);
  const seat = (n: 0 | 1 | 2) => {
    const s = b.seat(n);
    if (n === 0) s.battlefield(HYBRID.name);
    if (n === artifactOwner) s.battlefield(artifact);
    s.library('Forest', 'Forest', 'Forest');
    return s;
  };
  seat(0);
  seat(1);
  seat(2);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Acolyte Hybrid', () => {
  test('destroys an opponent’s artifact and that player draws a card', () => {
    const g = game(2, RING);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: HYBRID.name, target: { player: 1 } }]);
    g.act(0).chooseTargets(RING);
    g.passAll();
    g.expect.zone(RING, 'graveyard');
    g.expect.handSize(2, 1);
    g.expect.handSize(0, 0);
  });

  test('an artifact of its own controller: that controller draws', () => {
    const g = game(0, RING);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: HYBRID.name, target: { player: 1 } }]);
    g.act(0).chooseTargets(RING);
    g.passAll();
    g.expect.zone(RING, 'graveyard');
    g.expect.handSize(0, 1);
  });

  test('an indestructible artifact is not destroyed, so nobody draws', () => {
    const g = game(1, IDOL.name);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: HYBRID.name, target: { player: 1 } }]);
    g.act(0).chooseTargets(IDOL.name);
    g.passAll();
    g.expect.zone(IDOL.name, 'battlefield');
    g.expect.handSize(1, 0);
  });

  test('up to one: with no artifact to choose the trigger does nothing', () => {
    const g = scenario()
      .define(HYBRID)
      .seat(0)
      .battlefield(HYBRID.name)
      .seat(1)
      .library('Forest', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: HYBRID.name, target: { player: 1 } }]);
    g.passAll();
    g.expect.handSize(1, 0);
  });

  test('"an artifact is destroyed this way" is refused when the destroy names another kind (never guessed)', () => {
    for (const text of [
      'Destroy target creature. If an artifact is destroyed this way, you draw a card.',
      'Destroy target permanent. If an artifact is destroyed this way, you draw a card.',
    ]) {
      expect(parseOnly(spellCard('Probe Spell', text, { type: 'Sorcery' })).support.status).toBe(
        'unsupported',
      );
    }
  });
});
