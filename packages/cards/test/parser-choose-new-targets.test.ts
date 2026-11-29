// "You may choose new targets for any number of other spells and/or abilities." (Boltbender's effect; CR 115.7d): read as the engine's `chooseNewTargets`, and the engine runs it.
import { type CardDefinition, syntheticCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const TEXT = 'You may choose new targets for any number of other spells and/or abilities.';

describe('the effect of Boltbender', () => {
  test('the real line is read as chooseNewTargets', () => {
    expect(readAll(TEXT, 'instant').spell).toEqual({ effect: { kind: 'chooseNewTargets' } });
  });

  test('not read: only spells, a target spell, another wording', () => {
    for (const text of [
      'You may choose new targets for any number of other spells.',
      'You may choose new targets for target spell.',
      'You may choose new targets for any number of spells and/or abilities.',
    ]) {
      expect(read(text, 'instant').unparsed.length, text).toBeGreaterThan(0);
    }
  });

  test('played: a spell read from the text redirects a Lightning Bolt in a three-seat game', () => {
    const base = syntheticCard('SYNTHETIC Fork Rite');
    const face = base.faces[0];
    const spell = readAll(TEXT, 'instant').spell;
    if (face === undefined || spell === undefined) throw new Error('no face or spell');
    const card: CardDefinition = {
      ...base,
      name: 'SYNTHETIC Read Redirect',
      faces: [
        { ...face, name: 'SYNTHETIC Read Redirect', manaCost: ['U'], types: ['instant'], spell },
      ],
    };
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .library('Island', 'Island')
      .hand('Lightning Bolt', card.name)
      .battlefield('Mountain')
      .battlefield('Island')
      .seat(1)
      .library('Island', 'Island')
      .seat(2)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(card.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.life(1, 40);
    g.expect.invariants();
  });
});
