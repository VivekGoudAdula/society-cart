import type { IncomingMessage, ServerResponse } from 'node:http'
import { clientIp, createRateLimiter } from './public-store'

const allowPublicVoice = createRateLimiter(12)

export async function voiceRequest(
  req: IncomingMessage,
  res: ServerResponse,
  authorizePublic?: (storeSlug: string) => Promise<boolean>,
) {
  function reply(status: number, data: object) {
    res.writeHead(status, {'Content-Type':'application/json'})
    res.end(JSON.stringify(data))
  }
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length >= 1500000) return reply(413,{error:'Please record a shorter clip.'})
    chunks.push(chunk)
  }
  let data
  try { data = JSON.parse(Buffer.concat(chunks).toString()) }
  catch { return reply(400,{error:'Invalid recording.'}) }
  if (authorizePublic) {
    const slug = typeof data?.storeSlug === 'string' ? data.storeSlug.trim().toLowerCase() : ''
    if (!slug || !(await authorizePublic(slug))) return reply(403, { error: 'Sign in as the store owner.' })
    if (data?.action !== 'available' && !allowPublicVoice(clientIp(req))) {
      return reply(429, { error: 'Please wait a minute before recording again.' })
    }
  }
  const key = process.env.SARVAM_API_KEY?.trim()
  if (data?.action === 'available') return reply(200,{available:Boolean(key)})
  if (!key) return reply(503,{error:'Voice is unavailable. Please type your entry.'})
  if (typeof data?.audio !== 'string' || !data.audio || !['audio/webm','audio/mp4','audio/ogg','audio/wav'].includes(data.mime))
    return reply(400,{error:'Please record a new audio clip.'})
  const form = new FormData()
  const bytes = Uint8Array.from(Buffer.from(data.audio,'base64'))
  if (!bytes.length) return reply(400,{error:'The recording was empty.'})
  form.append('file',new Blob([bytes],{type:data.mime}), 'clip.'+data.mime.split('/')[1])
  form.append('model','saaras:v3')
  form.append('mode','transcribe')
  try {
    const result = await fetch('https://api.sarvam.ai/speech-to-text',{method:'POST',headers:{'api-subscription-key':key},body:form,signal:AbortSignal.timeout(18000)})
    if (!result.ok) throw Error()
    const {transcript} = await result.json()
    if (typeof transcript !== 'string' || !transcript.trim()) return reply(422,{error:'No words heard. Try again or type.'})
    reply(200,{transcript})
  } catch { reply(502,{error:'Transcription unavailable. Try again or type.'}) }
}
