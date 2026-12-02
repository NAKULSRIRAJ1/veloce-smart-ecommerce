import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, RefreshCw, RotateCcw, Send, ShoppingCart, Sparkles, Star, User } from 'lucide-react';
import { aiAPI, extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { FALLBACK_PRODUCT_IMAGE, formatCurrency } from '../../utils/format';
import './AssistantPage.css';

const STARTER_PROMPTS = [
  'Wireless headphones under $350',
  'Compare Aether Studio ANC vs Pulse Pro',
  'Best gear for a minimalist desk setup',
  'Is Luminary 27-Inch 4K Monitor in stock?',
  'Affordable accessories under $100',
  'Are any of those cheaper?',
];

const WELCOME_MESSAGE = {
  id: 'welcome',
  sender: 'ASSISTANT',
  intent: 'GREETING',
  response_mode: 'DATABASE_NLP',
  content:
    "Hi! I'm **Veloce AI Shopping Assistant**. Ask me for product recommendations by budget, side-by-side comparisons, live stock availability, or follow-up questions directly from our catalog.",
  products: [],
  comparison: null,
};

function renderFormattedText(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function AssistantPage() {
  const { user } = useAuth();
  const { addItem } = useCart();
  const { showToast } = useToast();
  const bottomRef = useRef(null);

  const storageKey = `veloce_assistant_session_${user?.cust_id || user?.id || 'guest'}`;
  const [sessionKey, setSessionKey] = useState(() => {
    return sessionStorage.getItem(storageKey) || `chat-${Date.now()}`;
  });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState('');
  const [lastFailedQuery, setLastFailedQuery] = useState('');
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);

  useEffect(() => {
    const activeKey = sessionStorage.getItem(storageKey) || `chat-${Date.now()}`;
    sessionStorage.setItem(storageKey, activeKey);
    setSessionKey(activeKey);

    setLoadingHistory(true);
    aiAPI
      .getAssistantHistory(activeKey)
      .then((res) => {
        const hist = res.data?.messages || [];
        if (hist.length > 0) {
          setMessages(
            hist.map((m) => ({
              id: `db-${m.message_id}`,
              sender: m.sender,
              intent: m.intent,
              response_mode: m.response_mode || 'DATABASE_NLP',
              content: m.content,
              products: m.products || [],
              comparison: m.comparison || null,
            }))
          );
        } else {
          setMessages([WELCOME_MESSAGE]);
        }
      })
      .catch(() => {
        setMessages([WELCOME_MESSAGE]);
      })
      .finally(() => setLoadingHistory(false));
  }, [storageKey]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (textOverride = null, { isRetry = false } = {}) => {
    const query = (textOverride ?? input).trim();
    if (!query || sending) {
      if (!query) showToast('Please enter a question before sending.', 'warning');
      return;
    }

    setError('');
    setLastFailedQuery('');
    if (textOverride === null) setInput('');

    if (!isRetry) {
      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, sender: 'USER', content: query },
      ]);
    }
    setSending(true);

    try {
      const res = await aiAPI.chatAssistant(query, sessionKey);
      if (res.data.session_key) {
        setSessionKey(res.data.session_key);
        sessionStorage.setItem(storageKey, res.data.session_key);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${res.data.message_id || Date.now()}`,
          sender: 'ASSISTANT',
          intent: res.data.intent,
          response_mode: res.data.response_mode || 'DATABASE_NLP',
          content: res.data.reply,
          products: res.data.products || [],
          comparison: res.data.comparison || null,
        },
      ]);
    } catch (err) {
      const msg = extractErrorMessage(err, 'AI Shopping Assistant could not respond right now.');
      setError(msg);
      setLastFailedQuery(query);
      showToast(msg, 'error');
    } finally {
      setSending(false);
    }
  };

  const resetChat = () => {
    const freshKey = `chat-${Date.now()}`;
    sessionStorage.setItem(storageKey, freshKey);
    setSessionKey(freshKey);
    setError('');
    setLastFailedQuery('');
    setMessages([
      {
        ...WELCOME_MESSAGE,
        id: 'welcome-reset',
        content: 'Started a fresh shopping session. How can I help you compare or find products today?',
      },
    ]);
  };

  return (
    <div className="container page-enter" style={{ paddingTop: 28 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: 28, fontWeight: 800 }}>AI Shopping Assistant</h1>
            <span className="badge badge-primary"><Sparkles size={12} /> Grounded in Live Catalog</span>
          </div>
          <p style={{ color: 'var(--color-muted)', fontSize: 14, marginTop: 4 }}>
            Retrieves real pricing, stock availability, specs, and customer sentiment directly from Django
          </p>
        </div>

        <button type="button" className="btn btn-outline btn-sm" onClick={resetChat} disabled={sending}>
          <RefreshCw size={14} /> New Conversation
        </button>
      </div>

      <div className="assistant-shell">
        <aside className="assistant-sidebar">
          <div className="card card-pad">
            <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Suggested Queries</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="prompt-chip"
                  disabled={sending}
                  onClick={() => sendMessage(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          <div className="card card-pad" style={{ fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
            <strong style={{ display: 'block', color: 'var(--color-text)', marginBottom: 6 }}>What I can do</strong>
            <div>• Budget filtering (e.g. "under $250", "between $100 and $400")</div>
            <div>• Side-by-side product comparisons ("A vs B")</div>
            <div>• Real-time stock, SKU & sentiment Q&A</div>
            <div>• Contextual follow-ups ("are those in stock?", "cheaper ones")</div>
          </div>
        </aside>

        <section className="card chat-window">
          <div className="chat-messages">
            {loadingHistory ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="skeleton" style={{ height: 64, width: '75%' }} />
                <div className="skeleton" style={{ height: 48, width: '55%', alignSelf: 'flex-end' }} />
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={`chat-bubble-row ${m.sender === 'USER' ? 'user' : ''}`}>
                  <div className={`chat-avatar ${m.sender === 'USER' ? 'user' : 'bot'}`}>
                    {m.sender === 'USER' ? <User size={16} /> : <Bot size={16} />}
                  </div>

                  <div className={`chat-bubble ${m.sender === 'USER' ? 'user' : 'bot'}`}>
                    <div>{renderFormattedText(m.content)}</div>

                    {m.sender === 'ASSISTANT' && m.response_mode === 'LLM_GROUNDED' && (
                      <div style={{ fontSize: 11, color: 'var(--color-primary)', marginTop: 6, fontWeight: 600 }}>
                        LLM Grounded Response
                      </div>
                    )}

                    {m.comparison && m.comparison.length >= 2 && (
                      <div className="table-wrap" style={{ marginTop: 14, background: '#fff', borderRadius: 10, border: '1px solid var(--color-border)' }}>
                        <table className="data-table" style={{ fontSize: 13 }}>
                          <thead>
                            <tr>
                              <th>Attribute</th>
                              {m.comparison.map((c) => (
                                <th key={c.prod_id}>{c.name}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td><strong>Price</strong></td>
                              {m.comparison.map((c) => (
                                <td key={c.prod_id} style={{ fontWeight: 700 }}>{formatCurrency(c.price)}</td>
                              ))}
                            </tr>
                            <tr>
                              <td><strong>Category</strong></td>
                              {m.comparison.map((c) => (
                                <td key={c.prod_id}>{c.category}</td>
                              ))}
                            </tr>
                            <tr>
                              <td><strong>Stock</strong></td>
                              {m.comparison.map((c) => (
                                <td key={c.prod_id}>
                                  <span className={`badge ${c.stock > 0 ? 'badge-success' : 'badge-danger'}`}>
                                    {c.stock > 0 ? `${c.stock} in stock` : 'Out of stock'}
                                  </span>
                                </td>
                              ))}
                            </tr>
                            <tr>
                              <td><strong>Rating</strong></td>
                              {m.comparison.map((c) => (
                                <td key={c.prod_id}>{c.rating} / 5.0</td>
                              ))}
                            </tr>
                            <tr>
                              <td><strong>Review Sentiment</strong></td>
                              {m.comparison.map((c) => (
                                <td key={c.prod_id}>{c.sentiment}</td>
                              ))}
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}

                    {m.products && m.products.length > 0 && (
                      <div className="chat-products-grid">
                        {m.products.map((prod) => (
                          <div key={prod.prod_id} className="chat-mini-card">
                            <Link to={`/products/${prod.prod_id}`}>
                              <img
                                src={prod.image_url || FALLBACK_PRODUCT_IMAGE}
                                alt={prod.name}
                                loading="lazy"
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                                }}
                              />
                            </Link>
                            <div style={{ fontSize: 11.5, color: 'var(--color-primary)', fontWeight: 600 }}>
                              {prod.category_name}
                            </div>
                            <Link to={`/products/${prod.prod_id}`} style={{ fontWeight: 700, fontSize: 13.5, lineHeight: 1.3 }}>
                              {prod.name}
                            </Link>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--color-muted)' }}>
                              <span style={{ fontWeight: 800, color: 'var(--color-text)', fontSize: 14 }}>
                                {formatCurrency(prod.price)}
                              </span>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <Star size={12} fill="#F59E0B" color="#F59E0B" /> {Number(prod.rating).toFixed(1)}
                              </span>
                            </div>
                            <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                style={{ flex: 1 }}
                                disabled={prod.stock <= 0}
                                onClick={() => {
                                  const res = addItem(prod, 1);
                                  showToast(res.message, res.ok ? 'success' : 'warning');
                                }}
                              >
                                <ShoppingCart size={13} /> {prod.stock > 0 ? 'Add' : 'Sold Out'}
                              </button>
                              <Link to={`/products/${prod.prod_id}`} className="btn btn-outline btn-sm">
                                View
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {sending && (
              <div className="chat-bubble-row">
                <div className="chat-avatar bot"><Bot size={16} /></div>
                <div className="chat-bubble bot" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="typing-dots" aria-label="AI is typing">
                    <span /><span /><span />
                  </span>
                  <span style={{ color: 'var(--color-muted)', fontSize: 13.5 }}>
                    Checking live inventory & catalog...
                  </span>
                </div>
              </div>
            )}

            {error && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-danger-soft)',
                  color: '#B91C1C',
                  fontSize: 13.5,
                }}
              >
                <span>{error}</span>
                {lastFailedQuery && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => sendMessage(lastFailedQuery, { isRetry: true })}
                  >
                    <RotateCcw size={13} /> Retry
                  </button>
                )}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            className="chat-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <input
              className="form-control"
              placeholder="Ask about products, budgets, comparisons, or stock..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
            />
            <button type="submit" className="btn btn-primary" disabled={sending || !input.trim()}>
              <Send size={16} />
              Send
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
