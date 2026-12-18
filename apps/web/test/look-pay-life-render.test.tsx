/**
 * "Look at the top five cards of your library. For each card, put that card into your graveyard unless you pay 2 life. Then put the rest into your hand." (CR 119.4, 701.20e) drawn: the
 * question lists the cards looked at and says what each one kept costs and where the others go. The card is the SYNTHETIC `SYNTHETIC Life Bargain` of the engine's fixtures.
 */
import { getView, syntheticCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';

import { CardPickerPanel } from '../src/ui/decisions/CardPickerPanel';
import { initialUi } from '../src/ui/decisions/ui-state';
import { StoreProvider } from '../src/ui/store-context';

const BARGAIN = 'SYNTHETIC Life Bargain';

function render(): string {
  const g = scenario()
    .define(syntheticCard(BARGAIN))
    .seat(0)
    .hand(BARGAIN)
    .battlefield('Swamp', 'Swamp', 'Swamp')
    .library('Grizzly Bears', 'Serra Angel', 'Sol Ring', 'Island', 'Giant Spider', 'Plains')
    .seat(1)
    .library('Island', 'Island')
    .at('precombatMain')
    .build();
  g.act(0).cast(BARGAIN, { pay: true });
  g.passAll();
  const view = getView(g.state, 0);
  const d = view.pending;
  if (d?.kind !== 'chooseCards') throw new Error('no chooseCards decision');
  const state = { snapshot: { lookedCards: [] } };
  const store = {
    subscribe: () => () => undefined,
    getState: () => state,
    getInitialState: () => state,
  } as never;
  return renderToStaticMarkup(
    <StoreProvider store={store}>
      <CardPickerPanel decision={d} view={view} ui={initialUi(d)} update={() => {}} />
    </StoreProvider>,
  );
}

describe('a look whose cards are paid for with life', () => {
  test('the panel names the price of each card kept and where the others go', () => {
    const html = render();
    expect(html).toContain('paying 2 life for each');
    expect(html).toContain('the rest go into your graveyard');
    expect(html).not.toContain('to reveal and put into your hand');
    expect(html).toContain('Only you see these cards.');
    expect(html).toContain('Serra Angel');
  });
});
