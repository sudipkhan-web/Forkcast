import { useState, useRef, useCallback, useEffect } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality, FunctionDeclaration, Type, Behavior } from '@google/genai/web';
import { apiFetch } from '../utils/apiFetch';

export interface LiveTool {
  declaration: FunctionDeclaration;
  execute: (args: any) => Promise<any> | any;
}

/** Auto-disconnect so a forgotten open mic cannot run (and cost) for long. */
export const VOICE_IDLE_LIMIT_MS = 3 * 60 * 1000;
export const VOICE_MAX_SESSION_MS = 10 * 60 * 1000;

export function useLiveAssistant(tools: LiveTool[], systemInstruction: string) {
  const [isConnected, setIsConnected] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  /** Last reason the voice session failed or closed unexpectedly (shown next to the mic button). */
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const userClosedRef = useRef(false);
  const startedAtRef = useRef(0);
  const lastActivityRef = useRef(0);

  const sessionRef = useRef<any>(null);
  const toolsRef = useRef(tools);
  
  useEffect(() => {
    toolsRef.current = tools;
  }, [tools]);

  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  
  const nextPlayTimeRef = useRef<number>(0);
  
  const connect = useCallback(async () => {
    setVoiceError(null);
    userClosedRef.current = false;
    try {
      // Get a short-lived voice token from our server (the real API key stays server-side)
      const tokenRes = await apiFetch('/api/live/token', { method: 'POST' });
      if (!tokenRes.ok) {
        const body = await tokenRes.json().catch(() => ({}));
        throw new Error(`Voice token failed (${tokenRes.status})${body?.detail ? `: ${body.detail}` : body?.error ? `: ${body.error}` : ''}`);
      }
      const { token, apiVersion } = await tokenRes.json();
      // The server says which API version minted the token (v1alpha, or v1beta as a fallback).
      const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: apiVersion || 'v1alpha' } });
      
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: { channelCount: 1, sampleRate: 16000 } 
      });
      streamRef.current = stream;

      const inCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inCtx;
      const outCtx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = outCtx;

      const source = inCtx.createMediaStreamSource(stream);
      // createScriptProcessor is deprecated but highly reliable for simple 16khz PCM encoding without external worker files
      const processor = inCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;
      
      // gemini-live-1 makes tool calls non-blocking by default. Our tools read and change user data
      // (profile, pantry, shopping list) that the reply depends on, so keep the old wait-for-result behaviour.
      const toolDeclarations = toolsRef.current.map(t => ({ behavior: Behavior.BLOCKING, ...t.declaration }));
      
      const sessionPromise = ai.live.connect({
        // Same prices as gemini-3.8-live, but earlier audio, which is billed again on every turn, can be
        // served from cache at 95% off. Leave thinking_level unset: BLOCKING tools need the default mode.
        model: "gemini-live-1",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Zephyr" } },
          },
          systemInstruction,
          tools: toolDeclarations.length > 0 ? [{ functionDeclarations: toolDeclarations }] : undefined,
        },
        callbacks: {
          onopen: () => {
            startedAtRef.current = Date.now();
            lastActivityRef.current = Date.now();
            setIsConnected(true);
            // Setup audio loop
            processor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              let energy = 0;
              for (let i = 0; i < inputData.length; i++) energy += inputData[i] * inputData[i];
              if (Math.sqrt(energy / inputData.length) > 0.02) lastActivityRef.current = Date.now(); // user speaking
              const pcm16 = new Int16Array(inputData.length);
              for (let i = 0; i < inputData.length; i++) {
                let s = Math.max(-1, Math.min(1, inputData[i]));
                pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
              }
              const buffer = pcm16.buffer;
              let binary = '';
              const bytes = new Uint8Array(buffer);
              for (let i = 0; i < bytes.length; i++) {
                binary += String.fromCharCode(bytes[i]);
              }
              const base64 = btoa(binary);
              
              sessionPromise.then(session => {
                session.sendRealtimeInput({
                  audio: { data: base64, mimeType: 'audio/pcm;rate=16000' }
                });
              });
            };
            source.connect(processor);
            processor.connect(inCtx.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            // Audio output
            const base64Audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
            if (base64Audio) lastActivityRef.current = Date.now(); // model speaking
            if (base64Audio && outputCtxRef.current) {
              const binary = atob(base64Audio);
              const pcm16 = new Int16Array(binary.length / 2);
              for(let i=0; i<pcm16.length; i++) {
                  const lsb = binary.charCodeAt(i*2);
                  const msb = binary.charCodeAt(i*2 + 1);
                  pcm16[i] = (msb << 8) | lsb; // Little endian
              }
              const float32 = new Float32Array(pcm16.length);
              for(let i=0; i<pcm16.length; i++){
                  float32[i] = pcm16[i] / (pcm16[i] < 0 ? 0x8000 : 0x7FFF);
              }
              
              const buffer = outputCtxRef.current.createBuffer(1, float32.length, 24000);
              buffer.copyToChannel(float32, 0);
              
              const playSource = outputCtxRef.current.createBufferSource();
              playSource.buffer = buffer;
              playSource.connect(outputCtxRef.current.destination);
              
              const startTime = Math.max(outputCtxRef.current.currentTime, nextPlayTimeRef.current);
              playSource.start(startTime);
              nextPlayTimeRef.current = startTime + buffer.duration;
              setIsSpeaking(true);
              
              playSource.onended = () => {
                if (outputCtxRef.current && outputCtxRef.current.currentTime >= nextPlayTimeRef.current) {
                   setIsSpeaking(false);
                }
              };
            }
            
            // Interruption handling
            if (message.serverContent?.interrupted && outputCtxRef.current) {
               // Hard reset the audio context to stop playback
               outputCtxRef.current.suspend();
               outputCtxRef.current.close().then(() => {
                 outputCtxRef.current = new AudioContext({ sampleRate: 24000 });
                 nextPlayTimeRef.current = 0;
                 setIsSpeaking(false);
               });
            }
            
            // Tool/Function call handling
            const toolCall = message.toolCall;
            if (toolCall) {
              const responses = [];
              for (const call of toolCall.functionCalls || []) {
                const tool = toolsRef.current.find(t => t.declaration.name === call.name);
                if (tool) {
                  try {
                    const result = await tool.execute(call.args);
                    responses.push({
                      id: call.id,
                      name: call.name,
                      response: result || { success: true }
                    });
                  } catch (e: any) {
                     responses.push({
                      id: call.id,
                      name: call.name,
                      response: { error: e.message }
                    });
                  }
                }
              }
              
              if (responses.length > 0) {
                 sessionPromise.then(session => {
                    session.sendToolResponse({
                       functionResponses: responses
                    });
                 });
              }
            }
          },
          onclose: (e: any) => {
            if (!userClosedRef.current) {
              const code = e?.code ? ` (code ${e.code})` : '';
              const msg = `Voice session closed${code}${e?.reason ? `: ${e.reason}` : ''}`;
              setVoiceError(prev => prev ?? msg);
              console.error('[Voice] Session closed', e?.code, e?.reason);
            }
            disconnect();
          },
          onerror: (e: any) => {
            console.error('[Voice] Session error', e);
            setVoiceError(`Voice connection error${e?.message ? `: ${e.message}` : ''}`);
          },
        }
      });
      sessionPromise.catch(e => {
        console.error("Session promise rejected:", e);
        setVoiceError(prev => prev ?? `Could not connect: ${e?.message || e}`);
        disconnect();
      });
      sessionRef.current = sessionPromise;

    } catch (e) {
      console.error("Error connecting to Live API", e.message, e.stack, e.name);
      setVoiceError(e?.message || String(e));
      disconnect();
    }
  }, [systemInstruction]);

  const disconnect = useCallback(() => {
    setIsConnected(false);
    setIsSpeaking(false);
    
    if (processorRef.current) {
       processorRef.current.disconnect();
       processorRef.current.onaudioprocess = null;
    }
    if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
    }
    if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
        inputCtxRef.current.close();
    }
    if (outputCtxRef.current && outputCtxRef.current.state !== 'closed') {
        outputCtxRef.current.close();
    }
    
    if (sessionRef.current) {
        sessionRef.current.then((s: any) => s.close()).catch(() => {});
    }
    
    inputCtxRef.current = null;
    outputCtxRef.current = null;
    processorRef.current = null;
    streamRef.current = null;
    sessionRef.current = null;
    nextPlayTimeRef.current = 0;
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => disconnect();
  }, [disconnect]);

  // Closing from the UI (mic button, mute tool) is intentional — don't report it as an error.
  const stopByUser = useCallback(() => {
    userClosedRef.current = true;
    disconnect();
  }, [disconnect]);

  // Watchdog: end the session after a quiet spell or a maximum length, with a short note.
  useEffect(() => {
    if (!isConnected) return;
    const timer = setInterval(() => {
      const now = Date.now();
      const tooLong = now - startedAtRef.current > VOICE_MAX_SESSION_MS;
      const idle = now - lastActivityRef.current > VOICE_IDLE_LIMIT_MS;
      if (tooLong || idle) {
        setVoiceError(tooLong
          ? 'Voice ended after 10 minutes. Tap the mic to start again.'
          : 'Voice paused after 3 quiet minutes. Tap the mic to start again.');
        stopByUser();
      }
    }, 10_000);
    return () => clearInterval(timer);
  }, [isConnected, stopByUser]);

  return { connect, disconnect: stopByUser, isConnected, isSpeaking, voiceError, clearVoiceError: () => setVoiceError(null) };
}
