export const VOICE_LANGUAGES = {
  te: {
    code: 'te',
    nativeLabel: 'తెలుగు',
    englishLabel: 'Telugu',
    bcp47: 'te-IN',
    voicePrefixes: ['te-in', 'te'],
    buttonLabel: 'వినండి & అర్థం చేసుకోండి',
    micPrompt: 'మాట్లాడటానికి మైక్ బటన్ నొక్కండి...',
    listeningLabel: 'వింటున్నాను... ఇప్పుడు మాట్లాడండి',
    explainPageLabel: 'ఈ పేజీ గురించి వినండి',
    readCartLabel: 'నా కార్ట్ చదువు',
    trackOrderLabel: 'నా ఆర్డర్ ఎక్కడ ఉంది',
    insightsLabel: 'నా AI సిఫార్సులు వినండి',
    sampleLaptopLabel: 'ల్యాప్‌టాప్‌లు చూపించు',
    sampleHeadphonesLabel: 'మంచి హెడ్‌ఫోన్లు చూపించు',
  },
  hi: {
    code: 'hi',
    nativeLabel: 'हिन्दी',
    englishLabel: 'Hindi',
    bcp47: 'hi-IN',
    voicePrefixes: ['hi-in', 'hi'],
    buttonLabel: 'सुनें और समझें',
    micPrompt: 'बोलने के लिए माइक बटन दबाएं...',
    listeningLabel: 'सुन रहा हूँ... अब बोलिए',
    explainPageLabel: 'इस पेज को समझें',
    readCartLabel: 'मेरा कार्ट सुनें',
    trackOrderLabel: 'मेरा ऑर्डर ट्रैक करें',
    insightsLabel: 'मेरी AI सिफारिशें सुनें',
    sampleLaptopLabel: 'लैपटॉप दिखाओ',
    sampleHeadphonesLabel: 'अच्छे हेडफोन दिखाओ',
  },
  en: {
    code: 'en',
    nativeLabel: 'English',
    englishLabel: 'English',
    bcp47: 'en-IN',
    voicePrefixes: ['en-in', 'en-us', 'en-gb', 'en'],
    buttonLabel: 'Listen & Understand',
    micPrompt: 'Tap the microphone and speak naturally...',
    listeningLabel: 'Listening... speak now',
    explainPageLabel: 'Explain This Page',
    readCartLabel: 'Read My Cart',
    trackOrderLabel: 'Track My Order',
    insightsLabel: 'Listen to My Recommendations',
    sampleLaptopLabel: 'Show me laptops',
    sampleHeadphonesLabel: 'Best headphones',
  },
};

export const LOCALIZED_ERROR_COPY = {
  te: {
    micDenied: 'మైక్రోఫోన్ అనుమతి నిరాకరించబడింది. బ్రౌజర్ సెట్టింగ్స్‌లో మైక్ అనుమతిని ఆన్ చేసి మళ్లీ ప్రయత్నించండి.',
    sttUnsupported: 'ఈ బ్రౌజర్‌లో వాయిస్ గుర్తింపు అందుబాటులో లేదు. మీరు క్రింద టైప్ చేయవచ్చు లేదా బటన్ల ద్వారా వినవచ్చు.',
    noSpeech: 'మీ మాట సరిగా వినిపించలేదు. మళ్లీ మైక్ నొక్కి స్పష్టంగా మాట్లాడండి.',
    ttsUnsupported: 'ఈ బ్రౌజర్‌లో ఆడియో చదివే సదుపాయం లేదు, కానీ సమాచారం క్రింద స్పష్టంగా ఉంది.',
    noNativeVoice: 'మీ డివైజ్‌లో తెలుగు వాయిస్ ప్యాక్ లేదు. క్రింది తెలుగు వివరణ చదవగలరు లేదా డివైజ్ సెట్టింగ్స్‌లో తెలుగు వాయిస్ జోడించండి.',
    networkError: 'క్షమించండి, ప్రస్తుతం ఈ సమాచారం అందుబాటులో లేదు. దయచేసి మళ్లీ ప్రయత్నించండి.',
  },
  hi: {
    micDenied: 'माइक्रोफोन की अनुमति नहीं मिली। कृपया ब्राउज़र सेटिंग्स में माइक की अनुमति चालू करें और फिर कोशिश करें।',
    sttUnsupported: 'इस ब्राउज़र में बोलकर खोजने की सुविधा नहीं है। आप नीचे टाइप कर सकते हैं या बटन दबाकर सुन सकते हैं।',
    noSpeech: 'आपकी आवाज साफ नहीं सुनाई दी। कृपया माइक दबाकर फिर से बोलें।',
    ttsUnsupported: 'इस ब्राउज़र में बोलकर सुनाने की सुविधा उपलब्ध नहीं है, लेकिन पूरी जानकारी नीचे लिखी है।',
    noNativeVoice: 'आपके डिवाइस में हिन्दी आवाज़ इंस्टॉल नहीं है। आप नीचे लिखा विवरण पढ़ सकते हैं या डिवाइस TTS सेटिंग में हिन्दी जोड़ सकते हैं।',
    networkError: 'माफ़ कीजिए, अभी यह जानकारी उपलब्ध नहीं है। कृपया थोड़ी देर बाद फिर से कोशिश करें।',
  },
  en: {
    micDenied: 'Microphone permission was denied. Allow microphone access in your browser settings and try again.',
    sttUnsupported: 'Voice input is not supported in this browser. You can still type below or tap any Listen button.',
    noSpeech: 'No speech was detected. Tap the microphone and speak clearly.',
    ttsUnsupported: 'Audio speech playback is unavailable in this browser, so the full explanation is displayed clearly below.',
    noNativeVoice: 'A dedicated voice pack for this language is unavailable in your browser/OS. Text output is shown clearly below.',
    networkError: "Sorry, that information isn't available right now. Please try again in a moment.",
  },
};

