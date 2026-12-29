import { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import {voiceLabels,type MerchantLanguage} from './merchantLanguage'

async function voice(body: object) {
  const response = await fetch('/api/voice', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Voice unavailable. Please type.')
  return data
}

export function VoiceButton({
  onTranscript,
  language = 'en',
  storeSlug,
}: {
  onTranscript: (value: string) => void
  language?: MerchantLanguage
  storeSlug?: string
}) {
  const labels = voiceLabels[language]
  const [available,enable] = useState(false)
  const [state,setState] = useState('idle')
  const [seconds,tick] = useState(0)
  const [message,notify] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const live = useRef(false)
  useEffect(()=>{
    live.current = true
    if (typeof MediaRecorder !== 'undefined' && navigator.mediaDevices)
      voice({action:'available',...(storeSlug?{storeSlug}:{})}).then(data=>{if(live.current) enable(data.available)}).catch(()=>{})
    return ()=>{
      live.current = false
      if (recorder.current?.state === 'recording') recorder.current.stop()
    }
  },[storeSlug])
  async function toggle() {
    if (recorder.current?.state === 'recording') {recorder.current.stop(); return}
    setState('starting')
    notify('')
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio:true})
      if (!live.current) {stream.getTracks().forEach(t=>t.stop()); return}
      const mic = new MediaRecorder(stream,{audioBitsPerSecond:32000})
      const chunks:Blob[] = []
      recorder.current = mic
      mic.ondataavailable = event=>chunks.push(event.data)
      mic.start()
      tick(0)
      setState('recording')
      const timer = window.setInterval(()=>tick(n=>n+1),1000)
      const stop = window.setTimeout(()=>{if(mic.state==='recording') mic.stop()},30000)
      mic.onstop = async ()=>{
        clearInterval(timer)
        clearTimeout(stop)
        mic.stream.getTracks().forEach(t=>t.stop())
        if (!live.current) return
        setState('processing')
        try {
          const blob = new Blob(chunks)
          if (!blob.size) throw Error('Empty recording. Try again or type.')
          const reader = new FileReader()
          const audio = await new Promise<string>((resolve,reject)=>{
            reader.onload=()=>resolve(String(reader.result).split(',')[1])
            reader.onerror=()=>reject(Error('Could not read recording.'))
            reader.readAsDataURL(blob)
          })
          const data = await voice({audio,mime:mic.mimeType.split(';')[0],...(storeSlug?{storeSlug}:{})})
          if(live.current) onTranscript(data.transcript)
        } catch(error) {if(live.current) notify((error as Error).message)}
        finally {if(live.current) setState('idle')}
      }
    } catch {
      stream?.getTracks().forEach(t=>t.stop())
      if(live.current) {notify('Microphone unavailable. Check microphone permission or type.'); setState('idle')}
    }
  }
  return <div className="voice-control"><button type="button" disabled={!available || ['starting','processing'].includes(state)} title={!available ? labels.fallback : undefined} onClick={toggle}>
    {state==='recording'?<Square size={16}/>:<Mic size={16}/>}
    {state==='recording'?labels.stop+' · '+seconds+' s':state==='processing'?labels.processing:state==='starting'?labels.opening:labels.record}
  </button>{message && <small role="status">{message}</small>}</div>
}
