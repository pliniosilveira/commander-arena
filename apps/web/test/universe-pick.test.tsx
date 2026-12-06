/**
 * #784: when a player can be chosen (a target, the player an attack goes to), a click on a mat where
 * there is no card chooses that player, your own mat included ("Target player draws a card").
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { Universe } from '../src/ui/board/Universe';
import { type Interaction, InteractionProvider, NO_INTERACTION } from '../src/ui/interaction';

const mats = [
  { seat: 0, tone: 'me', active: true, col: 1, row: 2, content: null },
  { seat: 1, tone: 'opp1', active: false, col: 1, row: 1, content: null },
] as const;

const matClasses = (ix: Interaction, seat: number): string => {
  const html = renderToStaticMarkup(
    <InteractionProvider value={ix}>
      <Universe mats={mats} cols={1} mySeat={0} />
    </InteractionProvider>,
  );
  const found = new RegExp(`class="([^"]*)"[^>]*data-mat-seat="${seat}"`).exec(html);
  if (found?.[1] === undefined) throw new Error(`no mat for seat ${seat}`);
  return found[1];
};

describe('a click on a mat chooses its player', () => {
  const ix: Interaction = {
    ...NO_INTERACTION,
    clickableSeats: new Set([0, 1]),
    selectedSeats: new Set([0]),
  };

  test('your own mat can be chosen, and shows it is', () => {
    expect(matClasses(ix, 0)).toMatch(/\bis-pickable\b/);
    expect(matClasses(ix, 0)).toMatch(/\bis-picked\b/);
  });

  test('an opponent mat still can', () => {
    expect(matClasses(ix, 1)).toMatch(/\bis-pickable\b/);
    expect(matClasses(ix, 1)).not.toMatch(/\bis-picked\b/);
  });

  test('without a choice to make, no mat is pickable', () => {
    expect(matClasses(NO_INTERACTION, 0)).not.toMatch(/\bis-pickable\b/);
  });
});
