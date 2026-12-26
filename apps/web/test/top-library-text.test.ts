// The screen's words for the library spells: the question of the card just exiled that may be taken (CR 701.13, 608.2d) and the reveal until the chosen name (CR 201.4, 701.20a).
import type {
  ChosenTarget,
  ConfirmOptionalDecision,
  GameEvent,
  GameState,
  ObjectView,
  TargetChoiceSpec,
} from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { describeEvent } from '../src/game/describe';
import { revealUntilText } from '../src/game/dinosaurs-text';
import { optionalAsk } from '../src/ui/decisions/optional';
import { targetsWord } from '../src/ui/decisions/target-prompt';
import { toggleTarget } from '../src/ui/decisions/targeting';
import { lookupIndexFor } from './decisions-helpers';

test('the card just exiled is named in the question', () => {
  const card = {
    id: 'o9',
    name: 'Sol Ring',
    manaCost: ['1'],
    controller: 0,
    owner: 0,
    zone: 'exile',
  } as unknown as ObjectView;
  const d = {
    kind: 'confirmOptional',
    seat: 0,
    source: 'o20',
    sourceName: 'SYNTHETIC Pact',
    sourceOracleText: '',
    purpose: 'takeExiled',
    subject: 'o9',
  } as unknown as ConfirmOptionalDecision;
  const ask = optionalAsk(d, lookupIndexFor([card]));
  expect(ask.prompt).toContain('you exiled Sol Ring');
  expect(ask.yes).toBe('Put it into my hand');
  expect(ask.cancellable).toBe(false);
});

test('the reveal until the chosen name says that the rest is exiled', () => {
  expect(
    revealUntilText({
      kind: 'revealUntil',
      filter: { chosenName: true },
      put: 'hand',
      rest: 'exile',
    }),
  ).toContain('exile the other cards');
});

test('targets with different mana values: a second card of one value replaces the first', () => {
  const spec = {
    specId: 't1',
    min: 0,
    max: 2,
    differentManaValues: true,
    legal: [
      { kind: 'object', id: 'o1', specId: 't1', manaValue: 2 },
      { kind: 'object', id: 'o2', specId: 't1', manaValue: 2 },
      { kind: 'object', id: 'o3', specId: 't1', manaValue: 1 },
    ],
  } as unknown as TargetChoiceSpec;
  const one = toggleTarget([spec], [], spec.legal[0] as ChosenTarget, 't1');
  const swapped = toggleTarget([spec], one, spec.legal[1] as ChosenTarget, 't1');
  expect(swapped.map((t) => (t.kind === 'object' ? t.id : ''))).toEqual(['o2']);
  expect(toggleTarget([spec], swapped, spec.legal[2] as ChosenTarget, 't1')).toHaveLength(2);
  expect(targetsWord(spec)).toContain('different mana value');
});

test('a number picked at random is logged as such', () => {
  const state = { cards: {}, objects: {}, definitions: {}, lki: {} } as unknown as GameState;
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: 0,
    source: 'o1',
    purpose: 'randomNumber',
    option: '2',
  };
  expect(describeEvent(event, state, state, 0)?.text).toContain('The number 2 is chosen at random');
});
