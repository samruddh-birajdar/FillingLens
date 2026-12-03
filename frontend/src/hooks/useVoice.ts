import { useCallback, useEffect, useRef, useState } from 'react'

type SpeechRecognitionType = any

export type VoiceControls = {
  isListening: boolean
  isSpeaking: boolean
  transcript: string
  error: string | null
  startListening: () => void
  stopListening: () => void
  speak: (text: string) => void
  stopSpeaking: () => void
}

export function useVoice(): VoiceControls {
  const [isListening, setIsListening] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [error, setError] = useState<string | null>(null)

  const recognitionRef = useRef<SpeechRecognitionType | null>(null)
  const synthesisRef = useRef<SpeechSynthesis | null>(null)
  const finalTranscriptRef = useRef('')

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    
    if (!SpeechRecognition) {
      setError('Speech recognition is not supported in this browser. Try Chrome or Edge.')
      return
    }

    const recognition = new SpeechRecognition()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-IN'

    recognition.onstart = () => {
      setIsListening(true)
      setError(null)
    }

    recognition.onresult = (event: any) => {
      let interim = ''
      let final = ''

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        if (result.isFinal) {
          final += result[0].transcript
        } else {
          interim += result[0].transcript
        }
      }

      if (final) {
        finalTranscriptRef.current += ' ' + final
        setTranscript(finalTranscriptRef.current.trim())
      } else if (interim) {
        setTranscript((finalTranscriptRef.current + ' ' + interim).trim())
      }
    }

    recognition.onerror = (event: any) => {
      if (event.error === 'not-allowed') {
        setError('Microphone access denied.')
      } else if (event.error === 'no-speech') {
        setError('No speech detected.')
      } else if (event.error === 'network') {
        setError('Network error.')
      } else {
        setError(`Speech recognition error: ${event.error}`)
      }
      setIsListening(false)
    }

    recognition.onend = () => {
      setIsListening(false)
    }

    recognitionRef.current = recognition
    synthesisRef.current = window.speechSynthesis

    return () => {
      recognition.stop()
      window.speechSynthesis.cancel()
    }
  }, [])

  const startListening = useCallback(() => {
    finalTranscriptRef.current = ''
    setTranscript('')
    setError(null)
    try {
      recognitionRef.current?.start()
    } catch (e) {
      console.error('Failed to start recognition', e)
    }
  }, [])

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop()
    setIsListening(false)
  }, [])

  const speak = useCallback((text: string) => {
    if (!synthesisRef.current) return
    
    synthesisRef.current.cancel()
    
    // Clean markdown
    const cleanText = text.replace(/[*#`>]/g, '').replace(/\s+/g, ' ').trim()
    if (!cleanText) return

    // Chunk text (browser crashes on long text)
    const MAX_CHUNK = 200
    const sentences = cleanText.match(/[^.!?]+[.!?]+/g) || [cleanText]
    const chunks: string[] = []
    let currentChunk = ''

    sentences.forEach(sentence => {
      if ((currentChunk + sentence).length > MAX_CHUNK) {
        if (currentChunk) chunks.push(currentChunk.trim())
        currentChunk = sentence
      } else {
        currentChunk += ' ' + sentence
      }
    })
    if (currentChunk) chunks.push(currentChunk.trim())

    const voices = synthesisRef.current.getVoices()
    const preferredVoice = voices.find(v => v.lang.startsWith('en-IN')) || 
                           voices.find(v => v.lang.startsWith('en-US')) || 
                           voices.find(v => v.lang.startsWith('en'))

    let chunkIndex = 0

    const speakNextChunk = () => {
      if (chunkIndex >= chunks.length) {
        setIsSpeaking(false)
        return
      }

      const utterance = new SpeechSynthesisUtterance(chunks[chunkIndex])
      utterance.rate = 1.05
      utterance.pitch = 1.0
      if (preferredVoice) utterance.voice = preferredVoice

      utterance.onstart = () => {
        if (chunkIndex === 0) setIsSpeaking(true)
      }
      
      utterance.onend = () => {
        chunkIndex++
        speakNextChunk()
      }
      
      utterance.onerror = () => {
        chunkIndex++
        speakNextChunk()
      }

      synthesisRef.current?.speak(utterance)
    }

    speakNextChunk()
  }, [])

  const stopSpeaking = useCallback(() => {
    synthesisRef.current?.cancel()
    setIsSpeaking(false)
  }, [])

  return {
    isListening,
    isSpeaking,
    transcript,
    error,
    startListening,
    stopListening,
    speak,
    stopSpeaking
  }
}