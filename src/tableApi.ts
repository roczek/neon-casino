export const API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:4317'
export async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API}${path}`, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Nie udało się wykonać operacji.')
  return data
}
export const motionDelay = (ms: number) => new Promise<void>(resolve =>
  window.setTimeout(resolve, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms))
