'use client';

import { useState, useRef, useCallback, useEffect, type RefObject } from 'react';
import { toast } from 'sonner';
import { useHydrated } from '@/hooks/use-hydrated';
import {
  collectSpeakableBlocks,
  detectSpeechLang,
  isSpeechSupported,
  pickVoice,
  splitUtterances,
  type SpeakableBlock,
} from '@/lib/speech';

export type SpeechStatus = 'idle' | 'playing' | 'paused';

const RATE_KEY = 'margin:speechRate';
const VOICE_KEY = 'margin:speechVoiceURI';
const SCROLL_KEY = 'margin:speechAutoScroll';
const RATES = [0.75, 1, 1.25, 1.5, 2];

function loadNumber(key: string, fallback: number): number {
  if (typeof window === 'undefined') return fallback;
  const v = Number(window.localStorage.getItem(key));
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

function loadBool(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  const v = window.localStorage.getItem(key);
  return v === null ? fallback : v === '1';
}

/**
 * Browser-native read-aloud for the article reader.
 *
 * Reads from the rendered DOM so it automatically honours the active language
 * mode, Markdown rendering and highlights. Starts from the article body,
 * skipping the summary/metadata card. Uses a block → sentence queue to keep
 * memory bounded even for very long interviews.
 */
export function useSpeechReader(rootRef: RefObject<HTMLElement | null>) {
  const hydrated = useHydrated();
  const supported = hydrated && isSpeechSupported();
  const [status, setStatus] = useState<SpeechStatus>('idle');
  const [rate, setRateState] = useState(() => loadNumber(RATE_KEY, 1));
  const [voiceURI, setVoiceURIState] = useState(
    () => (typeof window === 'undefined' ? '' : window.localStorage.getItem(VOICE_KEY) || '')
  );
  const [autoScroll, setAutoScrollState] = useState(() => loadBool(SCROLL_KEY, true));
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [currentBlockId, setCurrentBlockId] = useState<string | null>(null);

  const statusRef = useRef<SpeechStatus>('idle');
  const rateRef = useRef(rate);
  const voiceURIRef = useRef(voiceURI);
  const autoScrollRef = useRef(autoScroll);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const speakNextRef = useRef<() => void>(() => {});
  const blocksRef = useRef<SpeakableBlock[]>([]);
  const blockIndexRef = useRef(0);
  const sentencesRef = useRef<string[]>([]);
  const sentenceIndexRef = useRef(0);
  const sessionRef = useRef(0);
  const highlightedRef = useRef<HTMLElement | null>(null);

  const setStatusBoth = useCallback((s: SpeechStatus) => {
    statusRef.current = s;
    setStatus(s);
  }, []);

  const clearHighlight = useCallback(() => {
    highlightedRef.current?.removeAttribute('data-speaking');
    highlightedRef.current = null;
    setCurrentBlockId(null);
  }, []);

  const highlightBlock = useCallback(
    (id: string) => {
      const root = rootRef.current;
      if (!root) return;
      const el =
        root.querySelector<HTMLElement>(`[data-paragraph-id="${CSS.escape(id)}"]`) ||
        root.querySelector<HTMLElement>(`[data-speech-heading="${CSS.escape(id)}"]`);
      if (highlightedRef.current && highlightedRef.current !== el) {
        highlightedRef.current.removeAttribute('data-speaking');
      }
      highlightedRef.current = el || null;
      if (el) {
        el.setAttribute('data-speaking', 'true');
        if (autoScrollRef.current) {
          const rect = el.getBoundingClientRect();
          const vh = window.innerHeight;
          if (rect.top < 80 || rect.bottom > vh - 90) {
            el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }
      }
      setCurrentBlockId(id);
    },
    [rootRef]
  );

  const speakNext = useCallback(() => {
    const synth = window.speechSynthesis;
    const session = sessionRef.current;
    if (statusRef.current !== 'playing') return;

    // Advance through sentences of the current block, then to the next block.
    while (true) {
      if (sentenceIndexRef.current >= sentencesRef.current.length) {
        blockIndexRef.current += 1;
        sentencesRef.current = [];
        sentenceIndexRef.current = 0;
        if (blockIndexRef.current >= blocksRef.current.length) {
          clearHighlight();
          setStatusBoth('idle');
          setProgress({ current: 0, total: 0 });
          return;
        }
        const blk = blocksRef.current[blockIndexRef.current];
        sentencesRef.current = splitUtterances(blk.text);
        highlightBlock(blk.id);
        setProgress({ current: blockIndexRef.current + 1, total: blocksRef.current.length });
      }

      const sentence = sentencesRef.current[sentenceIndexRef.current];
      sentenceIndexRef.current += 1;
      if (!sentence) continue;

      const u = new SpeechSynthesisUtterance(sentence);
      const lang = detectSpeechLang(sentence, 'zh-CN');
      u.lang = lang;
      u.rate = rateRef.current;
      u.pitch = 1;

      const forced = voicesRef.current.find((v) => v.voiceURI === voiceURIRef.current);
      const voice = forced || pickVoice(voicesRef.current, lang);
      if (voice) u.voice = voice;

      u.onend = () => {
        if (sessionRef.current !== session || statusRef.current !== 'playing') return;
        speakNextRef.current();
      };
      u.onerror = (event) => {
        if (sessionRef.current !== session) return;
        if (event.error === 'interrupted' || event.error === 'canceled') return;
        clearHighlight();
        setStatusBoth('idle');
        setProgress({ current: 0, total: 0 });
        toast.error('语音朗读中断，请重试或切换系统语音');
      };

      try {
        synth.speak(u);
      } catch {
        clearHighlight();
        setStatusBoth('idle');
        toast.error('无法启动语音朗读');
      }
      return;
    }
  }, [clearHighlight, highlightBlock, setStatusBoth]);

  useEffect(() => {
    speakNextRef.current = speakNext;
  }, [speakNext]);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    blocksRef.current = [];
    sentencesRef.current = [];
    sentenceIndexRef.current = 0;
    blockIndexRef.current = 0;
    clearHighlight();
    setStatusBoth('idle');
    setProgress({ current: 0, total: 0 });
  }, [clearHighlight, setStatusBoth]);

  const start = useCallback(
    (startBlockId?: string) => {
      const root = rootRef.current;
      if (!root || !isSpeechSupported()) {
        toast.error('当前浏览器不支持语音朗读');
        return;
      }
      const blocks = collectSpeakableBlocks(root);
      if (!blocks.length) {
        toast.info('没有可朗读的正文');
        return;
      }
      stop();
      const session = sessionRef.current;
      blocksRef.current = blocks;
      const from = startBlockId ? blocks.findIndex((b) => b.id === startBlockId) : 0;
      blockIndexRef.current = from >= 0 ? from : 0;
      sentencesRef.current = [];
      sentenceIndexRef.current = 0;
      setProgress({ current: blockIndexRef.current + 1, total: blocks.length });
      setStatusBoth('playing');
      // Chrome occasionally drops a speak() issued immediately after cancel().
      window.setTimeout(() => {
        if (sessionRef.current === session && statusRef.current === 'playing') speakNext();
      }, 60);
    },
    [rootRef, speakNext, stop, setStatusBoth]
  );

  /** Start from the first paragraph currently visible in the viewport. */
  const startFromVisible = useCallback(() => {
    const root = rootRef.current;
    if (!root) return start();
    const blocks = collectSpeakableBlocks(root);
    let target: string | undefined;
    for (const b of blocks) {
      const el =
        root.querySelector<HTMLElement>(`[data-paragraph-id="${CSS.escape(b.id)}"]`) ||
        root.querySelector<HTMLElement>(`[data-speech-heading="${CSS.escape(b.id)}"]`);
      if (!el) continue;
      if (el.getBoundingClientRect().bottom >= 120) {
        target = b.id;
        break;
      }
    }
    start(target);
  }, [rootRef, start]);

  const pause = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    window.speechSynthesis.pause();
    setStatusBoth('paused');
  }, [setStatusBoth]);

  const resume = useCallback(() => {
    if (statusRef.current !== 'paused') return;
    const synth = window.speechSynthesis;
    setStatusBoth('playing');
    if (synth.paused) {
      synth.resume();
    } else {
      // Some browsers lose the paused queue; re-speak from the current sentence.
      sentenceIndexRef.current = Math.max(0, sentenceIndexRef.current - 1);
      speakNext();
    }
  }, [speakNext, setStatusBoth]);

  const toggle = useCallback(() => {
    if (statusRef.current === 'idle') start();
    else if (statusRef.current === 'playing') pause();
    else resume();
  }, [start, pause, resume]);

  /** Restart the current sentence so rate / voice changes take effect at once. */
  const restartCurrent = useCallback(() => {
    const synth = window.speechSynthesis;
    synth.cancel();
    sentenceIndexRef.current = Math.max(0, sentenceIndexRef.current - 1);
    setStatusBoth('playing');
    const session = sessionRef.current;
    window.setTimeout(() => {
      if (sessionRef.current === session && statusRef.current === 'playing') speakNext();
    }, 50);
  }, [speakNext, setStatusBoth]);

  const setRate = useCallback((next: number) => {
    const valid = RATES.includes(next) ? next : 1;
    rateRef.current = valid;
    setRateState(valid);
    try { window.localStorage.setItem(RATE_KEY, String(valid)); } catch { /* ignore */ }
    if (statusRef.current !== 'idle') restartCurrent();
  }, [restartCurrent]);

  const setVoiceURI = useCallback((uri: string) => {
    voiceURIRef.current = uri;
    setVoiceURIState(uri);
    try { window.localStorage.setItem(VOICE_KEY, uri); } catch { /* ignore */ }
    if (statusRef.current !== 'idle') restartCurrent();
  }, [restartCurrent]);

  const setAutoScroll = useCallback((next: boolean) => {
    autoScrollRef.current = next;
    setAutoScrollState(next);
    try { window.localStorage.setItem(SCROLL_KEY, next ? '1' : '0'); } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (!supported) return;

    const refreshVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length) {
        voicesRef.current = list;
        setVoices(list);
      }
    };
    refreshVoices();
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
    // Some browsers populate voices slightly later without firing the event.
    const timer = window.setTimeout(refreshVoices, 500);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices);
      window.clearTimeout(timer);
      window.speechSynthesis.cancel();
    };
  }, [supported]);

  return {
    supported,
    status,
    rate,
    rates: RATES,
    voiceURI,
    voices,
    autoScroll,
    progress,
    currentBlockId,
    start,
    startFromVisible,
    toggle,
    pause,
    resume,
    stop,
    setRate,
    setVoiceURI,
    setAutoScroll,
  };
}

export type SpeechReader = ReturnType<typeof useSpeechReader>;
