export type Row = { top: number; bottom: number }

export function findBreaks(
  columns: Row[][],
  height: number,
  pageHeight: number
) {
  const breaks = [columns.map(() => 0)]
  while (true) {
    const start = Math.min(...breaks[breaks.length - 1])
    const end = start + pageHeight
    if (end >= height) return [...breaks, columns.map(() => height)]
    breaks.push(
      columns.map(
        rows =>
          rows.find(
            ({ top, bottom }) => top > start && top < end && bottom > end
          )?.top ?? end
      )
    )
  }
}
