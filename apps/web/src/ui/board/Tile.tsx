/**
 * One permanent on the battlefield: its whole printed card (`card-image.ts`) under the marks the card
 * does not carry: counters, keyword chips and the state marks of A19; the current power and toughness
 * and a planeswalker's loyalty are drawn on the boxes the card prints. Until the image has loaded,
 * for a card with none and for a face-down permanent, it is a drawn frame in the card's colours with
 * the name over the art alone. Tapped is a tilt of the inner frame and a small mark in the corner; ribbons stay upright
 * on the slot so they remain readable.
 */
import type { ObjectView } from '@commander-arena/engine';
import type { CSSProperties } from 'react';
import { alternativeBadge } from '../../game/alt-cost';
import { chosenLabel } from '../../game/chosen';
import { faceDownBadgeTitle, isFaceDownPermanent } from '../../game/face-down-text';
import { loreBadge } from '../../game/saga';
import { sectorBadge } from '../../game/sector-text';
import {
  type TypeChange,
  typeChangeMark,
  typeChangeOf,
  typeChangeWords,
} from '../../game/type-changes';
import { isBackFaceUp, isMelded, meldedFrom } from '../decisions/layouts';
import { useDraggable, useDropZone } from '../dnd/DragProvider';
import { EVERY_CREATURE_TYPE, hasEveryCreatureType, kickedWords, typeLine } from '../format';
import { useInteraction } from '../interaction';
import { useDefinedPt, usePrintedTypes } from '../store-context';
import { Art, artOf } from './art';
import { copyKeptOf, costSymbols } from './copy-kept';
import { useDeparting } from './departing';
import { FaceDownArt } from './face-down-art';
import { useHoverPreview } from './hover';
import { chipsOf, restrictionName, unblockableByChip } from './keywords';
import { usePairFocus } from './pair-focus';
import { markerLabel, pairClass, pairNumbers } from './pairing';
import { type PtAgainstPrinted, printedWords, ptAgainstPrinted } from './printed-pt';
import {
  bandBackground,
  type CombatRole,
  cornerStat,
  counterChips,
  frameColors,
  frameImage,
  isCreatureView,
  isCrewedVehicle,
  roleText,
} from './resolve';
import { StatBadge } from './StatBadge';
import { STACK_FRONT_TOP, stackShape } from './stack-shape';

export interface TileProps {
  readonly object: ObjectView;
  readonly w: number;
  readonly h: number;
  readonly role?: CombatRole | undefined;
  /** More than one equal permanent stands behind this tile (A19 grouping). */
  readonly count?: number;
  /** The group tile owns hover and click for its members; plain tiles leave this off. */
  readonly onActivate?: (() => void) | undefined;
}

/** The line of a token's generic frame: "Token", then its card types and subtypes (CR 111.1). */
export function tokenLine(o: Pick<ObjectView, 'types' | 'subtypes'>): string {
  const types = o.types.join(' ');
  return `Token ${types}${o.subtypes.length > 0 ? ` — ${o.subtypes.join(' ')}` : ''}`;
}

