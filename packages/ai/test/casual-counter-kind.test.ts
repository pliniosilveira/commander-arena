// CasualAgent's answer to "Choose a kind of counter ..." (purpose 'resolvingCounterKind', CR 122.1, 608.2d): the kind that helps its own permanents most, never a harmful one while another is
// offered, a kind outside the ranking after the ranked ones, ties to the first option listed.
import type { ChooseOptionDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { chooseCounterKindOption } from '../src/casual-counter-kind';

const asking = (options: string[]): ChooseOptionDecision =>
  ({
    kind: 'chooseOption',
    id: 1,
    seat: 0,
    purpose: 'resolvingCounterKind',
    options,
    source: 1,
    sourceName: 'SYNTHETIC Kind Probe',
    sourceOracleText: '',
  }) as unknown as ChooseOptionDecision;

describe('chooseCounterKindOption', () => {
  test('takes +1/+1, then the shield, then the keyword counters', () => {
    expect(chooseCounterKindOption(asking(['flying', 'shield', '+1/+1']))).toEqual({
      kind: 'chooseOption',
      option: '+1/+1',
    });
    expect(chooseCounterKindOption(asking(['vigilance', 'shield', 'flying']))).toEqual({
      kind: 'chooseOption',
      option: 'shield',
    });
  });

  test('never a harmful kind while another is offered, and a kind outside the ranking beats one', () => {
    expect(chooseCounterKindOption(asking(['-1/-1', 'page']))).toEqual({
      kind: 'chooseOption',
      option: 'page',
    });
    expect(chooseCounterKindOption(asking(['stun', '-1/-1']))).toEqual({
      kind: 'chooseOption',
      option: 'stun',
    });
  });

  test('ties go to the option listed first', () => {
    expect(chooseCounterKindOption(asking(['page', 'fade']))).toEqual({
      kind: 'chooseOption',
      option: 'page',
    });
  });
});
