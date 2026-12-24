/** Case- and accent-insensitive match of every word in the query. */
export function matchesSearch(query: string, ...fields: (string | string[] | null | undefined)[]): boolean {
  const normalize = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const haystack = normalize(fields.flat().filter(Boolean).join(" "));
  return normalize(query)
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}
