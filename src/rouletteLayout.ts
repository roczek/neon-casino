export type Bet = { type: string; numbers?: number[]; selection?: number; amount: number; win?: number }
export const betKey = (bet: Omit<Bet, 'amount'>) => `${bet.type}${bet.numbers ? `:${bet.numbers.join(',')}` : bet.selection ? `:${bet.selection}` : ''}`
export type Target = { key: string; label: string; type: string; numbers: number[]; desktop: [number, number]; mobile: [number, number] }
const point = (n: number, mobile = false): [number, number] => mobile
  ? [((n - 1) % 3 + .5) * 100 / 3, (Math.floor((n - 1) / 3) + .5) * 100 / 12]
  : [(Math.floor((n - 1) / 3) + .5) * 100 / 12, (2 - (n - 1) % 3 + .5) * 100 / 3]
const center = (numbers: number[], mobile: boolean): [number, number] => {
  const points = numbers.map(n => point(n, mobile))
  return [points.reduce((s,p) => s+p[0],0)/points.length, points.reduce((s,p) => s+p[1],0)/points.length]
}
export const tableTargets: Target[] = []
function target(type: string, numbers: number[], name: string) {
  tableTargets.push({ type, numbers, key: betKey({ type, numbers }), label: `${name} ${numbers.join(' / ')}`,
    desktop: type === 'street' ? [center(numbers, false)[0], 100] : center(numbers, false),
    mobile: type === 'street' ? [100, center(numbers, true)[1]] : center(numbers, true) })
}
for (let n = 1; n <= 36; n++) {
  target('straight', [n], 'Numer')
  if (n % 3 !== 0) target('split', [n, n+1], 'Split')
  if (n <= 33) target('split', [n,n+3], 'Split')
  if (n % 3 === 1) target('street', [n,n+1,n+2], 'Street')
  if (n % 3 !== 0 && n <= 32) target('corner', [n,n+1,n+3,n+4], 'Corner')
}
export function editBetMap(map: Record<string, number>, key: string, amount: number, limit = 1000) {
  if (!Number.isSafeInteger(amount) || amount < 0) return map
  const next = { ...map, [key]: amount }
  if (amount === 0) delete next[key]
  return Object.values(next).reduce((sum, n) => sum + n, 0) <= limit ? next : map
}
