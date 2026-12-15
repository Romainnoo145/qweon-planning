/** Only provider locations are deduplicated. Business task IDs never pass through this map. */
export class MatrixPoints {
  points: [number, number][] = []
  private indices = new Map<string, number>()
  index(point: [number, number]): number {
    const normalized: [number, number] = [Number(point[0].toFixed(6)), Number(point[1].toFixed(6))]
    const key = normalized.join(',')
    const existing = this.indices.get(key)
    if (existing !== undefined) return existing
    const index = this.points.length
    this.points.push(normalized)
    this.indices.set(key, index)
    return index
  }
}
