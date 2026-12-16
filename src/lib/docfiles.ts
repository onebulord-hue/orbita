import { supabase } from './supabase'
import { filePath, type DocFile } from '../../supabase/functions/_shared/docs.ts'

export const MAX_FILE = 25 * 1024 * 1024
let uid: string | null = null
async function userId() {
  if (!uid) uid = (await supabase.auth.getUser()).data.user?.id || null
  if (!uid) throw new Error('Entre de novo na sua conta.')
  return uid
}

/** envia o arquivo para a pasta privada do usuário (docs/<user>/<documento>/…) */
export async function uploadDocFile(docId: string, file: File): Promise<DocFile> {
  if (file.size > MAX_FILE) throw new Error('Arquivo maior que 25 MB.')
  const path = filePath(await userId(), docId, file.name || 'arquivo')
  const { error } = await supabase.storage.from('docs').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false })
  if (error) throw new Error(error.message)
  return { path, name: file.name || 'arquivo', mime: file.type || undefined, size: file.size }
}

const urls = new Map<string, { url: string; at: number }>()
/** link temporário (1 hora) para ver/baixar */
export async function docFileUrl(path: string, download?: string) {
  const k = path + (download || '')
  const c = urls.get(k)
  if (c && Date.now() - c.at < 50 * 60e3) return c.url
  const { data, error } = await supabase.storage.from('docs').createSignedUrl(path, 3600, download ? { download } : undefined)
  if (error || !data) throw new Error(error?.message || 'Arquivo não encontrado')
  urls.set(k, { url: data.signedUrl, at: Date.now() })
  return data.signedUrl
}

export async function removeDocFile(path?: string) {
  if (path) await supabase.storage.from('docs').remove([path])
}

export const isImage = (f?: DocFile) => !!f && (/^image\//.test(f.mime || '') || /\.(jpe?g|png|webp|gif|heic)$/i.test(f.name))
export const isPdf = (f?: DocFile) => !!f && (f.mime === 'application/pdf' || /\.pdf$/i.test(f.name))
export const fileSize = (n?: number) => (!n ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`)
