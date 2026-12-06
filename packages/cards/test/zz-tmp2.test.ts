import { appendFileSync } from 'node:fs';
import { test } from 'vitest';
import { read } from './parser-p5-helpers';

const O = '/tmp/claude-0/s/747260865443/scratchpad/i/o2.txt';
test('x', () => {
  for (const [t, ty] of [
    [
      "{0}: Exile ~. Return it to the battlefield under its owner's control at the beginning of the next end step.",
      'creature',
    ],
    [
      "{0}: Exile target creature you control. Return it to the battlefield under its owner's control at the beginning of the next end step.",
      'creature',
    ],
    [
      "{0}: Exile ~, then return it to the battlefield under its owner's control at the beginning of the next end step.",
      'creature',
    ],
    [
      "{0}: Exile target creature you control, then return it to the battlefield under its owner's control at the beginning of the next end step.",
      'creature',
    ],
    [
      "{0}: Exile target creature you control and return it to the battlefield under its owner's control at the beginning of the next end step.",
      'creature',
    ],
    ["{2}{U}{U}: Return ~ to its owner's hand at the beginning of the next end step.", 'creature'],
    ['{0}: If ~ is on the battlefield, sacrifice ~.', 'creature'],
    ['{0}: If this creature is on the battlefield, sacrifice it.', 'creature'],
    ['{0}: Sacrifice it.', 'creature'],
    ['{0}: Flip a coin. If you lose the flip, sacrifice this creature.', 'creature'],
  ] as const)
    appendFileSync(
      O,
      t +
        ' => ' +
        JSON.stringify(read(t, ty).unparsed.map((u) => u.stoppedAt?.slice(0, 80))) +
        '\n',
    );
});
