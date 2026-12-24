export type RawSearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Reads the q and page parameters of an admin list page. */
export async function readListParams(searchParams: RawSearchParams) {
  const raw = await searchParams;
  const first = (key: string) => {
    const value = raw[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const page = Number.parseInt(first("page"), 10);
  return { q: first("q").slice(0, 200), page: Number.isFinite(page) && page > 0 ? page : 1, first };
}
