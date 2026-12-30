/** Ascending years as text: runs become ranges, gaps stay visible. [2022, 2024, 2025] -> "2022, 2024–2025". */
export function formatYears(years: number[], sep = ', '): string {
  const runs: [number, number][] = []
  for (const y of years) {
    const last = runs.at(-1)
    if (last && y === last[1] + 1) last[1] = y
    else runs.push([y, y])
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(sep)
}
