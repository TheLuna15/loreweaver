import { db } from './db'
import { uid, now } from './utils'
import { compressImage } from './image'

const PREFIX = 'image://'

/** Guarda un archivo como imagen del capítulo. Devuelve id + blob URL para el editor. */
export async function saveChapterImage(
  chapterId: string,
  projectId: string,
  file: File,
): Promise<{ id: string; url: string }> {
  const id = uid()
  const blob = await compressImage(file)
  await db.images.add({ id, entryId: chapterId, projectId, blob, addedAt: now() })
  return { id, url: URL.createObjectURL(blob) }
}

/**
 * Hidrata un HTML guardado: `image://id` → blob URL, y `data:` (base64 viejo)
 * → se migra a la tabla images. Devuelve el mapa url→id para deshidratar al guardar.
 */
export async function hydrateChapterHtml(
  html: string,
  chapterId: string,
  projectId: string,
): Promise<{ html: string; blobToId: Map<string, string> }> {
  const blobToId = new Map<string, string>()
  if (!html) return { html, blobToId }
  const doc = new DOMParser().parseFromString(html, 'text/html')
  await Promise.all(
    Array.from(doc.querySelectorAll('img')).map(async (img) => {
      const src = img.getAttribute('src') || ''
      if (src.startsWith(PREFIX)) {
        const asset = await db.images.get(src.slice(PREFIX.length))
        if (!asset) return // imagen borrada: queda rota, el usuario la quita
        const url = URL.createObjectURL(asset.blob)
        blobToId.set(url, asset.id)
        img.setAttribute('src', url)
      } else if (src.startsWith('data:')) {
        try {
          const blob = await (await fetch(src)).blob()
          const id = uid()
          await db.images.add({ id, entryId: chapterId, projectId, blob, addedAt: now() })
          const url = URL.createObjectURL(blob)
          blobToId.set(url, id)
          img.setAttribute('src', url)
        } catch {}
      }
    }),
  )
  return { html: doc.body.innerHTML, blobToId }
}

/** Al revés: blob URL → `image://id`, para que NUNCA se guarde una url temporal. */
export function dehydrateChapterHtml(
  html: string,
  blobToId: Map<string, string>,
): string {
  if (!html) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('img').forEach((img) => {
    const id = blobToId.get(img.getAttribute('src') || '')
    if (id) img.setAttribute('src', PREFIX + id)
  })
  return doc.body.innerHTML
}

/** Para exportar: `image://id` → base64 (el archivo debe ser autónomo). */
export async function resolveImagesForExport(html: string): Promise<string> {
  if (!html) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  await Promise.all(
    Array.from(doc.querySelectorAll('img')).map(async (img) => {
      const src = img.getAttribute('src') || ''
      if (!src.startsWith(PREFIX)) return
      const asset = await db.images.get(src.slice(PREFIX.length))
      if (!asset) {
        img.remove()
        return
      }
      img.setAttribute('src', await blobToDataURL(asset.blob))
    }),
  )
  return doc.body.innerHTML
}

function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

/**
 * Word no soporta WebP: re-codifica las data:image/webp a PNG para el .doc.
 * (Chrome decodifica WebP sin problema, por eso HTML/PDF exportados sí se ven.)
 */
export async function convertWebPToPng(html: string): Promise<string> {
  if (!html.includes('data:image/webp')) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  await Promise.all(
    Array.from(doc.querySelectorAll('img'))
      .filter((img) =>
        (img.getAttribute('src') || '').startsWith('data:image/webp'),
      )
      .map(async (img) => {
        try {
          const bitmap = await createImageBitmap(
            await (await fetch(img.getAttribute('src') as string)).blob(),
          )
          const canvas = document.createElement('canvas')
          canvas.width = bitmap.width
          canvas.height = bitmap.height
          canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
          bitmap.close()
          img.setAttribute('src', canvas.toDataURL('image/png'))
        } catch {
          /* si algo falla, deja la imagen como estaba */
        }
      }),
  )
    return doc.documentElement.outerHTML
}