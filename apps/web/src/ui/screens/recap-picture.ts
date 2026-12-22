/**
 * The recap as a picture (issue 1222), drawn on a canvas in the browser: nothing is uploaded, and it holds no card art. The colours are
 * those of the page's theme.
 */
import type { SeatId } from '@commander-arena/engine';
import type { GameRecap } from '../../game/recap-types';
import type { SeatTone } from '../board/seat-tone';
import {
  dashOf,
  lifeScale,
  MARKER_NAMES,
  MARKER_SIGNS,
  type Reader,
  roundTicks,
} from './recap-model';
import { type ShareRecap, SITE } from './recap-share';

const WIDTH = 1200;
const PAD = 56;
const INNER = WIDTH - 2 * PAD;
const GRAPH = 380;
const AXIS = 52;

export interface PictureInput {
  readonly share: ShareRecap;
  readonly recap: GameRecap;
  /** The player the dashes are counted from, as on the page. */
  readonly reader: Reader;
  readonly toneOf: (seat: SeatId) => SeatTone;
}

interface Palette {
  readonly font: string;
  readonly bg: string;
  readonly text: string;
  readonly dim: string;
  readonly line: string;
  readonly accent: string;
  readonly tones: Readonly<Record<SeatTone, string>>;
}

function paletteOf(page: Element): Palette {
  const style = getComputedStyle(page);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    font: style.fontFamily,
    bg: read('--bg-raised'),
    text: read('--text'),
    dim: read('--text-dim'),
    line: read('--line'),
    accent: read('--accent'),
    tones: {
      me: read('--me'),
      opp1: read('--opponent'),
      opp2: read('--opp2'),
      opp3: read('--opp3'),
    },
  };
}

/** `text` in lines no wider than `width`, broken between words. */
export function wrapped(
  text: string,
  width: number,
  measure: (text: string) => number,
): readonly string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line === '' ? word : `${line} ${word}`;
    if (line !== '' && measure(longer) > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  return [...lines, line];
}

/** Draws from the top down and returns the height it took; drawn once to know that height, and again on a canvas of that size. */
function draw(ctx: CanvasRenderingContext2D, input: PictureInput, c: Palette): number {
  const { share, reader, toneOf } = input;
  let y = PAD;
  const font = (size: number, weight = 400) => {
    ctx.font = `${weight} ${size}px ${c.font}`;
  };
  const write = (text: string, x: number, width: number, size: number, color: string) => {
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = wrapped(text, width, (t) => ctx.measureText(t).width);
    lines.forEach((line, i) => {
      ctx.fillText(line, x, y + i * size * 1.35);
    });
    return lines.length * size * 1.35;
  };

  font(46, 700);
  y += write(share.title, PAD, INNER, 46, c.text) + 22;

  for (const s of share.seats) {
    ctx.strokeStyle = c.tones[toneOf(s.seat)];
    ctx.lineWidth = 5;
    ctx.setLineDash(dashOf(s.seat, reader).map((n) => n * 2));
    ctx.beginPath();
    ctx.moveTo(PAD, y + 16);
    ctx.lineTo(PAD + 64, y + 16);
    ctx.stroke();
    ctx.setLineDash([]);
    font(26, 600);
    const name = s.commanders === '' ? s.name : `${s.name} (${s.commanders})`;
    const left = write(name, PAD + 84, INNER - 84 - 270, 26, c.text);
    font(26);
    const right = write(s.status, WIDTH - PAD - 250, 250, 26, c.dim);
    y += Math.max(left, right) + 8;
  }
  y += 34;

  drawGraph(ctx, input, c, y, font);
  y += GRAPH + 50;
  const kinds = [...new Set(input.recap.markers.map((m) => m.kind))];
  if (kinds.length > 0) {
    font(20);
    const legend = kinds.map((kind) => `${MARKER_SIGNS[kind]} ${MARKER_NAMES[kind]}`).join('     ');
    y += write(legend, PAD + AXIS, INNER - AXIS, 20, c.dim);
  }
  y += 26;

  if (share.moments.length > 0) {
    font(28, 700);
    y += write('Key moments', PAD, INNER, 28, c.accent) + 12;
    for (const m of share.moments) {
      font(24);
      const left = write(m.when, PAD, 300, 24, c.dim);
      const right = write(m.text, PAD + 330, INNER - 330, 24, c.text);
      y += Math.max(left, right) + 10;
    }
    y += 20;
  }

  font(20);
  y += write(
    `Commander Arena, ${SITE}. Unofficial Fan Content, not approved or endorsed by Wizards.`,
    PAD,
    INNER,
    20,
    c.dim,
  );
  return Math.ceil(y + PAD * 0.7);
}

function drawGraph(
  ctx: CanvasRenderingContext2D,
  { recap, reader, toneOf }: PictureInput,
  c: Palette,
  top: number,
  font: (size: number, weight?: number) => void,
): void {
  const { turns, markers } = recap;
  const scale = lifeScale(turns);
  const left = PAD + AXIS;
  const width = INNER - AXIS - 20;
  const last = turns.length - 1;
  const x = (i: number) => left + (last === 0 ? 0.5 : i / last) * width;
  const y = (life: number) => top + (1 - scale.at(life)) * GRAPH;

  font(20);
  ctx.lineWidth = 1.5;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  for (const t of scale.ticks) {
    ctx.strokeStyle = c.line;
    ctx.beginPath();
    ctx.moveTo(left, y(t));
    ctx.lineTo(left + width, y(t));
    ctx.stroke();
    ctx.fillStyle = c.dim;
    ctx.fillText(String(t), left - 12, y(t));
  }
  ctx.textAlign = 'center';
  for (const { round, i } of roundTicks(turns)) ctx.fillText(String(round), x(i), top + GRAPH + 24);

  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';
  for (const { seat } of recap.stats) {
    ctx.strokeStyle = c.tones[toneOf(seat)];
    ctx.setLineDash(dashOf(seat, reader).map((n) => n * 2));
    ctx.beginPath();
    turns.forEach((turn, i) => {
      const life = turn.life[seat] ?? null;
      if (life !== null) ctx.lineTo(x(i), y(life));
    });
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const stacked = new Map<string, number>();
  for (const m of markers) {
    const i = turns.findIndex((t) => t.turn === m.turn);
    const at = y(turns[i]?.life[m.seat] ?? 0);
    const key = `${m.turn}:${m.seat}`;
    const nth = stacked.get(key) ?? 0;
    stacked.set(key, nth + 1);
    // Above the line, or under it near the top, as on the page.
    const cy = at + (at - top < GRAPH / 4 ? 1 : -1) * (26 + nth * 36);
    ctx.beginPath();
    ctx.arc(x(i), cy, 16, 0, 2 * Math.PI);
    ctx.fillStyle = c.bg;
    ctx.fill();
    ctx.strokeStyle = c.tones[toneOf(m.seat)];
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = c.text;
    ctx.fillText(MARKER_SIGNS[m.kind], x(i), cy + 1);
  }
}

/** The picture as a PNG, or null when the browser cannot draw it. `page`: the element whose theme it takes. */
export async function recapPicture(input: PictureInput, page: Element): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (ctx === null) return null;
  const palette = paletteOf(page);
  canvas.width = WIDTH;
  // Setting the size clears the canvas and its settings, so the first drawing only measures.
  canvas.height = draw(ctx, input, palette);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  draw(ctx, input, palette);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
