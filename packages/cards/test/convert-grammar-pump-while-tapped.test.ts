// Family "{2}, {T}: Target creature gets +0/+3 for as long as ~ remains tapped." (Endoskeleton, Ashnod's Battle Gear, Zelyon Sword, Spirit Shield, Tawnos's Weaponry, Flowstone Armor).
// A SYNTHETIC artifact carries the real wording. Pins CR 611.2b (the effect ends, for good, as the permanent untaps) and CR 613.4c.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const SHIELD = parsed(
  'SYNTHETIC Shield',
  'Artifact',
  '{2}, {T}: Target creature gets +0/+3 for as long as ~ remains tapped.',
  { manaCost: '{3}' },
);
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const toughnessOf = (g: ReturnType<typeof build>) =>
  getView(g.state, 0).battlefield.find((o) => o.name === 'Grizzly Bears')?.toughness;

function build() {
  return scenario()
    .define(SHIELD)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(SHIELD.name)
    .battlefield('Grizzly Bears', { label: 'bear' })
    .battlefield('Plains', 'Plains')
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('target creature gets +0/+3 for as long as ~ remains tapped', () => {
  test('nearby wordings stay unread', () => {
    for (const text of [
      '{2}, {T}: Target creature gets +0/+3 for as long as ~ remains untapped.',
      '{2}, {T}: Target creature gets +0/+3 for as long as it remains tapped.',
    ]) {
      const card = syntheticCard({
        name: 'SYNTHETIC X',
        typeLine: 'Artifact',
        manaCost: '{3}',
        oracleText: text,
      });
      expect(parseOnly(card).support.status, text).not.toBe('supported');
    }
  });

  test('the creature is bigger while the artifact stays tapped, and smaller once it untaps', () => {
    const g = build();
    expect(toughnessOf(g)).toBe(2);
    g.act(0).activate(SHIELD.name, { targets: ['bear'], pay: true });
    g.passAll();
    expect(toughnessOf(g)).toBe(5);
    // The opponent's turn: the artifact is still tapped, so the creature keeps the bonus past the end of the turn it was given in.
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(toughnessOf(g)).toBe(5);
    // Its controller's untap step untaps the artifact: the bonus is gone.
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(toughnessOf(g)).toBe(2);
  });
});
