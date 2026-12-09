import { db, newId } from '../../db'
import type { MediaItem, MediaKind } from '../../types'
import type { MediaResult } from './media'

export async function addMedia(r: Omit<MediaResult, 'externalId'> & { externalId?: string }, status: MediaItem['status'] = 'want'): Promise<string> {
  const now = Date.now()
  const item: MediaItem = {
    id: newId(),
    kind: r.kind,
    title: r.title.trim(),
    creator: r.creator || undefined,
    year: r.year || undefined,
    poster: r.poster || undefined,
    externalId: r.externalId || undefined,
    status,
    createdAt: now,
    updatedAt: now,
  }
  await db.media.add(item)
  return item.id
}

export async function updateMedia(id: string, patch: Partial<Pick<MediaItem, 'status' | 'rating' | 'notes' | 'kind' | 'title'>>): Promise<void> {
  await db.media.update(id, { ...patch, updatedAt: Date.now() })
}

export function kindForList(kind: 'watch' | 'read'): MediaKind {
  return kind === 'read' ? 'book' : 'movie'
}