function ariaLabel(
  o: ObjectView,
  count: number,
  role: CombatRole | undefined,
  against: PtAgainstPrinted | null,
  typeChange: TypeChange | null = null,
): string {
  const parts = [count > 1 ? `${count} ${o.name}${o.isToken ? ' tokens' : ''}` : o.name];
  if (o.power !== null && o.toughness !== null) {
    parts.push(`${o.power}/${o.toughness}`);
    // The badge marks a number that is not the printed one by its colour: the label says it in words.
    if (against !== null) parts.push(printedWords(against.printed));
  } else if (o.printedPt !== undefined)
    parts.push(`${o.printedPt.power}/${o.printedPt.toughness} if crewed`);
  if (isCrewedVehicle(o)) parts.push('crewed');
  if (o.copiedName !== undefined && o.faceDown !== true) parts.push(`a copy of ${o.copiedName}`);
  if (isBackFaceUp(o)) parts.push('back face');
  if (isMelded(o)) parts.push(`melded from ${meldedFrom(o)}`);
  if (o.goadedBy !== undefined) parts.push('goaded');
  if (o.suspected === true) parts.push('suspected');
  if (o.monstrous === true) parts.push('monstrous');
  if (o.renowned === true) parts.push('renowned');
  const inSector = sectorBadge(o);
  if (inSector !== null) parts.push(inSector.words);
  if (o.pairedWith !== undefined) parts.push('paired with another creature');
  else if (o.pairedPhasedOut === true)
    parts.push('paired, on hold while one of the two is phased out');
  if (o.tapped) parts.push('tapped');
  const kicked = kickedWords(o);
  if (kicked !== null) parts.push(kicked);
  const alternative = alternativeBadge(o);
  if (alternative !== null) parts.push(alternative.text);
  if (hasEveryCreatureType(o)) parts.push(EVERY_CREATURE_TYPE.toLowerCase());
  if (typeChange !== null) parts.push(typeChangeWords(typeChange).toLowerCase());
  for (const r of o.restrictions ?? []) parts.push(restrictionName(r).toLowerCase());
  const banned = o.unblockableBy?.length ?? 0;
  if (banned > 0) parts.push(unblockableByChip(banned).full.toLowerCase());
  const lore = loreBadge(o);
  if (lore !== null) parts.push(lore);
  const chosen = chosenLabel(o);
  if (chosen !== null) parts.push(chosen.title.toLowerCase());
  if (o.damage > 0) parts.push(`${o.damage} damage`);
  const shields = o.regenerationShields ?? 0;
  if (shields > 0)
    parts.push(shields > 1 ? `${shields} regeneration shields` : 'regeneration shield');
  if (role !== undefined) parts.push(roleText(role));
  return parts.join(', ');
}

