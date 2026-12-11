import { useState, useEffect, useRef } from 'react';
import {
  Bot,
  X,
  Send,
  Sparkles,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  ArrowDownRight,
  ArrowUpRight,
  Scale,
  MessageSquare,
  Loader2,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from '../lib/api';
import { cn } from '../lib/utils';

export interface ReplacementOptionCard {
  tier: 'below' | 'same' | 'above';
  tierLabel: string;
  name: string;
  brand: string;
  priceINR: number;
  netAfterExchangeINR: number;
  bestFor: string;
  keySpecs: string[];
  whyPickThis: string;
  amazonUrl: string;
  flipkartUrl: string;
}

interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  options?: ReplacementOptionCard[];
  timestamp: string;
}

export interface ReplacementAdvisorContext {
  deviceId?: string;
  brand?: string;
  model?: string;
  currentPriceINR?: number;
  repairCostINR?: number;
  exchangeValueINR?: number;
  issueLabel?: string;
  score?: number;
  comparison?: string;
}

interface ReplacementAdvisorChatbotProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  context: ReplacementAdvisorContext;
  showFloatingButton?: boolean;
}

const FOCUS_OPTIONS = [
  { id: 'balanced', label: 'Balanced All-Rounder' },
  { id: 'camera', label: 'Camera Focus' },
  { id: 'battery', label: 'Max Battery' },
  { id: 'gaming', label: 'Gaming & Speed' },
  { id: 'clean_software', label: 'Clean OS & Updates' },
];

const QUICK_PROMPTS = [
  'Compare all 3 picks (camera, battery, longevity)',
  'Will Amazon/Flipkart give exchange value for this defect?',
  'Is repairing still smarter than buying any of these?',
  'Checklist to back up WhatsApp, UPI & data before exchange',
];

