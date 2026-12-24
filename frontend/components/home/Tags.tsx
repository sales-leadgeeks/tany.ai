/** Short facts such as a duration, price or technology. Renders nothing when empty. */
export function Tags({ items }: { items: (string | null | undefined)[] }) {
  const labels = [...new Set(items.filter(Boolean))];
  if (labels.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2 text-xs text-muted-foreground">
      {labels.map((label) => (
        <li key={label} className="rounded-full border border-border px-3 py-1">
          {label}
        </li>
      ))}
    </ul>
  );
}
