import type { InspectResult } from '~/pages/api/inspect'

export const fetchInspect = async (url: string): Promise<InspectResult> => {
  const res = await fetch(`/api/inspect?u=${encodeURIComponent(url)}`)
  const json = await res.json()
  if (!res.ok) {
    throw new Error(json?.error ?? 'Could not load sizes')
  }
  return json as InspectResult
}

export const inspectQuery = (url: string) => ({
  queryKey: ['inspect', url] as const,
  queryFn: () => fetchInspect(url)
})
