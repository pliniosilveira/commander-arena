// "Add two mana of any one color. Until end of turn, you don't lose this mana as steps and phases end." (Branch of Vitu-Ghazi's effect; CR 106.4, 500.5, 514.2): the color is chosen as the
// effect resolves and the mana added stays in the pool until the turn ends. The text is read through the grammar as a spell's effect and played through applyAction.
import { type CardDefinition, syntheticCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { readAll } from './parser-p5-helpers';

const TEXT =
  "Add two mana of any one color. Until end of turn, you don't lose this mana as steps and phases end.";

function card(text: string, name: string): CardDefinition {
  const base = syntheticCard('SYNTHETIC Fork Rite');
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  const spell = readAll(text, 'sorcery').spell;
  if (spell === undefined) throw new Error('no spell');
  return { ...base, name, faces: [{ ...face, name, manaCost: ['G'], spell }] };
}

const build = (c: CardDefinition) =>
  scenario()
    .define(c)
    .seat(0)
    .library('Island', 'Island', 'Island')
    .hand(c.name)
    .battlefield('Forest')
    .seat(1)
    .library('Island', 'Island', 'Island')
    .at('precombatMain', { active: 0 })
    .build();

describe('two mana of any one color that stays (CR 106.4, 500.5)', () => {
  const rite = card(TEXT, 'SYNTHETIC Lasting Mana');

  test('the text is a choice of the five colors, each adding two mana of that color that stays', () => {
    const effect = readAll(TEXT, 'sorcery').spell?.effect;
    expect(effect?.kind).toBe('chooseOne');
    if (effect?.kind !== 'chooseOne') return;
    expect(effect.options).toHaveLength(5);
    expect(effect.options[0]?.effect).toEqual({
      kind: 'addMana',
      mana: { kind: 'fixed', mana: ['W', 'W'], staysUntilEndOfTurn: true },
    });
  });

  test('without the sentence the mana is not kept', () => {
    const effect = readAll('Add two mana of any one color.', 'sorcery').spell?.effect;
    expect(JSON.stringify(effect)).not.toContain('staysUntilEndOfTurn');
  });

  test('the player picks the color; the two mana stay through steps and phases and empty at the end of the turn', () => {
    const g = build(rite);
    g.act(0).cast({ name: rite.name, zone: 'hand', seat: 0 }, { pay: true });
    g.passAll();
    g.act(0).chooseOption('{R}');
    const pool = () => g.state.seats[0]?.manaPool.map((m) => m.color);
    expect(pool()).toEqual(['R', 'R']);
    g.advanceTo('beginningOfCombat');
    expect(pool()).toEqual(['R', 'R']);
    g.advanceTo('endOfCombat');
    expect(pool()).toEqual(['R', 'R']);
    g.advanceTo('postcombatMain');
    expect(pool()).toEqual(['R', 'R']);
    g.advanceTo('end');
    expect(pool()).toEqual(['R', 'R']);
    g.advanceTo('upkeep');
    expect(g.state.seats[0]?.manaPool).toEqual([]);
    g.expect.invariants();
  });
});
