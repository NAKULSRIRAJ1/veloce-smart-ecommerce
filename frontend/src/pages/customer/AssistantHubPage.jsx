import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bot, Send, ShoppingCart, Sparkles, Volume2, X } from 'lucide-react';
import AssistantPage from './AssistantPage';
import AIInsightsPanel from '../../components/assistant/AIInsightsPanel';
import { VoiceAssistantPanel } from '../../components/voice/VoiceAssistant';
import { aiAPI, extractErrorMessage } from '../../services/api';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { FALLBACK_PRODUCT_IMAGE, formatCurrency } from '../../utils/format';
import './AssistantHubPage.css';

function findStoredAssistantSessionKey() {
  try {
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (k && /session|assistant|chat/i.test(k)) {
        const val = sessionStorage.getItem(k);
        if (val) return val;
      }
    }
  } catch {
    return '';
  }
  return '';
}

export default function AssistantHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const initialTab = rawTab === 'insights' || rawTab === 'voice' ? rawTab : 'chat';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [chatMountKey, setChatMountKey] = useState(0);

  const [askingChat, setAskingChat] = useState(false);
  const [advisorAnswer, setAdvisorAnswer] = useState(null);
  const [advisorQuery, setAdvisorQuery] = useState('');

  const { addItem } = useCart();
  const { showToast } = useToast();

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'insights' || paramTab === 'chat' || paramTab === 'voice') {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'chat' ? {} : { tab }, { replace: true });
  };

  const handleAskAboutProduct = async (questionText) => {
    const cleanQ = (questionText || '').trim();
    if (!cleanQ) return;

    const storedKey = findStoredAssistantSessionKey();
    setAskingChat(true);
    setAdvisorQuery(cleanQ);

    try {
      const { data } = await aiAPI.chatAssistant(cleanQ, storedKey);
      if (storedKey && data?.session_key === storedKey) {
        // Persist cleanly into the live Assistant chat session and switch straight to the chat view
        setChatMountKey((k) => k + 1);
        switchTab('chat');
        showToast('AI Assistant answered your question in Chat.', 'success');
      } else {
        setAdvisorAnswer({ query: cleanQ, ...data });
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Could not get an answer from the AI Assistant.'), 'error');
    } finally {
      setAskingChat(false);
    }
  };

  const handleFollowUpSubmit = async (e) => {
    e.preventDefault();
    if (!advisorQuery.trim() || askingChat) return;
    await handleAskAboutProduct(advisorQuery);
  };

  return (
    <div className="assistant-hub-wrapper">
      <div className="container" style={{ paddingTop: 20 }}>
        <div className="assistant-mode-bar">
          <button
            type="button"
            className={`assistant-mode-btn ${activeTab === 'chat' ? 'active' : ''}`}
            onClick={() => switchTab('chat')}
          >
            <Bot size={16} /> AI Assistant Chat
          </button>
          <button
            type="button"
            className={`assistant-mode-btn insights-cta ${activeTab === 'insights' ? 'active' : ''}`}
            onClick={() => switchTab('insights')}
          >
            <Sparkles size={16} /> AI Insights &amp; Recommendations
          </button>
          <button
            type="button"
            className={`assistant-mode-btn ${activeTab === 'voice' ? 'active' : ''}`}
            onClick={() => switchTab('voice')}
          >
            <Volume2 size={16} /> Veloce Voice (తెలుగు / हिन्दी / EN)
          </button>
        </div>
      </div>

      {activeTab === 'chat' ? (
        <AssistantPage key={chatMountKey} />
      ) : activeTab === 'voice' ? (
        <div className="container page-enter" style={{ paddingTop: 18, paddingBottom: 42, maxWidth: 780 }}>
          <h1 style={{ fontSize: 26, fontWeight: 800, marginBottom: 6 }}>Veloce Voice – AI Shopping Guide</h1>
          <p style={{ color: 'var(--color-muted)', fontSize: 14, marginBottom: 18 }}>
            Speak or tap to listen to products, prices, cart items, orders, and personalized AI recommendations in Telugu, Hindi, or English.
          </p>
          <VoiceAssistantPanel embedded />
        </div>
      ) : (
        <div className="container page-enter" style={{ paddingTop: 14 }}>
          {(askingChat || advisorAnswer) && (
            <div className="card advisor-reply-drawer">
              <div className="advisor-reply-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                  <Bot size={18} style={{ color: 'var(--color-primary)' }} /> AI Purchase Advisor Response
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setAdvisorAnswer(null)}
                  aria-label="Close advisor response"
                >
                  <X size={14} /> Close
                </button>
              </div>

              {askingChat ? (
                <p style={{ color: 'var(--color-muted)', fontSize: 14, marginTop: 8 }}>
                  Checking live specs, order history, warranty, and compatibility...
                </p>
              ) : (
                advisorAnswer && (
                  <>
                    <div className="advisor-user-q">&ldquo;{advisorAnswer.query}&rdquo;</div>
                    <p style={{ fontSize: 14, lineHeight: 1.6, marginTop: 8 }}>{advisorAnswer.reply}</p>

                    {advisorAnswer.products?.length > 0 && (
                      <div className="advisor-rec-strip">
                        {advisorAnswer.products.map((prod) => (
                          <div key={prod.prod_id} className="advisor-rec-chip">
                            <img
                              src={prod.image_url || FALLBACK_PRODUCT_IMAGE}
                              alt={prod.name}
                              onError={(e) => {
                                e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                              }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <Link to={`/products/${prod.prod_id}`} style={{ fontWeight: 700, fontSize: 13 }}>
                                {prod.name}
                              </Link>
                              <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>
                                {formatCurrency(prod.price)}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                const res = addItem(prod, 1);
                                showToast(res.message, res.ok ? 'success' : 'error');
                              }}
                            >
                              <ShoppingCart size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handleFollowUpSubmit} className="advisor-followup-form">
                      <input
                        type="text"
                        className="input"
                        value={advisorQuery}
                        onChange={(e) => setAdvisorQuery(e.target.value)}
                        placeholder="Ask a follow-up question about warranty, specs, or compatibility..."
                      />
                      <button type="submit" className="btn btn-primary btn-sm" disabled={askingChat}>
                        <Send size={13} /> Ask
                      </button>
                    </form>
                  </>
                )
              )}
            </div>
          )}

          <AIInsightsPanel onAskAboutProduct={handleAskAboutProduct} />
        </div>
      )}
    </div>
  );
}
