import { Pause, Play, Square, Volume2 } from 'lucide-react';
import { useVoice } from '../../context/VoiceContext';
import { VOICE_LANGUAGES } from '../../utils/speechEngine';

/**
 * Reusable large, accessible Text-to-Speech action button.
 * Supports reading product details, pages, cart, checkout instructions, orders, or AI insights.
 */
export default function TextToSpeechButton({
  label,
  prodId = null,
  pageMode = null,
  customText = '',
  customTitle = '',
  variant = 'outline',
  size = 'md',
  className = '',
}) {
  const {
    language,
    ttsStatus,
    currentTitle,
    explainProduct,
    explainPage,
    speakText,
    pauseSpeech,
    resumeSpeech,
    stopSpeech,
  } = useVoice();

  const meta = VOICE_LANGUAGES[language] || VOICE_LANGUAGES.en;
  const resolvedLabel = label || meta.buttonLabel;
  const isThisSpeaking =
    (ttsStatus === 'speaking' || ttsStatus === 'paused') &&
    ((customTitle && currentTitle === customTitle) || (!customTitle && Boolean(prodId || pageMode)));

  const handlePrimaryClick = () => {
    if (prodId) {
      explainProduct(prodId, { openPanel: true });
      return;
    }
    if (pageMode) {
      explainPage(pageMode, { openPanel: true, title: resolvedLabel });
      return;
    }
    if (customText) {
      speakText(customText, { title: customTitle || resolvedLabel });
    }
  };

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <button
        type="button"
        className={`btn btn-${variant} btn-${size} ${className}`}
        onClick={handlePrimaryClick}
        style={{ gap: 8, minHeight: 42 }}
      >
        <Volume2 size={17} />
        <span>{resolvedLabel}</span>
        <span className="badge badge-outline" style={{ fontSize: 11, padding: '2px 7px' }}>
          {meta.nativeLabel}
        </span>
      </button>

      {isThisSpeaking && (
        <>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={ttsStatus === 'paused' ? resumeSpeech : pauseSpeech}
            aria-label={ttsStatus === 'paused' ? 'Resume voice' : 'Pause voice'}
          >
            {ttsStatus === 'paused' ? <Play size={14} /> : <Pause size={14} />}
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={stopSpeech}
            aria-label="Stop voice"
          >
            <Square size={14} />
          </button>
        </>
      )}
    </div>
  );
}
