'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useAtom } from 'jotai'
import { useState } from 'react'
import { toast } from 'sonner'
import { slugsAtom } from './atoms'
import { normalizeStoreId, storeDisplayLabel } from './store-id'

/** Verifies any pasted store domain or catalog URL and adds it as a brand. */
export function useAddBrand() {
  const [slugs, setSlugs] = useAtom(slugsAtom)
  const [adding, setAdding] = useState(false)
  const queryClient = useQueryClient()

  const addBrand = async (raw: string) => {
    const v = raw.trim()

    if (!v || adding) {
      return null
    }

    const normalized = normalizeStoreId(v)
    const existing = Object.keys(slugs).find(
      s => s === v || (normalized && normalizeStoreId(s) === normalized)
    )

    if (existing) {
      if (slugs[existing]) {
        toast.info('Already added', {
          description: storeDisplayLabel(existing)
        })

        return existing
      }

      // Exists but switched off — flip it back on instead of re-verifying.
      setSlugs(s => ({ ...s, [existing]: true }))
      toast.success('Store added', { description: storeDisplayLabel(existing) })

      return existing
    }

    setAdding(true)
    const id = toast.loading('Checking store…', {
      description: normalized || v
    })

    try {
      const res = await fetch(`/api/verify?u=${encodeURIComponent(v)}`)
      const json = (await res.json().catch(() => null)) as {
        slug?: string
        name?: string
        error?: string
      } | null

      if (!res.ok || !json?.slug) {
        throw new Error(json?.error ?? "Couldn't read products from that store")
      }

      const resolvedSlug = json.slug
      const label = json.name ?? storeDisplayLabel(resolvedSlug)

      if (json.name) {
        queryClient.setQueryData(['brand-meta', resolvedSlug], {
          name: json.name
        })
      }

      setSlugs(s => ({ ...s, [resolvedSlug]: true }))
      toast.success('Store added', { id, description: label })

      return resolvedSlug
    } catch (err) {
      toast.error("Couldn't add store", {
        id,
        description:
          err instanceof Error ? err.message : `Couldn't verify “${v}”`
      })

      return null
    } finally {
      setAdding(false)
    }
  }

  return { addBrand, adding }
}
