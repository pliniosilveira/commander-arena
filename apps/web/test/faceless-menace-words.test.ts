/**
 * The web side of the Faceless Menace S-class cards as pure models, no DOM: the log lines of control of a spell that changed hands (Sudden Substitution, CR 701.12b) and of a permanent
 * turned face up as a copy (Vesuvan Shapeshifter, CR 708.11), and the question of what a permanent copies as it is turned face up (`choosePermanent`, purpose `turnUpCopy`): its prompt,
 * its title, its badge and the answer of Confirm with nothing chosen.
 */
import type { ChoosePermanentDecision, ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { describeEvent } from '../src/game/describe';
import { angelsBadge, angelsPermanentPrompt } from '../src/ui/decisions/permanents-angels';
import {
  entersCopyPrompt,
  entersCopyTitle,
  isEntersCopy,
  isTurnUpCopy,
} from '../src/ui/decisions/permanents-dragons';
import { lookupIndexFor } from './decisions-helpers';

const lki = (name: string) => ({ characteristics: { name } });
const state = {
  objects: {},
  cards: {},
  seats: [],
  lki: { o1: lki('Shapeshifter'), o2: lki('Serra Angel'), o3: lki('Lightning Bolt') },
  pending: null,
} as never;

describe('the log', () => {
  test('a spell that changed hands says who gained control of it', () => {
    const gained = describeEvent(
      { kind: 'spellControlChanged', object: 'o3', from: 1, to: 0 } as never,
      state,
      state,
      0,
    );
    expect(gained).toMatchObject({
      text: 'You gain control of Lightning Bolt.',
      rule: 'CR 701.12b',
    });
    const lost = describeEvent(
      { kind: 'spellControlChanged', object: 'o3', from: 0, to: 1 } as never,
      state,
      state,
      0,
    );
    expect(lost?.text).toBe('Opponent gains control of Lightning Bolt.');
  });

  test('a permanent turned face up as a copy says what it copied, one that entered as a copy still says it entered', () => {
    expect(
      describeEvent(
        { kind: 'enteredAsCopy', object: 'o1', copied: 'o2', asTurnedUp: true } as never,
        state,
        state,
        0,
      ),
    ).toMatchObject({
      text: 'Shapeshifter is turned face up as a copy of Serra Angel.',
      rule: 'CR 708.11',
    });
    expect(
      describeEvent(
        { kind: 'enteredAsCopy', object: 'o1', copied: 'o2' } as never,
        state,
        state,
        0,
      ),
    ).toMatchObject({
      text: 'Shapeshifter entered as a copy of Serra Angel.',
      rule: 'CR 707.9',
    });
  });
});

describe('the question of what a permanent copies as it is turned face up', () => {
  const shaper = {
    id: 'o1',
    name: 'Vesuvan Shapeshifter',
    controller: 0,
    owner: 0,
    types: ['creature'],
    subtypes: [],
    counters: {},
    zone: 'battlefield',
    oracleText: '',
    keywords: [],
  } as unknown as ObjectView;
  const angel = {
    ...shaper,
    id: 'o2',
    name: 'Serra Angel',
    controller: 1,
  } as unknown as ObjectView;
  const d = {
    kind: 'choosePermanent',
    id: 'd1',
    seat: 0,
    source: 'o1',
    subject: 'o1',
    purpose: 'turnUpCopy',
    min: 0,
    max: 1,
    legal: ['o2'],
  } as unknown as ChoosePermanentDecision;
  const index = lookupIndexFor([shaper, angel]);

  test('the prompt names the permanent, says it is turned face up and that none is an answer', () => {
    expect(isTurnUpCopy(d)).toBe(true);
    expect(isEntersCopy(d)).toBe(true);
    const words =
      'Choose a creature for Vesuvan Shapeshifter to copy as it is turned face up, or none.';
    expect(entersCopyPrompt(d, index, 'creature')).toBe(words);
    expect(angelsPermanentPrompt(d, index)).toBe(words);
    expect(angelsBadge(d, index)).toBe('Copy');
  });

  test('the title says it happens as it turns up', () => {
    expect(entersCopyTitle('creature', 'turnUpCopy')).toBe('Copy a creature as it turns up');
    expect(entersCopyTitle('creature')).toBe('Copy a creature');
  });

  test('the question of a permanent that enters keeps its own words', () => {
    const entering = { ...d, purpose: 'entersCopy' } as ChoosePermanentDecision;
    expect(isTurnUpCopy(entering)).toBe(false);
    expect(entersCopyPrompt(entering, index, 'creature')).toBe(
      'Choose a creature to copy, or none, as Vesuvan Shapeshifter enters.',
    );
  });
});
