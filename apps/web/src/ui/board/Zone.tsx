/**
 * An outlined zone of a mat with its name on the outline, as printed on a playmat: a fieldset, whose
 * legend breaks the outline by itself, so the name needs no ground of its own and lies on whatever the
 * mat shows there (its colour fades toward the border). `label` replaces the plain name, for a zone
 * whose name is a button (the command zone opens on it).
 */
import type { ReactNode } from 'react';

export function Zone({
  name,
  className,
  label,
  children,
  ...data
}: {
  readonly name: string;
  readonly className?: string;
  readonly label?: ReactNode;
  readonly children: ReactNode;
  readonly [data: `data-${string}`]: string | number | undefined;
}) {
  return (
    <fieldset
      className={`board-zone${className === undefined ? '' : ` ${className}`}`}
      data-zone-name={name}
      {...data}
    >
      <legend className="board-zone-name">{label ?? name}</legend>
      {children}
    </fieldset>
  );
}
