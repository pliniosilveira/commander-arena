// The agents and the list of the replacement effects of one draw (CR 616.1): the plan whose first row is the replacement they want, always one of the options.
import type { ChooseOptionDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { chooseOptionAnswer } from '../src/casual-options';
import { chooseReplacementByOutcome } from '../src/heuristic-replacement';

type Row = {
  kind: string;
  option: string;
  optional: boolean;
  by: number;
  draws: number;
  ends: boolean;
  count?: number;
};

const decision = (library: number, rows: Row[]): ChooseOptionDecision => {
  const keys = rows.map((r) => r.option);
  const options = [`plan:${keys.join(',')}`];
  for (const row of rows.slice(1)) {
    options.push(`plan:${[row.option, ...keys.filter((k) => k !== row.option)].join(',')}`);
  }
  if (rows.every((r) => r.optional)) options.push('plan:');
  return {
    kind: 'chooseOption',
    seat: 0,
    purpose: 'replacement',
    options,
    replacement: {
      draw: { seat: 0, library },
      choices: rows.map((r) => ({
        kind: r.kind,
        option: r.option,
        text: '',
        optional: r.optional,
        ...(r.count === undefined ? {} : { count: r.count }),
        outcome: { by: r.by, draws: r.draws, ends: r.ends },
      })),
    },
  } as unknown as ChooseOptionDecision;
};

const open: Row = { kind: 'drawReveal', option: 'o', optional: true, by: 0, draws: 0, ends: true };
const dredge = (count: number): Row => ({
  kind: 'dredge',
  option: 'd',
  optional: true,
  by: 0,
  draws: 0,
  ends: true,
  count,
});
const instead: Row = {
  kind: 'drawInstead',
  option: 'i',
  optional: false,
  by: 0,
  draws: 2,
  ends: false,
};
const thief: Row = {
  kind: 'drawRedirect',
  option: 't',
  optional: false,
  by: 1,
  draws: 1,
  ends: true,
};

const agents = [
  ['casual', (d: ChooseOptionDecision) => chooseOptionAnswer({} as never, d)],
  ['heuristic', chooseReplacementByOutcome],
] as const;

describe.each(agents)('%s agent and the list of the replacements of a draw', (_name, answer) => {
  test('the revealing replacement is used: it goes first', () => {
    const d = decision(8, [open, instead, thief]);
    expect(answer(d)).toEqual({ kind: 'chooseOption', option: 'plan:o,i,t' });
  });

  test('dredge is used only while the library is deep, otherwise it is switched off', () => {
    const rows = [dredge(3), instead];
    expect(answer(decision(30, rows))).toEqual({ kind: 'chooseOption', option: 'plan:d,i' });
    expect(answer(decision(8, rows))).toEqual({ kind: 'chooseOption', option: 'plan:i,d' });
  });

  test('without an optional replacement the order keeps the draw: "draw two" first while the library holds two, the thief first when it would lose the game', () => {
    expect(answer(decision(5, [instead, thief]))).toEqual({
      kind: 'chooseOption',
      option: 'plan:i,t',
    });
    expect(answer(decision(1, [instead, thief]))).toEqual({
      kind: 'chooseOption',
      option: 'plan:t,i',
    });
  });

  test('only optional replacements and none wanted: the card is drawn (the empty plan)', () => {
    expect(
      answer(
        decision(
          8,
          [dredge(3), dredge(3)].map((r, i) => ({ ...r, option: `d${i}` })),
        ),
      ),
    ).toEqual({
      kind: 'chooseOption',
      option: 'plan:',
    });
  });
});