function renderFormattedLine(line: string, lineIdx: number) {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return (
    <p key={lineIdx} className="leading-relaxed">
      {parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong key={i} className="font-extrabold text-[#103D29]">
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </p>
  );
}

function FormattedBotMessage({ content }: { content: string }) {
  const lines = content.split('\n').filter((l) => l.trim() !== '');
  return (
    <div className="space-y-1.5 text-xs sm:text-[13px] text-[#17251D]">
      {lines.map((line, idx) => renderFormattedLine(line, idx))}
    </div>
  );
}

function TierCard({
  opt,
  onAskAbout,
}: {
  opt: ReplacementOptionCard;
  onAskAbout: (name: string) => void;
}) {
  const isBelow = opt.tier === 'below';
  const isSame = opt.tier === 'same';

  const tierStyles = isBelow
    ? {
        border: 'border-[#103D29]/25 bg-[#D9E5C4]/30',
        badge: 'bg-[#D9E5C4] text-[#103D29] border-[#103D29]/20',
        Icon: ArrowDownRight,
        tag: 'Budget Saver',
      }
    : isSame
    ? {
        border: 'border-[#103D29] bg-white ring-2 ring-[#103D29]/10',
        badge: 'bg-[#103D29] text-white border-[#103D29]',
        Icon: Scale,
        tag: 'Same Budget Pick',
      }
    : {
        border: 'border-[#E28E5C]/50 bg-[#FFF3E5]',
        badge: 'bg-[#F9C49B]/50 text-[#8A411A] border-[#E28E5C]/40',
        Icon: ArrowUpRight,
        tag: 'Premium Step-Up',
      };

  const TierIcon = tierStyles.Icon;

  return (
    <div className={cn('rounded-2xl border-2 p-3.5 space-y-2.5 transition-all shadow-xs', tierStyles.border)}>
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <span
            className={cn(
              'inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border',
              tierStyles.badge
            )}
          >
            <TierIcon className="w-3 h-3" />
            <span>{opt.tierLabel}</span>
          </span>
          <h4 className="font-extrabold text-sm sm:text-base text-[#17251D] leading-snug pt-0.5">
            {opt.name}
          </h4>
          <p className="text-[11px] font-bold text-[#68736A]">{opt.bestFor}</p>
        </div>

        <div className="text-right flex-shrink-0">
          <div className="text-sm sm:text-base font-black text-[#103D29]">
            ₹{opt.priceINR.toLocaleString()}
          </div>
          <div className="text-[10px] font-bold text-[#68736A]">
            Net ~₹{opt.netAfterExchangeINR.toLocaleString()} w/ exchange
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {opt.keySpecs.map((spec, idx) => (
          <span
            key={idx}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/90 border border-[#103D29]/15 text-[10px] font-bold text-[#17251D]"
          >
            <CheckCircle2 className="w-2.5 h-2.5 text-[#103D29]" />
            <span>{spec}</span>
          </span>
        ))}
      </div>

      <p className="text-[11px] text-[#4A5F52] font-medium leading-relaxed">{opt.whyPickThis}</p>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => onAskAbout(opt.name)}
          className="px-2.5 py-1.5 rounded-lg bg-[#103D29] hover:bg-[#174C32] text-white text-[11px] font-extrabold flex items-center gap-1 transition-colors cursor-pointer"
        >
          <MessageSquare className="w-3 h-3 text-[#F9C49B]" />
          <span>Ask AI About This</span>
        </button>

        <a
          href={opt.amazonUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#F9EBDD] border border-[#103D29]/20 text-[#17251D] text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
        >
          <span>Amazon</span>
          <ExternalLink className="w-3 h-3" />
        </a>

        <a
          href={opt.flipkartUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#F9EBDD] border border-[#103D29]/20 text-[#17251D] text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
        >
          <span>Flipkart</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
}

export default function ReplacementAdvisorChatbot({
  isOpen,
  onOpenChange,
  context,
  showFloatingButton = true,
}: ReplacementAdvisorChatbotProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [options, setOptions] = useState<ReplacementOptionCard[]>([]);
  const [focusPreference, setFocusPreference] = useState<string>('balanced');
  const [loadingRecs, setLoadingRecs] = useState<boolean>(false);
  const [sendingChat, setSendingChat] = useState<boolean>(false);
  const [inputText, setInputText] = useState<string>('');
  const [hasInitialized, setHasInitialized] = useState<boolean>(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadRecommendations = async (pref: string, isRefresh = false) => {
    setLoadingRecs(true);
    try {
      const res = await api.getReplacementRecommendations({
        ...context,
        focusPreference: pref,
      });
      const data = res.data || res;
      const recs: ReplacementOptionCard[] = Array.isArray(data.options) ? data.options : [];
      setOptions(recs);

      const newBotMsg: ChatMessage = {
        id: `bot_rec_${Date.now()}`,
        role: 'assistant',
        content:
          data.introMessage ||
          `Here are 3 curated options compared to your ${context.brand || ''} ${context.model || 'device'} — below, within, and above your current price bracket:`,
        options: recs,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => (isRefresh ? [...prev, newBotMsg] : [newBotMsg]));
    } finally {
      setLoadingRecs(false);
    }
  };

  useEffect(() => {
    if (isOpen && !hasInitialized) {
      setHasInitialized(true);
      loadRecommendations(focusPreference, false);
    }
  }, [isOpen, hasInitialized]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loadingRecs, sendingChat]);

  const handleFocusChange = (newFocus: string) => {
    setFocusPreference(newFocus);
    if (!loadingRecs) {
      loadRecommendations(newFocus, messages.length > 0);
    }
  };

  const handleSendMessage = async (textOverride?: string) => {
    const query = (textOverride ?? inputText).trim();
    if (!query || sendingChat) return;

    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      role: 'user',
      content: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!textOverride) setInputText('');
    setSendingChat(true);

    try {
      const historyPayload = nextMessages.map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await api.sendReplacementChat({
        ...context,
        messages: historyPayload,
        currentOptions: options,
      });
      const data = res.data || res;

      const replyMsg: ChatMessage = {
        id: `bot_${Date.now()}`,
        role: 'assistant',
        content: data.reply || 'I can help compare these picks or clarify exchange and pricing details—ask away!',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, replyMsg]);
    } finally {
      setSendingChat(false);
    }
  };

  return (
    <>
      {/* Floating Action Button */}
      {showFloatingButton && !isOpen && (
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          className="fixed bottom-5 right-5 z-40 px-5 py-3.5 rounded-full bg-[#103D29] hover:bg-[#174C32] text-white shadow-editorial-lg border-2 border-[#D9E5C4]/30 flex items-center gap-2.5 font-extrabold text-xs sm:text-sm transition-all hover:scale-[1.03] cursor-pointer"
        >
          <div className="w-7 h-7 rounded-full bg-[#F9C49B] text-[#103D29] flex items-center justify-center">
            <Bot className="w-4 h-4" />
          </div>
          <span>Replace Advisor AI · 3 Phone Picks</span>
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        </button>
      )}

      {/* Slide-Over Drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px] animate-in fade-in duration-200">
          <div
            className="fixed inset-0"
            onClick={() => onOpenChange(false)}
            aria-hidden="true"
          />

          <aside className="relative z-10 w-full max-w-[540px] h-full bg-[#FFF3E5] border-l-2 border-[#103D29]/20 shadow-2xl flex flex-col">
            {/* Top Drawer Header */}
            <div className="bg-[#103D29] text-white px-5 py-4 flex items-center justify-between gap-3 border-b border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[#F9C49B] text-[#103D29] flex items-center justify-center flex-shrink-0 shadow-xs">
                  <Bot className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-base truncate">
                      Renewix Replacement Advisor
                    </h3>
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#D9E5C4]/20 text-[#D9E5C4] border border-[#D9E5C4]/30">
                      AI
                    </span>
                  </div>
                  <p className="text-[11px] text-[#D9E5C4] truncate font-medium">
                    3 Price-Tier Options & Replacement Q&A for {context.brand || 'Your'} {context.model || 'Device'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                aria-label="Close Replacement Chatbot"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live Financial Context Bar */}
            <div className="px-4 py-2.5 bg-white border-b border-[#103D29]/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 font-bold text-[#17251D]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#103D29]" />
                <span>
                  Base Tier: <strong className="text-[#103D29]">₹{(context.currentPriceINR || 26999).toLocaleString()}</strong>
                </span>
              </div>
              {context.repairCostINR ? (
                <span className="font-bold text-[#68736A]">
                  Repair Est: <strong className="text-[#17251D]">₹{context.repairCostINR.toLocaleString()}</strong>
                </span>
              ) : null}
              {context.exchangeValueINR ? (
                <span className="font-bold text-[#E28E5C]">
                  Est. Trade-In: <strong>-₹{context.exchangeValueINR.toLocaleString()}</strong>
                </span>
              ) : null}
            </div>

            {/* Priority Filter Bar (Smart Re-Recommendation) */}
            <div className="px-4 py-2 bg-[#F9EBDD]/70 border-b border-[#103D29]/10 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#103D29] uppercase tracking-wider flex-shrink-0 mr-1">
                <SlidersHorizontal className="w-3 h-3" />
                Priority:
              </span>
              {FOCUS_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={loadingRecs}
                  onClick={() => handleFocusChange(opt.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-bold flex-shrink-0 border transition-all cursor-pointer',
                    focusPreference === opt.id
                      ? 'bg-[#103D29] text-white border-[#103D29]'
                      : 'bg-white text-[#17251D] border-[#103D29]/20 hover:bg-[#FFF3E5]'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Chat Messages Scroll Feed */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    'flex flex-col gap-2',
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  )}
                >
                  <div
                    className={cn(
                      'max-w-[92%] rounded-2xl px-4 py-3 shadow-xs',
                      msg.role === 'user'
                        ? 'bg-[#103D29] text-white rounded-br-sm text-xs sm:text-[13px] font-medium'
                        : 'bg-white border border-[#103D29]/15 rounded-bl-sm'
                    )}
                  >
                    {msg.role === 'user' ? (
                      <p className="leading-relaxed">{msg.content}</p>
                    ) : (
                      <FormattedBotMessage content={msg.content} />
                    )}
                  </div>

                  {/* Render 3 Price-Tier Phone Cards cleanly underneath the bot recommendation */}
                  {msg.role === 'assistant' && msg.options && msg.options.length > 0 && (
                    <div className="w-full space-y-2.5 pt-1">
                      {msg.options.map((opt, idx) => (
                        <TierCard
                          key={`${msg.id}_opt_${idx}`}
                          opt={opt}
                          onAskAbout={(phoneName) =>
                            handleSendMessage(
                              `Tell me the pros, cons, real battery life, and whether ${phoneName} is worth buying over repairing my ${context.brand || ''} ${context.model || 'device'}.`
                            )
                          }
                        />
                      ))}
                    </div>
                  )}

                  <span className="text-[10px] text-[#68736A] font-medium px-1">
                    {msg.role === 'assistant' ? 'Renewix AI' : 'You'} · {msg.timestamp}
                  </span>
                </div>
              ))}

              {(loadingRecs || sendingChat) && (
                <div className="flex items-center gap-2 text-xs font-bold text-[#103D29] bg-white border border-[#103D29]/15 rounded-2xl px-4 py-3 w-fit shadow-xs">
                  <Loader2 className="w-4 h-4 animate-spin text-[#103D29]" />
                  <span>
                    {loadingRecs
                      ? 'Finding 3 price-tier options (Below / Same / Above)...'
                      : 'Analyzing specs, exchange terms & pricing...'}
                  </span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Quick Suggestion Chips */}
            <div className="px-4 py-2 bg-white/80 border-t border-[#103D29]/10 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
              <Sparkles className="w-3.5 h-3.5 text-[#E28E5C] flex-shrink-0" />
              {QUICK_PROMPTS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={sendingChat}
                  onClick={() => handleSendMessage(q)}
                  className="px-3 py-1 rounded-full bg-[#FFF3E5] hover:bg-[#F9C49B]/40 border border-[#103D29]/20 text-[11px] font-bold text-[#17251D] flex-shrink-0 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Chat Input Footer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="p-3.5 bg-white border-t border-[#103D29]/15 flex items-center gap-2"
            >
              <button
                type="button"
                disabled={loadingRecs}
                onClick={() => loadRecommendations(focusPreference, true)}
                title="Refresh 3 Phone Options"
                className="p-2.5 rounded-xl bg-[#FFF3E5] hover:bg-[#F9EBDD] border border-[#103D29]/20 text-[#103D29] transition-colors cursor-pointer flex-shrink-0"
              >
                <RefreshCw className={cn('w-4 h-4', loadingRecs && 'animate-spin')} />
              </button>

              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Ask about camera, battery, exchange value, custom budget..."
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#FFF3E5] border border-[#103D29]/20 focus:border-[#103D29] focus:outline-none text-xs sm:text-sm text-[#17251D] font-medium placeholder:text-[#68736A]"
              />

              <button
                type="submit"
                disabled={!inputText.trim() || sendingChat}
                className="px-4 py-2.5 rounded-xl bg-[#103D29] hover:bg-[#174C32] disabled:opacity-50 text-white font-extrabold text-xs flex items-center gap-1.5 transition-all cursor-pointer flex-shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Ask</span>
              </button>
            </form>
          </aside>
        </div>
      )}
    </>
  );
}
