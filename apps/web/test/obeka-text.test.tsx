/**
 * Obeka deck (issue 1130): the additional upkeep steps of Obeka, Splitter of Seconds in the screen. The ability in the words of the card, the chip of the top bar and what the pass
 * button says during an added upkeep step (CR 500.10, 500.11: its draw step is skipped, so the upkeep step ends the phase). Sin Prodder's question to an opponent (CR 608.2d).
 */
import {
  type Ability,
  type ConfirmOptionalDecision,
  type ObjectView,
  type StackAbility,
  syntheticCard,
} from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { triggerGist } from '../src/ui/decisions/ability-label';
import { optionalAsk } from '../src/ui/decisions/optional';
import { nextStepLabel } from '../src/ui/decisions/priority';
import { lookupIndexFor } from './decisions-helpers';

test('the ability is said in the words of the card', () => {
  for (const [name, words] of [
    ['SYNTHETIC Splitter Ogre', 'You get an additional upkeep step after this phase'],
    ['SYNTHETIC Upkeep Witness', 'You get 2 additional upkeep steps after this phase'],
  ] as const) {
    const card = syntheticCard(name);
    const face = card.faces[0];
    const trigger = face?.abilities.find(
      (a): a is Ability & { kind: 'triggered' } => a.kind === 'triggered',
    );
    if (face === undefined || trigger === undefined) throw new Error('no trigger');
    expect(
      triggerGist(trigger as unknown as StackAbility, { types: face.types } as never),
    ).toContain(words);
  }
});

test('the pass button: an added upkeep step leads to the next one, then to the second main phase', () => {
  const base = { viewer: 0, activeSeat: 0, battlefield: [], combat: null } as const;
  expect(
    nextStepLabel({
      ...base,
      step: 'upkeep',
      addedPhase: true,
      upkeepOnly: true,
      nextAddedPhase: 'beginning',
    }),
  ).toBe('To Extra Beginning Phase');
  expect(nextStepLabel({ ...base, step: 'upkeep', addedPhase: true, upkeepOnly: true })).toBe(
    'To Second Main',
  );
  // a whole added beginning phase still goes on to its draw step
  expect(nextStepLabel({ ...base, step: 'upkeep', addedPhase: true })).toBe('To Draw');
});

test('Sin Prodder: the opponent is asked about the revealed card and the damage', () => {
  const bears = {
    id: 'o9',
    name: 'Grizzly Bears',
    manaCost: ['1', 'G'],
    controller: 0,
    owner: 0,
    zone: 'library',
  } as unknown as ObjectView;
  const d = {
    kind: 'confirmOptional',
    seat: 1,
    source: 'o20',
    sourceName: 'Sin Prodder',
    sourceOracleText: '',
    purpose: 'anyOpponentMay',
    subject: 'o9',
  } as unknown as ConfirmOptionalDecision;
  const ask = optionalAsk(d, lookupIndexFor([bears]));
  expect(ask.prompt).toContain('Grizzly Bears');
  expect(ask.prompt).toContain('deals 2 damage to you');
  expect(ask.yes).toBe('Graveyard, take 2 damage');
  expect(ask.cancellable).toBe(false);
});
