import type { Action, PendingDecision } from '@commander-arena/engine';
import { ManaSymbol } from '../mana';
import { AbilityChooser } from './AbilityChooser';
import { ExilePopover } from './ExilePopover';
import { type Index, nameOf } from './lookup';
import { comboListText, comboText, lifeCostOf, lifeNote } from './mana-choice';
import { Popover } from './Popover';
import {
  setTapColor,
  setTapCombination,
  setTapExtra,
  setTapRemoved,
  setTapSacrifice,
  setTapTapped,
} from './payment';
import { clickOutcome } from './priority';
import { TapManyPopover } from './TapManyPopover';
import type { UiState } from './ui-state';

/**
 * The popover that asks which color of mana (or which ability) a source should use: at priority
 * for a mana ability with a choice, and while paying manually for a source of any color.
 */
export function ChooserPopover({
  pending,
  ui,
  act,
  update,
  close,
  index,
}: {
  pending: PendingDecision;
  ui: UiState;
  act: (action: Action) => void;
  update: (change: (ui: UiState) => UiState) => void;
  close: () => void;
  /** The objects of the view, to name the abilities in the menu. */
  index?: Index;
}) {
  const anchor = ui.chooser;
  if (anchor === null) return null;
  const closeButton = (
    <button type="button" className="dec-chip" aria-label="Close" onClick={close}>
      ×
    </button>
  );
  if (pending.kind === 'payMana') {
    const sources = pending.manaSources;
    // The colors the engine offers for the ability being asked about, in its order.
    const ability = sources.find(
      (s) => s.object === anchor.object && s.abilityIndex === anchor.abilityIndex,
    );
    const colors = ability?.colors ?? [];
    const combinations = ability?.combinations ?? [];
    // CR 605.1b, 106.1b: the colors "adds an additional one mana of any color" on the land may add: asked after what the source makes itself.
    const extras = ability?.extraColors ?? [];
    // D-222 (CR 601.2b): "Sacrifice a Spirit: Add {R}.": the player chooses the permanent first; an ability that also asks a color asks it next.
    const gives = ability?.sacrifices ?? [];
    if (gives.length > 1 && anchor.sacrifice === undefined) {
      const asksMore = colors.length > 1 || combinations.length > 1 || extras.length > 1;
      return (
        <Popover anchor={anchor} className="dec-ability-chooser">
          <legend className="dec-popover-title">Sacrifice which permanent?</legend>
          <ul className="dec-ability-list">
            {gives.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  className="dec-chip"
                  onClick={() =>
                    update((u) =>
                      asksMore
                        ? { ...u, chooser: { ...anchor, sacrifice: id } }
                        : {
                            ...u,
                            taps: setTapSacrifice(
                              u.taps,
                              sources,
                              anchor.object,
                              anchor.abilityIndex ?? 0,
                              id,
                            ),
                            chooser: null,
                          },
                    )
                  }
                >
                  {index === undefined ? id : nameOf(index, id)}
                </button>
              </li>
            ))}
            <li>{closeButton}</li>
          </ul>
        </Popover>
      );
    }
    // D-625 (CR 601.2b): "{T}, Tap an untapped creature you control: Add ...": the player chooses the permanent to tap, then (when it is asked) the color.
    const taps = ability?.tappables ?? [];
    if (taps.length > 1 && anchor.tapped === undefined) {
      const asksMore = colors.length > 1 || combinations.length > 1 || extras.length > 1;
      return (
        <Popover anchor={anchor} className="dec-ability-chooser">
          <legend className="dec-popover-title">Tap which permanent?</legend>
          <ul className="dec-ability-list">
            {taps.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  className="dec-chip"
                  onClick={() =>
                    update((u) =>
                      asksMore
                        ? { ...u, chooser: { ...anchor, tapped: id } }
                        : {
                            ...u,
                            taps: setTapTapped(
                              u.taps,
                              sources,
                              anchor.object,
                              anchor.abilityIndex ?? 0,
                              id,
                            ),
                            chooser: null,
                          },
                    )
                  }
                >
                  {index === undefined ? id : nameOf(index, id)}
                </button>
              </li>
            ))}
            <li>{closeButton}</li>
          </ul>
        </Popover>
      );
    }
    // CR 118.3, 122.1 (Mage-Ring Network): "Remove any number of storage counters from this land": the player chooses how many, one to all of them; the mana is that many.
    const upTo = ability?.removeUpTo ?? 0;
    if (upTo > 1) {
      return (
        <Popover anchor={anchor}>
          <legend className="dec-popover-title">Remove how many counters?</legend>
          <div className="dec-popover-row">
            {Array.from({ length: upTo }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                className="dec-chip dec-chip-mana"
                aria-label={`Remove ${n} ${n === 1 ? 'counter' : 'counters'}`}
                onClick={() =>
                  update((u) => ({
                    ...u,
                    taps: setTapRemoved(
                      u.taps,
                      sources,
                      anchor.object,
                      anchor.abilityIndex ?? 0,
                      n,
                    ),
                    chooser: null,
                  }))
                }
              >
                {n}
              </button>
            ))}
            {closeButton}
          </div>
        </Popover>
      );
    }
    const life = lifeCostOf(index?.get(anchor.object), colors[0] ?? null, combinations[0]);
    // The color or combination of the source is asked first; the additional mana is asked once it is chosen (or at once for a source with nothing else to ask).
    const asksOwnNow =
      (colors.length > 1 || combinations.length > 1) &&
      anchor.color === undefined &&
      anchor.combination === undefined;
    if (extras.length > 1 && !asksOwnNow) {
      return (
        <Popover anchor={anchor}>
          <legend className="dec-popover-title">Additional mana of which color?</legend>
          <div className="dec-popover-row">
            {extras.map((extra) => (
              <button
                key={extra.join('')}
                type="button"
                className="dec-chip dec-chip-mana"
                aria-label={`Add an additional ${extra.join('')}`}
                onClick={() =>
                  update((u) => ({
                    ...u,
                    taps: setTapExtra(
                      u.taps,
                      sources,
                      anchor.object,
                      anchor.abilityIndex ?? 0,
                      extra,
                      {
                        ...(anchor.color === undefined ? {} : { color: anchor.color }),
                        ...(anchor.combination === undefined
                          ? {}
                          : { combination: anchor.combination }),
                        ...(anchor.sacrifice === undefined ? {} : { sacrifice: anchor.sacrifice }),
                        ...(anchor.tapped === undefined ? {} : { tapped: anchor.tapped }),
                      },
                    ),
                    chooser: null,
                  }))
                }
              >
                <ManaSymbols symbols={extra} />
              </button>
            ))}
            {closeButton}
          </div>
        </Popover>
      );
    }
    if (combinations.length > 0) {
      return (
        <Popover anchor={anchor}>
          <legend className="dec-popover-title">Add {comboListText(combinations)}?</legend>
          <div className="dec-popover-row">
            {combinations.map((combination) => (
              <button
                key={combination.join('')}
                type="button"
                className="dec-chip dec-chip-mana"
                aria-label={`Add ${comboText(combination)}`}
                onClick={() =>
                  update((u) =>
                    extras.length > 1
                      ? { ...u, chooser: { ...anchor, combination } }
                      : {
                          ...u,
                          taps: setTapCombination(
                            u.taps,
                            sources,
                            anchor.object,
                            anchor.abilityIndex ?? 0,
                            combination,
                            anchor.sacrifice,
                            anchor.tapped,
                          ),
                          chooser: null,
                        },
                  )
                }
              >
                <ManaSymbols symbols={combination} />
              </button>
            ))}
            {closeButton}
          </div>
        </Popover>
      );
    }
    return (
      <Popover anchor={anchor}>
        <legend className="dec-sr">Choose a color of mana</legend>
        <div className="dec-popover-row">
          {colors.map((color) => (
            <button
              key={color}
              type="button"
              className="dec-chip dec-chip-mana"
              aria-label={`Add ${color}${life > 0 ? ` (${lifeNote(life).toLowerCase()})` : ''}`}
              onClick={() =>
                update((u) =>
                  extras.length > 1
                    ? { ...u, chooser: { ...anchor, color } }
                    : {
                        ...u,
                        taps: setTapColor(
                          u.taps,
                          sources,
                          anchor.object,
                          anchor.abilityIndex ?? 0,
                          color,
                          anchor.sacrifice,
                          anchor.tapped,
                        ),
                        chooser: null,
                      },
                )
              }
            >
              <ManaSymbol symbol={color} />
              {life > 0 && <span className="dec-chip-note">{`-${life} life`}</span>}
            </button>
          ))}
          {closeButton}
        </div>
      </Popover>
    );
  }
  if (pending.kind !== 'priority') return null;
  const outcome = clickOutcome(pending, anchor.object, index);
  if (outcome.kind === 'menu') {
    return (
      <AbilityChooser
        items={outcome.items}
        anchor={anchor}
        pick={(i) => act(i.action)}
        close={close}
      />
    );
  }
  if (outcome.kind === 'tapMany') {
    return (
      <TapManyPopover
        anchor={anchor}
        ask={outcome}
        life={lifeCostOf(index?.get(anchor.object), null)}
        index={index}
        act={act}
        close={close}
      />
    );
  }
  if (outcome.kind !== 'choose') return null;
  // CR 118.3: the cards a cost "Exile seven cards from your graveyard" exiles are named in a form of their own.
  const exiling = anchor.exiling
    ? outcome.choices.find(
        (c) => c.exileCandidates !== undefined && c.action.abilityIndex === anchor.abilityIndex,
      )
    : undefined;
  if (exiling !== undefined) {
    return <ExilePopover anchor={anchor} choice={exiling} index={index} act={act} close={close} />;
  }
  // A filter land asks which combination, in words as well as symbols (D-099). Its plain tap, which
  // the view does not say what it makes, is a button of its own and is left out of the sentence.
  const asksCombination = outcome.choices.some((c) => c.combination !== undefined);
  // CR 605.1b, 106.1b: a land with "adds an additional one mana of any color" on it asks the color of the additional mana too.
  const asksExtra = outcome.choices.some((c) => c.extraColors !== undefined);
  const wanted = outcome.choices.flatMap((c) =>
    c.combination !== undefined ? [c.combination] : c.color === null ? [] : [[c.color]],
  );
  return (
    <Popover anchor={anchor}>
      {outcome.choices.some((c) => c.discardsHand === true) ? (
        <legend className="dec-popover-title">Discard your hand for which mana?</legend>
      ) : asksCombination ? (
        <legend className="dec-popover-title">Add {comboListText(wanted)}?</legend>
      ) : asksExtra ? (
        <legend className="dec-popover-title">Additional mana of which color?</legend>
      ) : (
        <legend className="dec-sr">Choose mana</legend>
      )}
      <div className="dec-popover-row">
        {outcome.choices.map((c) => (
          <button
            key={`${c.action.abilityIndex}-${c.combination?.join('') ?? c.color ?? 'x'}-${c.extraColors?.join('') ?? ''}-${c.sacrifice ?? ''}-${c.discard ?? ''}-${c.tapped ?? ''}-${c.removed ?? ''}-${c.action.sacrificedMany?.length ?? ''}`}
            type="button"
            className="dec-chip dec-chip-mana"
            aria-label={`${c.discardName !== undefined ? `${c.label}, discarding ${c.discardName}` : c.sacrificeName !== undefined ? `${c.label}, sacrificing ${c.sacrificeName}` : c.tappedName !== undefined ? `${c.label}, tapping ${c.tappedName}` : c.label}${c.life > 0 ? ` (${lifeNote(c.life).toLowerCase()})` : ''}${c.discardsHand === true ? ' (discard your hand)' : ''}`}
            title={c.life > 0 ? lifeNote(c.life) : undefined}
            onClick={() =>
              c.exileCandidates === undefined
                ? act(c.action)
                : update((u) => ({
                    ...u,
                    chooser: { ...anchor, abilityIndex: c.action.abilityIndex, exiling: true },
                  }))
            }
          >
            {c.action.sacrificedMany !== undefined ? (
              // CR 107.3: a cost "Sacrifice X ...": one button for each number and color.
              <>
                Sacrifice {c.action.sacrificedMany.length}
                {c.color === null ? null : <ManaSymbol symbol={c.color} />}
              </>
            ) : c.sacrificeName !== undefined ? (
              <>
                Sacrifice {c.sacrificeName}
                {c.color === null ? null : <ManaSymbol symbol={c.color} />}
              </>
            ) : c.discardName !== undefined ? (
              <>
                Discard {c.discardName}
                {c.color === null ? null : <ManaSymbol symbol={c.color} />}
              </>
            ) : c.tappedName !== undefined ? (
              <>
                Tap {c.tappedName}
                {c.color === null ? null : <ManaSymbol symbol={c.color} />}
              </>
            ) : c.combination !== undefined ? (
              <ManaSymbols symbols={c.combination} />
            ) : c.color === null && c.extraColors === undefined ? (
              c.label
            ) : c.color === null ? null : (
              <ManaSymbol symbol={c.color} />
            )}
            {c.extraColors === undefined ? null : (
              <span className="dec-chip-note">
                +<ManaSymbols symbols={c.extraColors} />
              </span>
            )}
            {c.life > 0 && <span className="dec-chip-note">{`-${c.life} life`}</span>}
          </button>
        ))}
        {closeButton}
      </div>
    </Popover>
  );
}

/** Several mana symbols in a row, as a combination reads: {R}{W}. */
function ManaSymbols({ symbols }: { symbols: readonly string[] }) {
  return (
    <span className="dec-symbols">
      {symbols.map((symbol, i) => (
        // A combination can repeat a color ({R}{R}), so the position is the only stable key.
        // biome-ignore lint/suspicious/noArrayIndexKey: positional list of symbols
        <ManaSymbol key={i} symbol={symbol} />
      ))}
    </span>
  );
}
