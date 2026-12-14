// Shrink a chosen photo to a 256x256 square JPEG before upload.
//
// A phone photo is 3-10 MB; an avatar never shows larger than ~80 px.
// Resizing in the browser keeps uploads fast on mobile data and the stored
// image small (~20-60 KB), and the backend never has to decode images.

const SIZE = 256
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024 // refuse absurdly large files up front

export async function toAvatarDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file (JPEG, PNG or WebP).')
  if (file.size > MAX_PHOTO_BYTES) throw new Error('That photo is larger than 15 MB.')

  let bitmap: ImageBitmap
  try {
    // imageOrientation: rotate phone photos the way they were taken.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('This image could not be read. Try a JPEG or PNG.')
  }

  // Centre crop to a square, so faces aren't squashed.
  const side = Math.min(bitmap.width, bitmap.height)
  const sx = (bitmap.width - side) / 2
  const sy = (bitmap.height - side) / 2

  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Your browser could not process the image.')
  ctx.fillStyle = '#ffffff' // transparent PNGs would turn black as JPEG
  ctx.fillRect(0, 0, SIZE, SIZE)
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, SIZE, SIZE)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.85)
}
