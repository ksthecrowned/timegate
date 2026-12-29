const MAX_SIDE = 1280

/**
 * Photo de téléphone → JPEG léger et remis à l'endroit : envoi rapide même en réseau faible,
 * et la position GPS cachée dans l'image ne part pas. En cas d'échec, on envoie l'original.
 */
export async function lightenPhoto(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))
    return blob ? new File([blob], 'visage.jpg', { type: 'image/jpeg' }) : file
  } catch {
    return file
  }
}