export function isTtsSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function isSttSupported() {
  return Boolean(getSpeechRecognitionCtor());
}

export function getLoadedVoices() {
  if (!isTtsSupported()) return [];
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch {
    return [];
  }
}

export function pickVoiceForLanguage(langCode) {
  const meta = VOICE_LANGUAGES[langCode] || VOICE_LANGUAGES.en;
  const voices = getLoadedVoices();
  if (!voices.length) {
    return { voice: null, hasNativeVoice: false, waitingForVoices: true };
  }

  for (const prefix of meta.voicePrefixes) {
    const exactOrPrefix = voices.find((v) => (v.lang || '').toLowerCase().startsWith(prefix));
    if (exactOrPrefix) {
      return { voice: exactOrPrefix, hasNativeVoice: true, waitingForVoices: false };
    }
  }

  return { voice: null, hasNativeVoice: false, waitingForVoices: false };
}

export function splitIntoSpeechChunks(text) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  // Split at sentence end markers across English, Hindi (|), and Telugu
  const rawParts = clean.split(/(?<=[.!?।])\s+/);
  const chunks = [];
  let buffer = '';
  for (const part of rawParts) {
    if ((buffer + ' ' + part).trim().length <= 180) {
      buffer = (buffer + ' ' + part).trim();
    } else {
      if (buffer) chunks.push(buffer);
      buffer = part.trim();
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks.length ? chunks : [clean];
}

export function stopBrowserSpeech() {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech cancel errors
  }
}

export function speakBrowserText(
  text,
  { lang = 'en', rate = 1.0, onStart, onEnd, onError } = {}
) {
  if (!isTtsSupported()) {
    onError?.('ttsUnsupported');
    return { started: false, hasNativeVoice: false };
  }

  stopBrowserSpeech();
  const meta = VOICE_LANGUAGES[lang] || VOICE_LANGUAGES.en;
  const { voice, hasNativeVoice, waitingForVoices } = pickVoiceForLanguage(lang);
  const chunks = splitIntoSpeechChunks(text);
  if (!chunks.length) {
    onEnd?.();
    return { started: false, hasNativeVoice };
  }

  let cancelled = false;
  let startedNotified = false;

  const speakIndex = (idx) => {
    if (cancelled || idx >= chunks.length) {
      if (!cancelled) onEnd?.();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(chunks[idx]);
    utterance.lang = voice?.lang || meta.bcp47;
    if (voice) utterance.voice = voice;
    utterance.rate = Math.max(0.7, Math.min(1.4, Number(rate) || 1.0));
    utterance.pitch = 1.0;

    utterance.onstart = () => {
      if (!startedNotified) {
        startedNotified = true;
        onStart?.({ hasNativeVoice, waitingForVoices });
      }
    };
    utterance.onend = () => {
      speakIndex(idx + 1);
    };
    utterance.onerror = (evt) => {
      if (evt?.error === 'canceled' || evt?.error === 'interrupted') {
        cancelled = true;
        return;
      }
      onError?.('ttsUnsupported');
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      onError?.('ttsUnsupported');
    }
  };

  speakIndex(0);
  return {
    started: true,
    hasNativeVoice,
    waitingForVoices,
    cancel: () => {
      cancelled = true;
      stopBrowserSpeech();
    },
  };
}
