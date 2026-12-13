// Gisa and Geralf + Rooftop Storm (Gisa and Geralf deck support): the REAL Oracle text of the golden corpus goes through the grammar with no override and is played through applyAction.
// "Once during each of your turns, you may cast a Zombie creature spell from your graveyard." (CR 601.2a, 113.6) and "You may pay {0} rather than pay the mana cost for Zombie creature
// spells you cast." (CR 118.9, 601.2b, 613.1f): the alternative cost applies to a spell cast from the graveyard with that permission too, once during the turn. The Zombie is SYNTHETIC.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const GISA = real('Gisa and Geralf');
const STORM = real('Rooftop Storm');
const ZOMBIE = parsed('SYNTHETIC Grave Zombie', 'Creature — Zombie', '', {
  manaCost: '{4}{B}',
  power: '2',
  toughness: '2',
});

const OTHER = parsed('SYNTHETIC Other Zombie', 'Creature — Zombie', '', {
  manaCost: '{4}{B}',
  power: '2',
  toughness: '2',
});

const game = () =>
  scenario()
    .define(GISA)
    .define(STORM)
    .define(ZOMBIE)
    .define(OTHER)
    .seat(0)
    .library('Island', 'Island', 'Island', 'Island', 'Island')
    .battlefield(GISA.name, STORM.name)
    .graveyard(ZOMBIE.name, OTHER.name)
    .seat(1)
    .library('Island', 'Island', 'Island', 'Island')
    .at('precombatMain', { active: 0, turn: 1 })
    .build();

test('one Zombie is cast from the graveyard for {0}, then the once-a-turn permission is used up', () => {
  const g = game();
  g.act(0).cast(ZOMBIE.name, { alternative: 'energyGrant' });
  g.passAll();
  g.expect.zone(ZOMBIE.name, 'battlefield', { seat: 0 });
  g.expect.illegal(0, { cast: OTHER.name, alternative: 'energyGrant' });
  g.expect.invariants();
});