export function Tile({ object: o, w, h, role, count = 1, onActivate }: TileProps) {
  const hover = useHoverPreview(o.id);
  const departed = useDeparting().has(o.id);
  const pairing = usePairFocus();
  const numbers = pairNumbers(role);
  const firstPair = numbers[0];
  const paired = role !== undefined && (role.kind === 'blocker' || role.blocked);
  const pairHot = numbers.some((n) => pairing.focus.has(n));
  const ix = useInteraction();
  const drag = useDraggable(o.id, 'permanent', o.name);
  const zone = useDropZone({ kind: 'object', id: o.id });
  // A stack of equal permanents is one button for several objects: it is not carried.
  const draggable = drag.draggable && count === 1;
  const clickable = ix.clickable.has(o.id);
  const selected = ix.selected.has(o.id);
  const dimmed = ix.dimOthers && !clickable && !selected;
  const badge = ix.badge(o.id);
  const defined = useDefinedPt(o.id);
  const printedTypes = usePrintedTypes(o.id);
  const typeChange = printedTypes === undefined ? null : typeChangeOf(o, printedTypes);
  const stat = cornerStat(o, defined);
  const against = ptAgainstPrinted(o);
  const art = artOf(o);
  const counters = counterChips(o);
  const chips = chipsOf(o);
  // A copy that kept part of itself (CR 707.9b): the card it copied is drawn, with its own name, its own art and the abilities it kept laid on it.
  const kept = copyKeptOf(o);
  const keptKeywords = new Set(o.copyKept?.keywords ?? []);
  const keptChips = kept?.parts.filter((p) => p.key === 'this-ability') ?? [];
  const lore = loreBadge(o);
  const alternative = alternativeBadge(o);
  const chosen = chosenLabel(o);
  const sector = sectorBadge(o);
  const framed = !isFaceDownPermanent(o) && o.support !== 'unsupported';
  const style = {
    '--w': `${w}px`,
    '--h': `${h}px`,
    // The generic token frame (SPEC 6.2): a token has no card image, so its colours tint the frame.
    ...(o.isToken ? { '--token-tint': bandBackground(o.colors) } : {}),
    // Issue 22: the border is the card's colours (a land's: its mana). Not for a face-down
    // permanent, and not for an unsupported card, whose dashed red border says so.
    ...(framed ? { '--frame': frameImage(frameColors(o)) } : {}),
  } as CSSProperties;
  const classes = [
    'board-tile',
    o.tapped ? 'is-tapped' : '',
    clickable ? 'is-clickable' : '',
    selected ? 'is-selected' : '',
    ix.aiming === o.id ? 'is-aiming' : '',
    dimmed ? 'is-dimmed' : '',
    role?.kind === 'attacker' ? 'is-attacking' : '',
    role?.kind === 'blocker' ? 'is-blocking' : '',
    paired && firstPair !== undefined ? `has-pair ${pairClass(firstPair)}` : '',
    pairHot ? 'is-pair-hot' : '',
    numbers.length > 0 ? 'has-marker' : '',
    o.damage > 0 ? 'is-damaged' : '',
    drag.dragging ? 'is-dragging' : '',
    o.support === 'unsupported' ? 'is-unsupported' : '',
    o.isToken ? 'is-token' : '',
    count > 1 ? 'is-group' : '',
    h < 64 ? 'is-compact' : '',
    framed ? 'has-frame' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const stack = stackShape(count);
  const picture = isFaceDownPermanent(o) ? (
    // D-315: a face-down permanent is drawn with the picture of the Manifest token (the same for every card); the tile stays a plain card back without it.
    <FaceDownArt version="art_crop" className="board-tile-art" />
  ) : (
    <Art
      name={art.name}
      back={art.back}
      turned={art.turned === true}
      isToken={o.isToken}
      eager
      owner={o.owner}
      {...(o.tokenDefinition === undefined ? {} : { tokenDefinition: o.tokenDefinition })}
      version="normal"
      className="board-tile-art board-tile-card"
    />
  );
  return (
    <button
      type="button"
      className={classes}
      style={style}
      data-object-id={o.id}
      data-departed={departed ? '' : undefined}
      data-count={count > 1 ? count : undefined}
      aria-label={ariaLabel(o, count, role, against, typeChange)}
      aria-pressed={selected}
      tabIndex={clickable || onActivate !== undefined ? 0 : -1}
      title={role === undefined ? o.name : `${o.name}. ${roleText(role)}`}
      data-pairs={numbers.length > 0 ? numbers.join(',') : undefined}
      draggable={draggable}
      onDragStart={drag.onDragStart}
      onDragEnd={drag.onDragEnd}
      {...zone.props}
      onClick={(e) => {
        if (onActivate !== undefined) onActivate();
        else if (clickable) ix.onObject(o.id, e.shiftKey);
      }}
      {...hover}
      onMouseEnter={(e) => {
        hover.onMouseEnter(e);
        pairing.setFocus(numbers);
      }}
      onMouseLeave={() => {
        hover.onMouseLeave();
        pairing.setFocus([]);
      }}
      onFocus={() => {
        hover.onFocus();
        pairing.setFocus(numbers);
      }}
      onBlur={() => {
        hover.onBlur();
        pairing.setFocus([]);
      }}
    >
      {count > 1 && (
        // One card behind the front one for each other copy, each drawn with the card's own picture, the furthest first.
        <span
          className="board-tile-stack"
          aria-hidden="true"
          style={{ '--stack-dx': `${stack.dx}px`, '--stack-dy': `${stack.dy}px` } as CSSProperties}
        >
          {Array.from({ length: stack.behind }, (_, i) => {
            const k = stack.behind - i;
            return (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: the cards behind are alike and never reordered
                key={i}
                className="board-tile-layer"
                style={{
                  left: k * stack.dx,
                  top: STACK_FRONT_TOP - k * stack.dy,
                  filter: `brightness(${(0.9 - (0.3 * k) / Math.max(stack.behind, 2)).toFixed(2)})`,
                }}
              >
                {picture}
              </span>
            );
          })}
        </span>
      )}
      <span className="board-tile-inner">
        <span
          className="board-tile-band"
          style={{ background: bandBackground(framed ? frameColors(o) : o.colors) }}
        />
        {picture}
        {kept?.name === true && kept.copiedCard !== null && (
          // Over the permanent's own card, which stays the picture when this one can't load.
          <Art
            name={kept.copiedCard}
            isToken={false}
            eager
            version="normal"
            className="board-tile-art board-tile-card board-tile-copied"
          />
        )}
        {kept?.name === true && kept.copiedCard !== null && (
          <span
            className="board-tile-kept-name"
            data-kept-name
            style={{ '--cost-symbols': costSymbols(o) } as CSSProperties}
          >
            {o.name}
          </span>
        )}
        {kept?.name === true && kept.copiedCard !== null && kept.ownCard !== null && (
          <span className="board-tile-own-art" data-own-art>
            <Art
              name={art.name}
              back={art.back}
              isToken={false}
              eager
              owner={o.owner}
              version="art_crop"
              className="board-tile-own-art-img"
            />
          </span>
        )}
        {o.isToken && !isFaceDownPermanent(o) && (
          // The printed frame of a token looks like a card's at this size: a stripe in the corner says it is one.
          <span className="board-tile-token-mark" data-token-mark>
            Token
          </span>
        )}
        {o.permanentCopy === true && !isFaceDownPermanent(o) && (
          // A copy of a permanent (a token copy, or a permanent under a copy effect): a stripe in the other top corner. A token copy has both stripes.
          <span className="board-tile-copy-mark" data-copy-mark>
            Copy
          </span>
        )}
        <span className="board-tile-name">{o.name}</span>
        {o.isToken && h >= 64 && (
          <span className="board-tile-token" data-token-line>
            {tokenLine(o)}
          </span>
        )}
        {chips.length + keptChips.length > 0 && (
          <span className="board-tile-kw">
            {chips.map((c) => (
              <span
                key={c.key}
                className={
                  c.restriction
                    ? 'board-kw board-kw-restrict'
                    : keptKeywords.has(c.key)
                      ? 'board-kw board-kw-kept'
                      : 'board-kw'
                }
                title={keptKeywords.has(c.key) ? `${c.full} (kept from ${o.name})` : c.full}
              >
                {c.short}
              </span>
            ))}
            {keptChips.map((c) => (
              <span key={c.key} className="board-kw board-kw-kept" title={c.full} data-kept-ability>
                {c.short}
              </span>
            ))}
          </span>
        )}
        <span className="board-tile-foot">
          <span className="board-tile-chips">
            {isFaceDownPermanent(o) && (
              <span
                className="board-flag"
                title={faceDownBadgeTitle(o)}
                data-face-down-flag={o.faceDownBy}
              >
                face down
              </span>
            )}
            {typeChange !== null && printedTypes !== undefined && (
              // Issue 838: the card drawn prints the old type line, so what an effect changed is marked on the tile.
              <span
                className="board-flag board-flag-type"
                title={`Type now: ${typeLine(o)}. ${typeChangeWords(typeChange)} (printed ${typeLine(printedTypes)}).`}
                data-type-change
              >
                {typeChangeMark(typeChange)}
              </span>
            )}
            {o.summoningSick && isCreatureView(o) && (
              <span className="board-flag" title="Summoning sick">
                zz
              </span>
            )}
            {o.ringBearer !== undefined && (
              <span
                className="board-flag board-flag-ring"
                title="Ring-bearer (CR 701.54): legendary, and can't be blocked by creatures with greater power. The Ring's other abilities are on its player's strip."
                data-ring-bearer={o.ringBearer}
              >
                <span aria-hidden="true">{'◎ '}</span>Ring-bearer
              </span>
            )}
            {o.goadedBy !== undefined && (
              <span
                className="board-flag board-flag-goad"
                title="Goaded (CR 701.15): attacks each combat if able, and attacks a player other than the one who goaded it if able. The card preview says who goaded it."
                data-goaded={o.goadedBy.join(',')}
              >
                goaded
              </span>
            )}
            {o.suspected === true && (
              <span
                className="board-flag board-flag-goad"
                title="Suspected (CR 701.60): has menace and can't block until it leaves the battlefield."
                data-suspected="true"
              >
                suspected
              </span>
            )}
            {o.monstrous === true && (
              <span
                className="board-flag board-flag-designation"
                title="Monstrous (CR 701.37): it stays monstrous until it leaves the battlefield, and its monstrosity ability does nothing more."
                data-monstrous="true"
              >
                monstrous
              </span>
            )}
            {o.renowned === true && (
              <span
                className="board-flag board-flag-designation"
                title="Renowned (CR 702.112): it stays renowned until it leaves the battlefield, and its renown ability does nothing more."
                data-renowned="true"
              >
                renowned
              </span>
            )}
            {o.pairedWith !== undefined && (
              <span
                className="board-flag board-flag-soulbond"
                title="Paired (CR 702.95): paired with another creature for as long as both stay creatures on the battlefield under their controller's control. See the card preview for which one."
                data-paired-with={o.pairedWith}
              >
                <span aria-hidden="true">{'⚭ '}</span>Paired
              </span>
            )}
            {o.pairedPhasedOut === true && (
              <span
                className="board-flag board-flag-soulbond"
                title="Paired, on hold (CR 702.95, 702.26): one of the two creatures is phased out. The pair stands, because phasing is not leaving the battlefield, but gives nothing until both are phased in, and neither can be paired with another creature."
                data-paired-phased-out
              >
                <span aria-hidden="true">{'⚭ '}</span>Pair on hold
              </span>
            )}
            {o.loyaltyUsed === true && (
              <span
                className="board-flag"
                title="A loyalty ability of this planeswalker was activated this turn: no other can be (CR 606.3)"
                data-loyalty-used
              >
                used
              </span>
            )}
            {o.controlEnds !== undefined && (
              <span
                className="board-flag"
                title="Controlled by the other player through an effect; the card preview says for how long"
                data-taken
              >
                taken
              </span>
            )}
            {o.isCommander && (
              <span className="board-flag board-flag-cmdr" title="Commander">
                C
              </span>
            )}
            {isCrewedVehicle(o) && (
              <span
                className="board-flag board-flag-crewed"
                title="Crewed: an artifact creature until end of turn"
              >
                crewed
              </span>
            )}
            {isBackFaceUp(o) && (
              <span className="board-flag" title="Back face up">
                back
              </span>
            )}
            {isMelded(o) && (
              <span className="board-flag" title={`Melded from ${meldedFrom(o)}`}>
                melded
              </span>
            )}
            {kickedWords(o) !== null && (
              <span
                className="board-flag"
                title={
                  o.kicks !== undefined && o.kicks > 1
                    ? `Entered from a spell kicked ${o.kicks} times`
                    : 'Entered from a kicked spell'
                }
              >
                {o.kicks !== undefined && o.kicks > 1 ? `K×${o.kicks}` : 'K'}
              </span>
            )}
            {alternative !== null && (
              <span
                className="board-flag"
                title={alternative.title}
                data-alternative={o.alternative}
              >
                {alternative.text}
              </span>
            )}
            {o.support === 'unsupported' && (
              <span className="board-flag board-flag-warn" title="Unsupported card">
                !
              </span>
            )}
            {sector !== null && (
              <span
                className="board-flag board-flag-sector"
                title={`This creature is ${sector.words}`}
                data-sector={o.sector}
              >
                {sector.text}
              </span>
            )}
            {chosen !== null && (
              <span className="board-flag board-flag-chosen" title={chosen.title} data-chosen>
                {chosen.short}
              </span>
            )}
            {lore !== null && (
              <span
                className="board-counter board-lore"
                title="Lore counters on this Saga, out of its final chapter number"
              >
                {lore}
              </span>
            )}
            {counters.map((c) => (
              <span key={c.name} className="board-counter" title={`${c.count} ${c.name} counter`}>
                {c.name} {c.count}
              </span>
            ))}
            {o.damage > 0 && (
              <span className="board-damage" title={`${o.damage} damage marked`}>
                -{o.damage}
              </span>
            )}
          </span>
          {stat !== null && <StatBadge object={o} stat={stat} against={against} />}
        </span>
      </span>
      {count > 1 && <span className="board-count">×{count}</span>}
      {role !== undefined && numbers.length > 0 && (
        <span className="board-pairs" aria-hidden="true" title={markerLabel(role)}>
          {role.kind === 'blocker' ? (
            role.pairs.map((p) => (
              <span key={p.attacker} className={`board-pair ${pairClass(p.number)}`}>
                {p.number}
              </span>
            ))
          ) : (
            <span
              className={`board-pair ${role.blocked ? pairClass(role.number ?? 1) : 'board-pair-open'}`}
            >
              {role.number}
            </span>
          )}
        </span>
      )}
      {role !== undefined && !(role.kind === 'blocker' && role.tentative) && (
        <span className={`board-ribbon board-ribbon-${role.kind}`} title={roleText(role)}>
          <b>{role.kind === 'attacker' ? 'Attacking' : 'Blocks'}</b>
          <i>{role.kind === 'attacker' ? role.target : role.blocks.join(', ')}</i>
        </span>
      )}
      {badge !== null && <span className="board-ibadge">{badge}</span>}
    </button>
  );
}
