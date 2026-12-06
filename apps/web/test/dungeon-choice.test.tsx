/**
 * Issue 744: the room question and the dungeon question say what each answer is (the room's ability, the dungeon's rooms) instead of
 * listing bare names in a creature-type picker, and the room question shows the dungeon card and where the venture marker is.
 */
import type { ChooseOptionDecision, GameView } from '@commander-arena/engine';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { DungeonDialog } from '../src/ui/decisions/DungeonDialog';
import { dungeonChoiceRows, markerLine } from '../src/ui/decisions/dungeon-choice';

const here = {
  dungeon: 'undercity',
  name: 'Undercity',
  room: 'secretEntrance',
  roomName: 'Secret Entrance',
  roomText:
    'Search your library for a basic land card, reveal it, put it into your hand, then shuffle.',
  bottom: false,
};
const view = {
  viewer: 0,
  seats: [{ id: 0, dungeon: here }, { id: 1 }],
} as unknown as GameView;

const room = {
  id: 'd1',
  kind: 'chooseOption',
  seat: 0,
  purpose: 'dungeonRoom',
  options: ['Forge', 'Lost Well'],
  source: 'o1',
  sourceName: 'Undercity',
  sourceOracleText: '',
} as unknown as ChooseOptionDecision;

const dungeon = {
  ...room,
  purpose: 'dungeon',
  options: ['Lost Mine of Phandelver', 'Dungeon of the Mad Mage', 'Tomb of Annihilation'],
  sourceName: 'Venture into the dungeon',
} as unknown as ChooseOptionDecision;

describe('the dungeon questions', () => {
  test('a room is offered with the words of its room ability, and the dungeon it is in', () => {
    const rows = dungeonChoiceRows(room, view);
    expect(rows.map((r) => r.label)).toEqual(['Forge', 'Lost Well']);
    expect(rows[0]?.detail).toContain('Put two +1/+1 counters on target creature.');
    expect(rows[1]?.detail).not.toBe('');
    expect(rows.every((r) => r.dungeon === 'undercity')).toBe(true);
    expect(markerLine(view, room)).toBe('Your venture marker is on Secret Entrance.');
  });

  test('a dungeon is offered with its rooms from the topmost down', () => {
    const rows = dungeonChoiceRows(dungeon, view);
    expect(rows.map((r) => r.dungeon)).toEqual([
      'lostMineOfPhandelver',
      'dungeonOfTheMadMage',
      'tombOfAnnihilation',
    ]);
    expect(rows[2]?.detail).toMatch(/^Rooms: Trapped Entry, /);
  });

  test('the room dialog shows the dungeon card, the marker and one button for each room with its words', () => {
    const html = renderToStaticMarkup(<DungeonDialog d={room} view={view} act={() => {}} />);
    expect(html).toContain('data-dungeon-card="undercity"');
    expect(html).toContain('Your venture marker is on Secret Entrance.');
    expect(html).toContain('data-option="Forge"');
    expect(html).toContain('data-option="Lost Well"');
    expect(html).toContain('Put two +1/+1 counters on target creature.');
    // No creature-type search box.
    expect(html).not.toContain('dec-search');
  });

  test('the dungeon dialog has a button for each dungeon', () => {
    const html = renderToStaticMarkup(<DungeonDialog d={dungeon} view={view} act={() => {}} />);
    for (const name of dungeon.options) expect(html).toContain(`data-option="${name}"`);
    expect(html).toContain('Rooms: Trapped Entry');
  });
});
