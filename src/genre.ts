export const GENRES = ["essay", "column", "report", "blog", "abstract"] as const
export type Genre = (typeof GENRES)[number]

export function isGenre(value: unknown): value is Genre {
  return typeof value === "string" && (GENRES as readonly string[]).includes(value)
}

export function assertGenre(value: unknown, fallback: Genre = "essay"): Genre {
  if (value === undefined || value === null || value === "") return fallback
  if (!isGenre(value)) throw new Error(`invalid genre: ${JSON.stringify(value)} (allowed: ${GENRES.join(", ")})`)
  return value
}
