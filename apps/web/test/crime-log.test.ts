/**
 * The crime line (CR 700.13) is a detail of the log: the main log leaves "... commits a crime" out, the detailed view
 * keeps it, and an ability that triggers on the crime still logs its trigger in the main log. The crime trigger is the
 * engine's SYNTHETIC Crypt Warlock ("Whenever you commit a crime, ..."). No DOM.
 */
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { describeEvents } from '../src/game/describe';
import type { LogEntry } from '../src/game/protocol';
import { DEFAULT_LOG_FILTER, filterLog } from '../src/ui/panels/log-model';

test('the crime is a detail line, out of the main log; the trigger it causes still logs there', () => {
  const g = scenario()
    .seat(0)
    .library('Swamp', 'Swamp', 'Swamp')
    .hand('Lightning Bolt')
    .battlefield('Mountain', 'SYNTHETIC Crypt Warlock')
    .seat(1)
    .library('Swamp', 'Swamp', 'Swamp')
    .at('precombatMain', { active: 0 })
    .build();
  const before = g.state;
  const mark = g.mark();
  g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
  const described = describeEvents(g.eventsSince(mark), before, g.state, 0);
  const entries: LogEntry[] = described.map((d, id) => ({
    id,
    turn: 1,
    seat: d.seat,
    level: d.level,
    text: d.text,
    objects: d.objects,
    rule: d.rule,
  }));
  const main = filterLog(entries, DEFAULT_LOG_FILTER).map((e) => e.text);
  const all = filterLog(entries, { detail: true }).map((e) => e.text);

  expect(all).toContain('You commit a crime with Lightning Bolt.');
  expect(main.some((t) => t.includes('crime'))).toBe(false);
  expect(main).toContain('SYNTHETIC Crypt Warlock triggers.');
});
