/** Two letters that stand in for a missing photo. */
export function initialsFromName(name: string): string {
  if (!name) return "TA";
  const tokens = name.trim().split(/\s+/);
  if (tokens.length === 1) {
    return tokens[0].slice(0, 2).toUpperCase();
  }
  return (tokens[0][0] + tokens[1][0]).toUpperCase();
}
