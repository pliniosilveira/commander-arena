/**
 * How a permanent leaves the battlefield, played on the ghost of its tile (issue 9, D-228). About 2 s at Normal speed, a quarter
 * of it on the blow and the rest on leaving:
 * - dies: it cracks and shakes, then desaturates, blurs and shrinks while shards fly and ash drifts up.
 * - sacrificed: it glows like a coal, burns away from the bottom upward and gives off embers.
 * - deathtouch: it sickens green under a skull, sags and melts while venom drips from it.
 * - exiled: a pillar of light takes it: it thins, stretches and shoots upward in motes.
 * Each has its own word under the card, so they differ by more than colour.
 */
import type { PlannedBeat } from './combat-effects';
import { addFx, boxAt, centreOf, dotAt, type Rect } from './combat-fx-dom';

export interface Ghost {
  readonly el: HTMLElement;
  readonly rect: Rect;
}

type Died = Extract<PlannedBeat, { kind: 'died' }>;

const NS = 'http://www.w3.org/2000/svg';
const LABEL = { sacrificed: 'Sacrificed', deathtouch: 'Deathtouch', exiled: 'Exiled' } as const;
const TONE = { sacrificed: 'sacrifice', deathtouch: 'deathtouch', exiled: 'exiled' } as const;

function crack(): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'fx-crack');
  for (const [d, cls] of [
    ['M52 0 L44 22 L58 38 L40 58 L55 78 L46 100', 'fx-crack-dark'],
    ['M52 0 L44 22 L58 38 L40 58 L55 78 L46 100', 'fx-crack-line'],
    ['M58 38 L84 46 L100 40', 'fx-crack-line'],
    ['M40 58 L16 66 L0 62', 'fx-crack-line'],
  ] as const) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', cls);
    svg.appendChild(path);
  }
  return svg;
}

/** Animates the ghost away and takes it off the page when it has gone. */
function vanish(ghost: Ghost, keyframes: Keyframe[], duration: number): void {
  const animation = ghost.el.animate(keyframes, { duration, fill: 'forwards', easing: 'linear' });
  const gone = () => ghost.el.remove();
  animation.onfinish = gone;
  animation.oncancel = gone;
}

function breaks(layer: HTMLElement, ghost: Ghost, beat: Died, s: number): void {
  const total = beat.duration;
  const split = beat.impact / total;
  const { x, y } = centreOf(ghost.rect);
  const size = Math.max(ghost.rect.width, ghost.rect.height);
  ghost.el.appendChild(crack());
  const cracks = ghost.el.querySelector('.fx-crack');
  cracks?.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: beat.impact * 0.5,
    fill: 'forwards',
  });
  vanish(
    ghost,
    [
      { opacity: 1, filter: 'grayscale(0) blur(0px) brightness(1)', scale: '1', translate: '0 0' },
      {
        opacity: 1,
        filter: 'grayscale(0.7) blur(0px) brightness(1.4)',
        scale: '1',
        translate: '0 0',
        offset: split,
      },
      {
        opacity: 0.6,
        filter: 'grayscale(1) blur(2px) brightness(0.9)',
        scale: '0.94',
        translate: '0 4px',
        offset: 0.62,
      },
      {
        opacity: 0,
        filter: 'grayscale(1) blur(7px) brightness(0.7)',
        scale: '0.8',
        translate: '0 12px',
      },
    ],
    total,
  );
  // The crack: a hard shake on top of the dissolve, which holds still for that quarter second.
  ghost.el.animate(
    [
      { translate: '0 0', rotate: '0deg' },
      { translate: '-5px 1px', rotate: '-2deg', offset: 0.15 },
      { translate: '5px -1px', rotate: '2deg', offset: 0.3 },
      { translate: '-4px 0', rotate: '-1.5deg', offset: 0.5 },
      { translate: '3px 1px', rotate: '1deg', offset: 0.7 },
      { translate: '0 0', rotate: '0deg' },
    ],
    { duration: beat.impact, easing: 'linear' },
  );
  // Shards fly off as the dissolve begins.
  const shards = 12;
  for (let i = 0; i < shards; i += 1) {
    const angle = ((360 / shards) * i + (i % 3) * 9) * (Math.PI / 180);
    const reach = size * 0.45 + (i % 4) * 16;
    const shard = dotAt('fx-shard', x + Math.cos(angle) * size * 0.12, y, 9 + (i % 3) * 4);
    shard.style.clipPath =
      i % 2 === 0 ? 'polygon(0 100%, 50% 0, 100% 100%)' : 'polygon(0 0, 100% 30%, 40% 100%)';
    addFx(
      layer,
      shard,
      [
        { opacity: 0, translate: '0 0', rotate: '0deg', offset: 0 },
        { opacity: 1, offset: 0.1 },
        {
          opacity: 0,
          translate: `${Math.cos(angle) * reach}px ${Math.sin(angle) * reach + 36}px`,
          rotate: `${(i % 2 === 0 ? 1 : -1) * (180 + i * 30)}deg`,
        },
      ],
      { duration: (total - beat.impact) * 0.8, delay: beat.impact, easing: 'ease-out' },
    );
  }
  // Ash drifts up from where it stood.
  for (let i = 0; i < 8; i += 1) {
    const ash = dotAt('fx-ash', x + (i - 3.5) * (size * 0.1), y + size * 0.15, 14 + (i % 3) * 6);
    addFx(
      layer,
      ash,
      [
        { opacity: 0, translate: '0 0', scale: '0.5' },
        { opacity: 0.7, offset: 0.25 },
        {
          opacity: 0,
          translate: `${(i % 2 === 0 ? 1 : -1) * 14}px ${-40 - (i % 4) * 14}px`,
          scale: '1.6',
        },
      ],
      {
        duration: (total - beat.impact) * 0.85,
        delay: beat.impact + i * 40 * s,
        easing: 'ease-out',
      },
    );
  }
}

