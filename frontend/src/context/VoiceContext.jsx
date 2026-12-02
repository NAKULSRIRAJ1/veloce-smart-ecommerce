import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { aiAPI } from '../services/api';
import { useAuth } from './AuthContext';
import { useCart } from './CartContext';
import { useToast } from './ToastContext';
import {
  getLoadedVoices,
  getSpeechRecognitionCtor,
  isSttSupported,
  isTtsSupported,
  LOCALIZED_ERROR_COPY,
  pickVoiceForLanguage,
  speakBrowserText,
  stopBrowserSpeech,
  VOICE_LANGUAGES,
} from '../utils/speechEngine';

const VoiceContext = createContext(null);

const STORAGE_LANG_KEY = 'veloce_voice_lang';
const STORAGE_SPEED_KEY = 'veloce_voice_speed';
const STORAGE_SESSION_KEY = 'veloce_voice_session';

export function VoiceProvider({ children }) {
  const { isAuthenticated, user } = useAuth();
  const { items: cartItems, addItem } = useCart();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [language, setLanguageState] = useState(() => {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    return saved && VOICE_LANGUAGES[saved] ? saved : 'en';
  });
  const [speechRate, setSpeechRateState] = useState(() => {
    const saved = Number(localStorage.getItem(STORAGE_SPEED_KEY));
    return Number.isFinite(saved) && saved >= 0.7 && saved <= 1.4 ? saved : 1.0;
  });

  const [panelOpen, setPanelOpen] = useState(false);
  const [ttsStatus, setTtsStatus] = useState('idle'); // 'idle' | 'loading' | 'speaking' | 'paused'
  const [isListening, setIsListening] = useState(false);
  const [voiceWarning, setVoiceWarning] = useState('');
  const [friendlyError, setFriendlyError] = useState('');

  const [currentTitle, setCurrentTitle] = useState('');
  const [spokenText, setSpokenText] = useState('');
  const [lastQuery, setLastQuery] = useState('');
  const [recommendedProducts, setRecommendedProducts] = useState([]);
  const [pendingConfirmation, setPendingConfirmation] = useState(null);
  const [responseMode, setResponseMode] = useState('');
  const [voicesReady, setVoicesReady] = useState(false);

  const activeSpeechHandleRef = useRef(null);
  const recognitionRef = useRef(null);
  const lastLangCheckRef = useRef(language);

  const ttsSupported = isTtsSupported();
  const sttSupported = isSttSupported();

  // Warm voice list asynchronously when browser finishes loading OS TTS voices
  useEffect(() => {
    if (!ttsSupported) return undefined;
    const syncVoices = () => {
      const list = getLoadedVoices();
      if (list.length > 0) setVoicesReady(true);
    };
    syncVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, [ttsSupported]);

  // Hydrate saved customer voice preference from Django profile / API when signed in
  useEffect(() => {
    if (!isAuthenticated) return;
    if (user?.preferred_language && VOICE_LANGUAGES[user.preferred_language]) {
      setLanguageState(user.preferred_language);
      localStorage.setItem(STORAGE_LANG_KEY, user.preferred_language);
    }
    if (user?.voice_speed) {
      const spd = Number(user.voice_speed);
      if (Number.isFinite(spd) && spd >= 0.7 && spd <= 1.4) {
        setSpeechRateState(spd);
        localStorage.setItem(STORAGE_SPEED_KEY, String(spd));
      }
    }
    aiAPI
      .getVoicePreferences()
      .then(({ data }) => {
        if (data?.preferred_language && VOICE_LANGUAGES[data.preferred_language]) {
          setLanguageState(data.preferred_language);
          localStorage.setItem(STORAGE_LANG_KEY, data.preferred_language);
        }
        if (data?.voice_speed) {
          setSpeechRateState(Number(data.voice_speed));
          localStorage.setItem(STORAGE_SPEED_KEY, String(data.voice_speed));
        }
      })
      .catch(() => {});
  }, [isAuthenticated, user?.preferred_language, user?.voice_speed]);

  const stopSpeech = useCallback(() => {
    activeSpeechHandleRef.current?.cancel?.();
    activeSpeechHandleRef.current = null;
    stopBrowserSpeech();
    setTtsStatus('idle');
  }, []);

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop?.();
    } catch {
      // Ignore abort/stop errors
    }
    recognitionRef.current = null;
    setIsListening(false);
  }, []);

  // Requirement 12: Automatically stop audio and mic whenever the customer navigates away
  useEffect(() => {
    stopSpeech();
    stopListening();
  }, [location.pathname, stopSpeech, stopListening]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopSpeech();
      stopListening();
    };
  }, [stopSpeech, stopListening]);

  const setLanguage = useCallback(
    (nextLang) => {
      if (!VOICE_LANGUAGES[nextLang]) return;
      stopSpeech();
      stopListening();
      setLanguageState(nextLang);
      lastLangCheckRef.current = nextLang;
      setFriendlyError('');
      localStorage.setItem(STORAGE_LANG_KEY, nextLang);

      const { hasNativeVoice, waitingForVoices } = pickVoiceForLanguage(nextLang);
      if (ttsSupported && !waitingForVoices && !hasNativeVoice) {
        setVoiceWarning(LOCALIZED_ERROR_COPY[nextLang].noNativeVoice);
      } else {
        setVoiceWarning('');
      }

      if (isAuthenticated) {
        aiAPI.updateVoicePreferences({ preferred_language: nextLang, voice_speed: speechRate }).catch(() => {});
      }
    },
    [isAuthenticated, speechRate, stopListening, stopSpeech, ttsSupported]
  );

  const setSpeechRate = useCallback(
    (nextRate) => {
      const clamped = Math.max(0.7, Math.min(1.4, Number(nextRate) || 1.0));
      setSpeechRateState(clamped);
      localStorage.setItem(STORAGE_SPEED_KEY, String(clamped));
      if (isAuthenticated) {
        aiAPI.updateVoicePreferences({ preferred_language: language, voice_speed: clamped }).catch(() => {});
      }
    },
    [isAuthenticated, language]
  );

  const speakText = useCallback(
    (text, { title = '', langOverride = null, rateOverride = null } = {}) => {
      const clean = (text || '').trim();
      const targetLang = langOverride && VOICE_LANGUAGES[langOverride] ? langOverride : language;
      const targetRate = rateOverride || speechRate;
      if (!clean) return;

      setFriendlyError('');
      setCurrentTitle(title || VOICE_LANGUAGES[targetLang].buttonLabel);
      setSpokenText(clean);

      if (!ttsSupported) {
        setVoiceWarning(LOCALIZED_ERROR_COPY[targetLang].ttsUnsupported);
        setTtsStatus('idle');
        return;
      }

      const { hasNativeVoice, waitingForVoices } = pickVoiceForLanguage(targetLang);
      if (!waitingForVoices && !hasNativeVoice) {
        setVoiceWarning(LOCALIZED_ERROR_COPY[targetLang].noNativeVoice);
      } else {
        setVoiceWarning('');
      }

      setTtsStatus('speaking');
      activeSpeechHandleRef.current = speakBrowserText(clean, {
        lang: targetLang,
        rate: targetRate,
        onStart: ({ hasNativeVoice: startedNative, waitingForVoices: waiting }) => {
          setTtsStatus('speaking');
          if (!waiting && !startedNative) {
            setVoiceWarning(LOCALIZED_ERROR_COPY[targetLang].noNativeVoice);
          }
        },
        onEnd: () => {
          setTtsStatus('idle');
          activeSpeechHandleRef.current = null;
        },
        onError: (errKey) => {
          setTtsStatus('idle');
          setVoiceWarning(LOCALIZED_ERROR_COPY[targetLang][errKey] || LOCALIZED_ERROR_COPY[targetLang].ttsUnsupported);
        },
      });
    },
    [language, speechRate, ttsSupported, voicesReady]
  );

  const pauseSpeech = useCallback(() => {
    if (!ttsSupported) return;
    try {
      window.speechSynthesis.pause();
      setTtsStatus('paused');
    } catch {
      stopSpeech();
    }
  }, [stopSpeech, ttsSupported]);

  const resumeSpeech = useCallback(() => {
    if (!ttsSupported) return;
    try {
      window.speechSynthesis.resume();
      setTtsStatus('speaking');
    } catch {
      if (spokenText) speakText(spokenText, { title: currentTitle });
    }
  }, [currentTitle, speakText, spokenText, ttsSupported]);

  const repeatSpeech = useCallback(() => {
    if (!spokenText) return;
    speakText(spokenText, { title: currentTitle });
  }, [currentTitle, speakText, spokenText]);

  const explainProduct = useCallback(
    async (prodId, { openPanel = true } = {}) => {
      if (!prodId) return;
      stopSpeech();
      if (openPanel) setPanelOpen(true);
      setFriendlyError('');
      setPendingConfirmation(null);
      setTtsStatus('loading');

      try {
        const { data } = await aiAPI.voiceExplainProduct({ prod_id: prodId, language });
        setResponseMode(data.response_mode || '');
        setRecommendedProducts(data.suggested_accessories || []);
        speakText(data.spoken_text, { title: data.display_title || 'Product Guide', langOverride: data.language });
      } catch {
        setTtsStatus('idle');
        const msg = LOCALIZED_ERROR_COPY[language].networkError;
        setFriendlyError(msg);
        speakText(msg, { title: 'Veloce Voice' });
      }
    },
    [language, speakText, stopSpeech]
  );

  const explainPage = useCallback(
    async (mode = 'home', { openPanel = true, title = '' } = {}) => {
      stopSpeech();
      if (openPanel) setPanelOpen(true);
      setFriendlyError('');
      setPendingConfirmation(null);
      setTtsStatus('loading');

      try {
        const { data } = await aiAPI.voiceCommand({
          mode,
          language,
          cart_items: cartItems,
        });
        setResponseMode(data.response_mode || '');
        setRecommendedProducts(data.products || []);
        speakText(data.spoken_text, { title: title || VOICE_LANGUAGES[language].explainPageLabel, langOverride: data.language });
      } catch {
        setTtsStatus('idle');
        const msg = LOCALIZED_ERROR_COPY[language].networkError;
        setFriendlyError(msg);
      }
    },
    [cartItems, language, speakText, stopSpeech]
  );

  const sendVoiceCommand = useCallback(
    async (queryText, { currentProductId = null, openPanel = true } = {}) => {
      const clean = (queryText || '').trim();
      if (!clean) return;
      stopSpeech();
      if (openPanel) setPanelOpen(true);
      setFriendlyError('');
      setPendingConfirmation(null);
      setLastQuery(clean);
      setTtsStatus('loading');

      const sessionKey = sessionStorage.getItem(STORAGE_SESSION_KEY) || '';
      try {
        const { data } = await aiAPI.voiceCommand({
          query: clean,
          language,
          current_product_id: currentProductId,
          cart_items: cartItems,
          session_key: sessionKey,
        });
        if (data.session_key) {
          sessionStorage.setItem(STORAGE_SESSION_KEY, data.session_key);
        }
        setResponseMode(data.response_mode || '');
        setRecommendedProducts(data.products || []);

        if (data.requires_confirmation && data.pending_action) {
          setPendingConfirmation(data.pending_action);
        } else if (data.client_action?.type === 'ADD_TO_CART' && data.client_action.product) {
          const addRes = addItem(data.client_action.product, data.client_action.quantity || 1);
          showToast(addRes.message, addRes.ok ? 'success' : 'warning');
        } else if (data.client_action?.type === 'OPEN_CART') {
          navigate('/cart');
        } else if (data.client_action?.type === 'NAVIGATE' && data.client_action.path) {
          navigate(data.client_action.path);
        }

        speakText(data.spoken_text, {
          title: VOICE_LANGUAGES[data.language || language].buttonLabel,
          langOverride: data.language || language,
        });
      } catch {
        setTtsStatus('idle');
        const msg = LOCALIZED_ERROR_COPY[language].networkError;
        setFriendlyError(msg);
      }
    },
    [addItem, cartItems, language, navigate, showToast, speakText, stopSpeech]
  );

  const startListening = useCallback(
    ({ currentProductId = null } = {}) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setFriendlyError(LOCALIZED_ERROR_COPY[language].sttUnsupported);
        return;
      }

      stopSpeech();
      stopListening();
      setFriendlyError('');
      setPendingConfirmation(null);

      try {
        const recognition = new Ctor();
        recognition.lang = VOICE_LANGUAGES[language].bcp47;
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        recognition.continuous = false;

        recognition.onstart = () => {
          setIsListening(true);
        };
        recognition.onresult = (event) => {
          const transcript = event?.results?.[0]?.[0]?.transcript || '';
          setIsListening(false);
          if (transcript.trim()) {
            sendVoiceCommand(transcript.trim(), { currentProductId });
          } else {
            setFriendlyError(LOCALIZED_ERROR_COPY[language].noSpeech);
          }
        };
        recognition.onerror = (event) => {
          setIsListening(false);
          const code = event?.error;
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            setFriendlyError(LOCALIZED_ERROR_COPY[language].micDenied);
          } else if (code === 'no-speech') {
            setFriendlyError(LOCALIZED_ERROR_COPY[language].noSpeech);
          } else if (code !== 'aborted') {
            setFriendlyError(LOCALIZED_ERROR_COPY[language].networkError);
          }
        };
        recognition.onend = () => {
          setIsListening(false);
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch {
        setIsListening(false);
        setFriendlyError(LOCALIZED_ERROR_COPY[language].micDenied);
      }
    },
    [language, sendVoiceCommand, stopListening, stopSpeech]
  );

  const confirmPendingAction = useCallback(() => {
    if (!pendingConfirmation) return;
    if (pendingConfirmation.type === 'PROCEED_CHECKOUT') {
      setPendingConfirmation(null);
      navigate('/checkout');
    } else if (pendingConfirmation.type === 'CANCEL_ORDER') {
      setPendingConfirmation(null);
      navigate('/orders');
    }
  }, [navigate, pendingConfirmation]);

  return (
    <VoiceContext.Provider
      value={{
        language,
        setLanguage,
        speechRate,
        setSpeechRate,
        panelOpen,
        setPanelOpen,
        ttsStatus,
        ttsSupported,
        sttSupported,
        isListening,
        voiceWarning,
        friendlyError,
        currentTitle,
        spokenText,
        lastQuery,
        recommendedProducts,
        pendingConfirmation,
        responseMode,
        speakText,
        pauseSpeech,
        resumeSpeech,
        stopSpeech,
        repeatSpeech,
        explainProduct,
        explainPage,
        sendVoiceCommand,
        startListening,
        stopListening,
        confirmPendingAction,
        dismissConfirmation: () => setPendingConfirmation(null),
      }}
    >
      {children}
    </VoiceContext.Provider>
  );
}

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error('useVoice must be used inside VoiceProvider');
  return ctx;
}
