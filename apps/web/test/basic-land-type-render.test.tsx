/** "As this land enters, choose a basic land type" (CR 305.6): the dialog offers the five types as buttons. */
import type { ChooseOptionDecision, GameView } from '@commander-arena/engine';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { OptionDialog } from '../src/ui/decisions/OptionDialog';

const decision = {
  id: 'd1',
  kind: 'chooseOption',
  seat: 0,
  purpose: 'basicLandType',
  options: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'],
  source: 'o1',
  sourceName: 'SYNTHETIC Gate',
  sourceOracleText: '',
} as unknown as ChooseOptionDecision;

test('the dialog names the question and offers each basic land type', () => {
  const html = renderToStaticMarkup(
    <OptionDialog d={decision} view={{} as GameView} act={() => {}} />,
  );
  expect(html).toContain('aria-label="Choose a basic land type"');
  expect(html).toContain('As SYNTHETIC Gate enters, choose a basic land type.');
  for (const type of decision.options) expect(html).toContain(`data-option="${type}"`);
});
