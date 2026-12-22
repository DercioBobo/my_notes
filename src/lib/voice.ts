import { isTauri } from './platform'

/**
 * Speaking into the capture bar, with the browser's speech recognition (Chrome and Edge on
 * computers and Android, Safari on iPhone). Chrome sends the sound to Google to turn it into text.
 * The Windows desktop app has none (its WebView2 can't reach a speech service), so no button there.
 */

interface RecognitionResult {
  isFinal: boolean
  0: { transcript: string }
}
interface RecognitionEvent {
  resultIndex: number
  results: ArrayLike<RecognitionResult>
}
interface Recognition {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionCtor = new () => Recognition

function ctor(): RecognitionCtor | null {
  if (typeof window === 'undefined' || isTauri) return null
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor
    webkitSpeechRecognition?: RecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export const voiceAvailable = () => ctor() !== null

const NUMBER_WORDS: Record<string, string> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
}

/**
 * Speech engines write times their own way: "9 a.m.", "9:00 p.m.", "nine o'clock", "at 9".
 * This turns them into what the capture bar reads ("9am", "9pm", "9:00").
 * "at 9" alone (no am/pm) becomes 9:00, since a spoken "at 9" is a time; typed, it is not.
 */
export function tidySpoken(text: string): string {
  let t = text.trim()
  t = t.replace(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b(?=\s*(?:o'?clock|a\.?\s?m\.?|p\.?\s?m\.?)(?:\W|$))/gi,
    (w) => NUMBER_WORDS[w.toLowerCase()]!,
  )
  t = t.replace(
    /\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s?m\.?(?=\W|$)/gi,
    (_, h, m, ap) => `${h}${m && m !== '00' ? `:${m}` : ''}${ap.toLowerCase()}m`,
  )
  t = t.replace(/\b(\d{1,2})\s*o'?clock\b/gi, (_, h) => `${h}:00`)
  t = t.replace(/\bat (\d{1,2})(?=\s|[.,!?]?$)(?!\s*(?:am|pm|:))/gi, (_, h) => `at ${h}:00`)
  // A spoken sentence ends with a full stop: a title doesn't need one.
  t = t.replace(/[.]$/, '')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export interface Listening {
  stop(): void
}

/**
 * Starts listening. `onText` gets the words so far (then the final words), `onEnd` is called
 * once when it stops, with an error message if it failed.
 */
export function listen(
  onText: (text: string, final: boolean) => void,
  onEnd: (error: string | null) => void,
): Listening | null {
  const Ctor = ctor()
  if (!Ctor) return null
  const r = new Ctor()
  r.lang = navigator.language || 'en-US'
  r.interimResults = true
  r.continuous = false
  let error: string | null = null
  let finalText = ''
  r.onresult = (e) => {
    let interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i]!
      if (res.isFinal) finalText += res[0].transcript
      else interim += res[0].transcript
    }
    if (finalText) onText(tidySpoken(finalText), true)
    else onText(interim.trim(), false)
  }
  r.onerror = (e) => {
    error =
      e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? 'Microphone not allowed. Allow it in the browser’s site settings.'
        : e.error === 'no-speech' || e.error === 'aborted'
          ? null
          : e.error === 'network'
            ? 'Speech needs a connection.'
            : 'Could not hear that. Try again.'
  }
  r.onend = () => onEnd(error)
  try {
    r.start()
  } catch {
    return null
  }
  return { stop: () => r.stop() }
}
