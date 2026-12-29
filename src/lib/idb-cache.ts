import type { StoreCatalog } from './catalog-types'

const DB_NAME = 'shopwnt-catalog-cache-v1'
const STORE_NAME = 'catalogs'
const DB_VERSION = 1

export interface CachedCatalogEntry {
  storeId: string
  etag: string
  fetchedAt: number
  savedAt: number
  catalog: StoreCatalog
}

let dbPromise: Promise<IDBDatabase | null> | null = null

const openDb = (): Promise<IDBDatabase | null> => {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null)
  }

  if (dbPromise) return dbPromise

  dbPromise = new Promise<IDBDatabase | null>(resolve => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION)

      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'storeId' })
        }
      }

      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })

  return dbPromise
}

export const getCachedCatalog = async (
  storeId: string
): Promise<CachedCatalogEntry | null> => {
  const db = await openDb()
  if (!db) return null

  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(storeId)
      req.onsuccess = () => resolve((req.result as CachedCatalogEntry) ?? null)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export const setCachedCatalog = async (
  catalog: StoreCatalog
): Promise<void> => {
  const db = await openDb()
  if (!db) return

  const entry: CachedCatalogEntry = {
    storeId: catalog.store.id,
    etag: catalog.etag,
    fetchedAt: catalog.fetchedAt,
    savedAt: Date.now(),
    catalog
  }

  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(entry)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}

export const pruneCachedCatalogs = async (maxEntries = 32): Promise<void> => {
  const db = await openDb()
  if (!db) return

  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      const req = store.getAll()

      req.onsuccess = () => {
        const entries = (req.result as CachedCatalogEntry[]) ?? []
        if (entries.length <= maxEntries) return
        entries.sort((a, b) => a.savedAt - b.savedAt)
        const toDrop = entries.slice(0, entries.length - maxEntries)
        for (const item of toDrop) {
          store.delete(item.storeId)
        }
      }

      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}
