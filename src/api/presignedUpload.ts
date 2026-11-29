export async function uploadPresignedFile(url: string, fields: Record<string, string>, file: File): Promise<void> {
  if (!url || !fields || typeof fields !== 'object') throw new Error('Invalid upload authorization')
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.append(name, value)
  form.append('file', file)
  const response = await fetch(url, { method: 'POST', body: form })
  if (!response.ok) throw new Error(`Upload failed (${response.status})`)
}
