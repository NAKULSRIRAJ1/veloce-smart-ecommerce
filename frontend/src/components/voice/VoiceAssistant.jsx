import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShoppingCart,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useVoice } from '../../context/VoiceContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { FALLBACK_PRODUCT_IMAGE, formatCurrency } from '../../utils/format';
import { VOICE_LANGUAGES } from '../../utils/speechEngine';
import './VoiceAssistant.css';

function detectRouteContext(pathname) {
  if (pathname.startsWith('/cart')) return { mode: 'cart', prodId: null };
  if (pathname.startsWith('/checkout')) return { mode: 'checkout', prodId: null };
  if (pathname.startsWith('/orders')) return { mode: 'orders', prodId: null };
  if (pathname.startsWith('/assistant')) return { mode: 'insights', prodId: null };
  const prodMatch = pathname.match(/^\/products\/(\d+)/);
  if (prodMatch) return { mode: 'product', prodId: Number(prodMatch[1]) };
  if (pathname.startsWith('/products')) return { mode: 'products', prodId: null };
  return { mode: 'home', prodId: null };
}

export function VoiceAssistantPanel({ embedded = false, onClose }) {
  const location = useLocation();
  const routeCtx = detectRouteContext(location.pathname);

  const {
    language,
    setLanguage,
    speechRate,
    setSpeechRate,
    ttsStatus,
    sttSupported,
    isListening,
    voiceWarning,
    friendlyError,
    currentTitle,
    spokenText,
    lastQuery,
    recommendedProducts,
    pendingConfirmation,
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
    dismissConfirmation,
  } = useVoice();

  const { addItem } = useCart();
  const { showToast } = useToast();
  const [typedCommand, setTypedCommand] = useState('');

  const meta = VOICE_LANGUAGES[language] || VOICE_LANGUAGES.en;

  const handleSubmitText = (e) => {
    e.preventDefault();
    if (!typedCommand.trim()) return;
    sendVoiceCommand(typedCommand.trim(), { currentProductId: routeCtx.prodId });
    setTypedCommand('');
  };

  const handleExplainCurrentScreen = () => {
    if (routeCtx.prodId) {
      explainProduct(routeCtx.prodId, { openPanel: !embedded });
    } else {
      explainPage(routeCtx.mode, { openPanel: !embedded, title: meta.explainPageLabel });
    }
  };

  return (
    <div
      className={embedded ? 'voice-panel-embedded' : 'voice-panel-floating'}
      role="region"
      aria-label="Veloce Voice AI Shopping Guide"
    >
      <div className="voice-header-row">
        <div className="voice-brand">
          <Volume2 size={20} style={{ color: 'var(--color-primary)' }} />
          <span>Veloce Voice AI Guide</span>
        </div>
        {!embedded && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onClose}
            aria-label="Close voice assistant"
          >
            <X size={15} />
          </button>
        )}
      </div>

      {/* Language Selector: Telugu, Hindi, English */}
      <div className="voice-lang-grid" role="group" aria-label="Select Voice Language">
        {['te', 'hi', 'en'].map((code) => {
          const item = VOICE_LANGUAGES[code];
          return (
            <button
              key={code}
              type="button"
              className={`voice-lang-btn ${language === code ? 'active' : ''}`}
              onClick={() => setLanguage(code)}
            >
              <span className="voice-lang-native">{item.nativeLabel}</span>
              <span className="voice-lang-sub">{item.englishLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Large Microphone & Speech Input */}
      <div className="voice-mic-area">
        <button
          type="button"
          className={`voice-mic-btn ${isListening ? 'listening' : ''}`}
          onClick={() => (isListening ? stopListening() : startListening({ currentProductId: routeCtx.prodId }))}
          disabled={!sttSupported}
          aria-label={isListening ? 'Stop listening' : 'Start speaking'}
        >
          {isListening ? <MicOff size={28} /> : <Mic size={28} />}
        </button>
        <div style={{ fontSize: 13.5, fontWeight: 700, textAlign: 'center' }}>
          {isListening ? meta.listeningLabel : meta.micPrompt}
        </div>

        <form onSubmit={handleSubmitText} className="voice-input-row">
          <input
            type="text"
            className="input"
            value={typedCommand}
            onChange={(e) => setTypedCommand(e.target.value)}
            placeholder={
              language === 'te'
                ? 'టైప్ చేసి అడగండి...'
                : language === 'hi'
                ? 'यहाँ लिखकर पूछें...'
                : 'Or type a command here...'
            }
          />
          <button type="submit" className="btn btn-primary btn-sm" aria-label="Send voice query">
            <Send size={15} />
          </button>
        </form>
      </div>

      {/* Speech Playback Controls: Explain, Pause/Resume, Repeat, Stop, Speed */}
      <div className="voice-controls-row">
        <button type="button" className="voice-control-btn active" onClick={handleExplainCurrentScreen}>
          <Volume2 size={15} /> {meta.explainPageLabel}
        </button>

        {ttsStatus === 'speaking' && (
          <button type="button" className="voice-control-btn" onClick={pauseSpeech}>
            <Pause size={15} /> Pause
          </button>
        )}
        {ttsStatus === 'paused' && (
          <button type="button" className="voice-control-btn" onClick={resumeSpeech}>
            <Play size={15} /> Resume
          </button>
        )}
        {spokenText && (
          <button type="button" className="voice-control-btn" onClick={repeatSpeech}>
            <RotateCcw size={15} /> Repeat
          </button>
        )}
        {(ttsStatus === 'speaking' || ttsStatus === 'paused') && (
          <button type="button" className="voice-control-btn" onClick={stopSpeech}>
            <Square size={14} /> Stop
          </button>
        )}

        <select
          className="voice-speed-select"
          aria-label="Speech Speed"
          value={speechRate}
          onChange={(e) => setSpeechRate(Number(e.target.value))}
        >
          <option value={0.8}>0.8x Slow</option>
          <option value={1}>1.0x Normal</option>
          <option value={1.2}>1.2x Fast</option>
        </select>
      </div>

      {/* Friendly Errors & Voice Warnings */}
      {friendlyError && (
        <div className="voice-alert err">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{friendlyError}</span>
        </div>
      )}
      {voiceWarning && (
        <div className="voice-alert warn">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{voiceWarning}</span>
        </div>
      )}

      {/* Sensitive Action Confirmation Gate */}
      {pendingConfirmation && (
        <div className="voice-alert warn" style={{ flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 700 }}>{pendingConfirmation.label} Confirmation Required</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={confirmPendingAction}>
              <CheckCircle2 size={14} /> Continue to Page
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={dismissConfirmation}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Readable Spoken Output Card */}
      {(ttsStatus === 'loading' || spokenText) && (
        <div className="voice-caption-card">
          {lastQuery && (
            <div style={{ fontSize: 12, color: 'var(--color-muted)', marginBottom: 4 }}>
              You asked: &ldquo;{lastQuery}&rdquo;
            </div>
          )}
          <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--color-primary)', marginBottom: 4 }}>
            {ttsStatus === 'loading' ? 'Preparing spoken answer...' : currentTitle}
          </div>
          {ttsStatus !== 'loading' && <div>{spokenText}</div>}
        </div>
      )}

      {/* One-Tap Accessible Quick Commands */}
      <div className="voice-quick-chips">
        <button
          type="button"
          className="voice-chip-btn"
          onClick={() => explainPage('cart', { openPanel: !embedded, title: meta.readCartLabel })}
        >
          🛒 {meta.readCartLabel}
        </button>
        <button
          type="button"
          className="voice-chip-btn"
          onClick={() => explainPage('orders', { openPanel: !embedded, title: meta.trackOrderLabel })}
        >
          📦 {meta.trackOrderLabel}
        </button>
        <button
          type="button"
          className="voice-chip-btn"
          onClick={() => explainPage('insights', { openPanel: !embedded, title: meta.insightsLabel })}
        >
          ✨ {meta.insightsLabel}
        </button>
        <button
          type="button"
          className="voice-chip-btn"
          onClick={() => sendVoiceCommand(meta.sampleLaptopLabel, { currentProductId: routeCtx.prodId })}
        >
          💻 {meta.sampleLaptopLabel}
        </button>
      </div>

      {/* Matching Products Returned by Voice Search */}
      {recommendedProducts.length > 0 && (
        <div className="voice-mini-products">
          {recommendedProducts.slice(0, 3).map((prod) => (
            <div key={prod.prod_id} className="voice-mini-prod">
              <img
                src={prod.image_url || FALLBACK_PRODUCT_IMAGE}
                alt={prod.name}
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <Link
                  to={`/products/${prod.prod_id}`}
                  style={{ fontWeight: 700, fontSize: 13 }}
                  onClick={() => !embedded && onClose?.()}
                >
                  {prod.name}
                </Link>
                <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>
                  {formatCurrency(prod.price)} • {prod.stock > 0 ? `${prod.stock} left` : 'Out of stock'}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={prod.stock <= 0}
                onClick={() => {
                  const res = addItem(prod, 1);
                  showToast(res.message, res.ok ? 'success' : 'warning');
                }}
                aria-label={`Add ${prod.name} to cart`}
              >
                <ShoppingCart size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function FloatingVoiceAssistant() {
  const { language, panelOpen, setPanelOpen, ttsStatus, isListening } = useVoice();
  const meta = VOICE_LANGUAGES[language] || VOICE_LANGUAGES.en;
  const active = isListening || ttsStatus === 'speaking';

  return (
    <>
      {panelOpen && <VoiceAssistantPanel onClose={() => setPanelOpen(false)} />}
      <button
        type="button"
        className={`voice-fab ${active ? 'is-active' : ''}`}
        onClick={() => setPanelOpen((prev) => !prev)}
        aria-expanded={panelOpen}
        aria-label="Open Veloce Voice Listen & Understand Assistant"
      >
        {isListening ? <Mic size={20} /> : <Volume2 size={20} />}
        <span>{meta.buttonLabel}</span>
      </button>
    </>
  );
}