/** `count` glowing dots spread over the card, each moving by `dy` pixels. */
function particles(
  layer: HTMLElement,
  className: string,
  ghost: Ghost,
  beat: Died,
  s: number,
  { count, size, top, dy }: { count: number; size: number; top: number; dy: number },
): void {
  const { left, width, height } = ghost.rect;
  for (let i = 0; i < count; i += 1) {
    const x = left + width * (((i * 37) % 100) / 100);
    const dot = dotAt(className, x, ghost.rect.top + height * top, size + (i % 3) * 3);
    const drift = (i % 2 === 0 ? 1 : -1) * (4 + (i % 4) * 4);
    addFx(
      layer,
      dot,
      [
        { opacity: 0, translate: '0 0' },
        { opacity: 1, offset: 0.2 },
        { opacity: 0, translate: `${drift}px ${dy + (i % 3) * (dy / 4)}px` },
      ],
      {
        duration: (beat.duration - beat.impact) * 0.7,
        delay: beat.impact + i * 45 * s,
        easing: 'ease-in',
      },
    );
  }
}

function burns(layer: HTMLElement, ghost: Ghost, beat: Died, s: number): void {
  const split = beat.impact / beat.duration;
  const hot = 'sepia(1) saturate(4) hue-rotate(-20deg) brightness(1.3)';
  vanish(
    ghost,
    [
      { opacity: 1, filter: 'none', clipPath: 'inset(0 0 0 0)', translate: '0 0' },
      { opacity: 1, filter: hot, clipPath: 'inset(0 0 0 0)', translate: '0 -6px', offset: split },
      { opacity: 1, filter: hot, clipPath: 'inset(0 0 55% 0)', translate: '0 -14px', offset: 0.65 },
      { opacity: 0, filter: hot, clipPath: 'inset(0 0 100% 0)', translate: '0 -24px' },
    ],
    beat.duration,
  );
  particles(layer, 'fx-ember fx-tone-sacrifice', ghost, beat, s, {
    count: 14,
    size: 5,
    top: 0.8,
    dy: -90,
  });
}

