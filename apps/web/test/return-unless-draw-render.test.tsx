/**
 * The question of "return that creature unless its controller has you draw a card" drawn (Decoy Gambit, CR 101.4, 608.2d), from real engine views built with the scenario DSL and the
 * SYNTHETIC Decoy Trick: three seats, so the second opponent sees the choice of the first. The creatures are real fixtures.
 */
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { ReturnUnlessDrawDialog } from '../src/ui/decisions/ReturnUnlessDrawDialog';

const GAMBIT = 'SYNTHETIC Decoy Trick';

function asked() {
  const g = scenario({ seats: 3 })
    .seat(0)
    .hand(GAMBIT)
    .battlefield('Island', 'Island', 'Island')
    .seat(1)
    .battlefield('Serra Angel')
    .seat(2)
    .battlefield('Giant Spider')
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(GAMBIT).targets(['Serra Angel', 'Giant Spider']).pay();
  g.passAll();
  return g;
}

describe('the modal of the opponent whose creature is returned', () => {
  test('names the creature, the player who draws and one button for each answer', () => {
    const g = asked();
    const view = getView(g.state, 1);
    const d = view.pending;
    if (d?.kind !== 'chooseOption') throw new Error('no chooseOption decision');
    const html = renderToStaticMarkup(<ReturnUnlessDrawDialog d={d} view={view} act={() => {}} />);
    expect(html).toContain(
      'Serra Angel returns to its owner’s hand unless you have Opponent 1 draw a card.',
    );
    expect(html).toContain('data-option="draw"');
    expect(html).toContain('data-option="return"');
    expect(html).toContain('Return Serra Angel');
  });

  test('the second opponent is told what the first chose', () => {
    const g = asked();
    g.act(1).chooseOption('draw');
    const view = getView(g.state, 2);
    const d = view.pending;
    if (d?.kind !== 'chooseOption') throw new Error('no chooseOption decision');
    const html = renderToStaticMarkup(<ReturnUnlessDrawDialog d={d} view={view} act={() => {}} />);
    expect(html).toContain('Giant Spider returns to its owner’s hand');
    expect(html).toContain('Opponent 2 had Opponent 1 draw a card.');
  });
});
