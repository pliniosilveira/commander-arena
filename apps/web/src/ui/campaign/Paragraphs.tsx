/** Claude's story text as paragraphs, split at blank lines and drawn as text (never as HTML). */
export function Paragraphs({ text, className }: { text: string; className?: string }) {
  const parts = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== '');
  return (
    <div className={className}>
      {parts.map((p, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed text's paragraphs
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}