function sickens(layer: HTMLElement, ghost: Ghost, beat: Died, s: number): void {
  const split = beat.impact / beat.duration;
  const sick = 'sepia(1) saturate(3) hue-rotate(95deg) brightness(0.9)';
  vanish(
    ghost,
    [
      { opacity: 1, filter: 'none', scale: '1', translate: '0 0', rotate: '0deg' },
      { opacity: 1, filter: sick, scale: '1.04', translate: '0 0', rotate: '0deg', offset: split },
      {
        opacity: 0.85,
        filter: `${sick} blur(1px)`,
        scale: '1.08 0.8',
        translate: '0 10px',
        rotate: '3deg',
        offset: 0.65,
      },
      {
        opacity: 0,
        filter: `${sick} blur(5px)`,
        scale: '1.2 0.25',
        translate: '0 45px',
        rotate: '6deg',
      },
    ],
    beat.duration,
  );
  particles(layer, 'fx-drip fx-tone-deathtouch', ghost, beat, s, {
    count: 10,
    size: 7,
    top: 0.7,
    dy: 70,
  });
  const { x, y } = centreOf(ghost.rect);
  const skull = document.createElement('span');
  skull.className = 'fx-skull fx-tone-deathtouch';
  skull.textContent = '\u2620';
  skull.style.left = `${x}px`;
  skull.style.top = `${y}px`;
  addFx(
    layer,
    skull,
    [
      { opacity: 0, scale: '0.3', translate: '-50% -50%' },
      { opacity: 1, scale: '1.3', translate: '-50% -50%', offset: 0.25 },
      { opacity: 1, scale: '1', translate: '-50% -60%', offset: 0.7 },
      { opacity: 0, scale: '1', translate: '-50% -90%' },
    ],
    { duration: beat.duration * 0.9 },
  );
}

function lifts(layer: HTMLElement, ghost: Ghost, beat: Died, s: number): void {
  const split = beat.impact / beat.duration;
  vanish(
    ghost,
    [
      { opacity: 1, filter: 'brightness(1)', scale: '1 1', translate: '0 0' },
      { opacity: 1, filter: 'brightness(2.5)', scale: '1 1', translate: '0 0', offset: split },
      {
        opacity: 0.9,
        filter: 'brightness(3)',
        scale: '0.35 1.2',
        translate: '0 -18px',
        offset: 0.6,
      },
      { opacity: 0, filter: 'brightness(4)', scale: '0.02 1.7', translate: '0 -90px' },
    ],
    beat.duration,
  );
  const { left, top, width, height } = ghost.rect;
  const column = {
    left: left + width * 0.2,
    top: top - height * 0.6,
    width: width * 0.6,
    height: height * 1.6,
  };
  addFx(
    layer,
    boxAt('fx-pillar fx-tone-exiled', column),
    [
      { opacity: 0, scale: '0.2 1' },
      { opacity: 1, scale: '1.2 1', offset: 0.3 },
      { opacity: 0.7, scale: '0.6 1', offset: 0.6 },
      { opacity: 0, scale: '0.05 1.3' },
    ],
    { duration: beat.duration * 0.85, delay: beat.impact * 0.4 },
  );
  particles(layer, 'fx-mote fx-tone-exiled', ghost, beat, s, {
    count: 12,
    size: 4,
    top: 0.6,
    dy: -120,
  });
}

/** Plays the leaving of the permanent of `beat` on its ghost, with the word under it. */
export function playDeparture(layer: HTMLElement, ghost: Ghost, beat: Died, s: number): void {
  const how = beat.how;
  if (how === 'sacrificed') burns(layer, ghost, beat, s);
  else if (how === 'deathtouch') sickens(layer, ghost, beat, s);
  else if (how === 'exiled') lifts(layer, ghost, beat, s);
  else breaks(layer, ghost, beat, s);
  const label = document.createElement('span');
  label.className = how === undefined ? 'fx-ghost-label' : `fx-ghost-label fx-tone-${TONE[how]}`;
  label.textContent = how === undefined ? 'Dies' : LABEL[how];
  label.style.left = `${centreOf(ghost.rect).x}px`;
  label.style.top = `${ghost.rect.top + ghost.rect.height + 4}px`;
  addFx(
    layer,
    label,
    [
      { opacity: 0, translate: '-50% 0' },
      { opacity: 1, translate: '-50% 0', offset: 0.35 },
      { opacity: 1, translate: '-50% 6px', offset: 0.7 },
      { opacity: 0, translate: '-50% 12px' },
    ],
    { duration: beat.duration - beat.impact, delay: beat.impact * 0.6 },
  );
}
