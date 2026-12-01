const maxAttachmentBytes = 2 * 1024 * 1024

export async function readOptionalAttachment(file) {
  if (!file?.name) return undefined
  if (!file.size) throw new Error('Choose a nonempty attachment.')
  if (file.size > maxAttachmentBytes) throw new Error('Attachments must be 2 MB or smaller.')

  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ name: file.name, data: reader.result.split(',')[1] })
    reader.onerror = () =>
      reject(new Error('Could not read the attachment. Choose the file again.'))
    reader.readAsDataURL(file)
  })
}
