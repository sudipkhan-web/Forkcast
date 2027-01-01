import React from 'react';
import { Mic, MicOff, Volume2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLiveAssistant, LiveTool } from '../hooks/useLiveAssistant';
import { AI_TEXT } from '../utils/aiLabels';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../styles/designTokens';

interface VoiceAssistantUIProps {
  userId: string;
  tools: LiveTool[];
  systemInstruction: string;
}

export function VoiceAssistantUI({ userId, tools, systemInstruction }: VoiceAssistantUIProps) {
  const { connect, disconnect, isConnected, isSpeaking, voiceError, clearVoiceError } = useLiveAssistant(tools, systemInstruction);

  // Everyone is told they are talking to an AI before their first conversation (remembered per account on this device).
  const noticeKey = `voiceAiNoticeAccepted_${userId}`;
  const [showNotice, setShowNotice] = React.useState(false);

  const handleMicTap = () => {
    if (isConnected) return disconnect();
    let accepted = false;
    try { accepted = localStorage.getItem(noticeKey) === '1'; } catch { /* storage blocked: show the notice */ }
    if (accepted) connect();
    else setShowNotice(true);
  };

  const handleStart = () => {
    try { localStorage.setItem(noticeKey, '1'); } catch { /* storage blocked: the notice shows again next time */ }
    setShowNotice(false);
    connect();
  };

  React.useEffect(() => {
    if (!showNotice) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowNotice(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showNotice]);

  // Hide a voice error after 12 seconds.
  React.useEffect(() => {
    if (!voiceError) return;
    const t = setTimeout(clearVoiceError, 12000);
    return () => clearTimeout(t);
  }, [voiceError]);

  React.useEffect(() => {
    const handleDisconnect = () => disconnect();
    window.addEventListener('disconnectAssistant', handleDisconnect);
    return () => window.removeEventListener('disconnectAssistant', handleDisconnect);
  }, [disconnect]);

  return (
    <>
    {showNotice && (
      <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-4" onClick={() => setShowNotice(false)}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="voice-ai-title"
          aria-describedby="voice-ai-body"
          onClick={e => e.stopPropagation()}
          className="w-full max-w-sm bg-stone-900 border border-stone-800 rounded-3xl p-6 shadow-2xl"
        >
          <h2 id="voice-ai-title" className="text-xl font-display font-bold text-white">{AI_TEXT.voiceTitle}</h2>
          <p id="voice-ai-body" className="mt-3 text-sm text-stone-300 leading-relaxed">{AI_TEXT.voiceBody}</p>
          <div className="mt-6 flex gap-3">
            <button onClick={() => setShowNotice(false)} className={`${SECONDARY_BUTTON} flex-1 py-3 text-sm`}>{AI_TEXT.voiceCancel}</button>
            <button autoFocus onClick={handleStart} className={`${PRIMARY_BUTTON} flex-1 py-3 text-sm`}>{AI_TEXT.voiceStart}</button>
          </div>
        </div>
      </div>
    )}
    <div className="fixed bottom-24 right-6 z-50">
      {voiceError && !isConnected && (
        <div
          role="alert"
          onClick={clearVoiceError}
          className="absolute bottom-16 right-0 w-64 bg-stone-900 border border-red-500/40 text-red-300 text-xs rounded-xl px-3 py-2 shadow-xl cursor-pointer"
        >
          {voiceError}
        </div>
      )}
      {isConnected && (
        <div role="status" className="absolute right-16 top-1/2 -translate-y-1/2 whitespace-nowrap bg-stone-900 border border-stone-700 text-white text-xs font-medium rounded-full px-3 py-1.5 shadow-xl">
          {isSpeaking ? AI_TEXT.voiceSpeaking : AI_TEXT.voiceListening}
        </div>
      )}
      <motion.button
        aria-label={isConnected ? AI_TEXT.voiceStop : AI_TEXT.voiceButton}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={handleMicTap}
        className={`relative w-14 h-14 rounded-full flex items-center justify-center shadow-2xl transition-all ${
          isConnected 
            ? 'bg-red-500 hover:bg-red-600 text-white shadow-red-500/30' 
            : 'bg-stone-900 hover:bg-stone-800 text-white shadow-stone-900/30'
        }`}
      >
        <AnimatePresence mode="wait">
          {isConnected ? (
             isSpeaking ? (
               <motion.div
                 key="speaking"
                 initial={{ opacity: 0, scale: 0.8 }}
                 animate={{ opacity: 1, scale: 1 }}
                 exit={{ opacity: 0, scale: 0.8 }}
                 className="relative"
               >
                 <Volume2 className="w-6 h-6 animate-pulse" />
                 <span className="absolute -top-1 -right-1 w-2 h-2 bg-stone-900 rounded-full animate-ping" />
               </motion.div>
             ) : (
               <motion.div
                 key="connected"
                 initial={{ opacity: 0, scale: 0.8 }}
                 animate={{ opacity: 1, scale: 1 }}
                 exit={{ opacity: 0, scale: 0.8 }}
                 className="relative"
               >
                 <Mic className="w-6 h-6" />
                 <span className="absolute -top-1 -right-1 w-3 h-3 bg-red-400 rounded-full animate-ping opacity-75" />
               </motion.div>
             )
          ) : (
            <motion.div
              key="disconnected"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
            >
              <MicOff className="w-6 h-6 opacity-60" />
            </motion.div>
          )}
        </AnimatePresence>
        <span aria-hidden="true" className="absolute -top-1 -left-1 bg-[#FC5200] text-white text-[10px] font-bold leading-none rounded-full px-1.5 py-1">AI</span>
      </motion.button>
    </div>
    </>
  );
}
