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
  Award,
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
  { id: 'balanced', label: 'Balanced' },
  { id: 'camera', label: 'Camera' },
  { id: 'battery', label: 'Battery' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'clean_software', label: 'Clean OS' },
];

const QUICK_PROMPTS = [
  'Compare camera, battery & longevity of all 3 picks',
  'Best phone around ₹50,000',
  'Exchange value for this defect?',
  'Repair vs replace math?',
  'Backup & SIM checklist',
];

function getCleanDeviceLabel(context: ReplacementAdvisorContext): string {
  const b = (context.brand || '').trim();
  const m = (context.model || '').trim();
  if ((!b || b.toLowerCase() === 'your') && (!m || m.toLowerCase() === 'device')) {
    return `Your ${context.deviceId ? context.deviceId.charAt(0).toUpperCase() + context.deviceId.slice(1) : 'Smartphone'}`;
  }
  return `${b} ${m}`.trim();
}

function renderInlineBold(text: string, strongClass = 'font-extrabold text-[#103D29]') {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className={strongClass}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

type ParsedBlock =
  | { type: 'heading'; text: string; isVerdict: boolean }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'bullet'; text: string; numPrefix?: string }
  | { type: 'paragraph'; text: string };

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?[\s:-]+(?:\|[\s:-]+)+\|?$/.test(trimmed);
}

function parseMarkdownCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function parseBotBlocks(content: string): { regularBlocks: ParsedBlock[]; verdictBlocks: ParsedBlock[] } {
  const rawLines = content.split('\n');
  const allBlocks: ParsedBlock[] = [];
  let i = 0;

  while (i < rawLines.length) {
    const line = rawLines[i].trim();
    if (!line || /^[-_*]{3,}$/.test(line)) {
      i++;
      continue;
    }

    // Detect markdown pipe table cleanly
    if (line.includes('|') && i + 1 < rawLines.length && isTableSeparatorLine(rawLines[i + 1])) {
      const headers = parseMarkdownCells(line);
      i += 2; // skip header and separator
      const rows: string[][] = [];
      while (i < rawLines.length && rawLines[i].trim().includes('|')) {
        const rowLine = rawLines[i].trim();
        if (!isTableSeparatorLine(rowLine)) {
          rows.push(parseMarkdownCells(rowLine));
        }
        i++;
      }
      if (headers.length > 0 && rows.length > 0) {
        allBlocks.push({ type: 'table', headers, rows });
      }
      continue;
    }

    // Headings (###, ##, # or standalone bold heading line like "**Final Verdict**")
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      const cleanHeading = headingMatch[1].replace(/\*\*/g, '').trim();
      const isVerdict = /final\s+verdict|verdict|our\s+pick|bottom\s+line|winner/i.test(cleanHeading);
      allBlocks.push({ type: 'heading', text: cleanHeading, isVerdict });
      i++;
      continue;
    }

    // Bullet points (- , * , • ) or numbered lists (1. )
    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      allBlocks.push({ type: 'bullet', text: bulletMatch[1].trim() });
      i++;
      continue;
    }

    const numMatch = line.match(/^(\d+\.)\s+(.+)$/);
    if (numMatch) {
      allBlocks.push({ type: 'bullet', text: numMatch[2].trim(), numPrefix: numMatch[1] });
      i++;
      continue;
    }

    // Inline verdict prefix like "**Final Verdict:** ..."
    if (/^(?:\*\*)?(?:final\s+verdict|verdict)\s*:?(?:\*\*)?/i.test(line)) {
      const cleaned = line.replace(/^(?:\*\*)?(?:final\s+verdict|verdict)\s*:?(?:\*\*)?\s*/i, '').trim();
      allBlocks.push({ type: 'heading', text: 'Final Verdict', isVerdict: true });
      if (cleaned) {
        allBlocks.push({ type: 'paragraph', text: cleaned });
      }
      i++;
      continue;
    }

    allBlocks.push({ type: 'paragraph', text: line });
    i++;
  }

  const verdictStartIdx = allBlocks.findIndex((b) => b.type === 'heading' && b.isVerdict);
  if (verdictStartIdx === -1) {
    return { regularBlocks: allBlocks, verdictBlocks: [] };
  }
  return {
    regularBlocks: allBlocks.slice(0, verdictStartIdx),
    verdictBlocks: allBlocks.slice(verdictStartIdx + 1),
  };
}

function renderBlock(block: ParsedBlock, idx: number, isDark = false) {
  if (block.type === 'heading') {
    return (
      <h5
        key={idx}
        className={cn(
          'text-xs sm:text-sm font-extrabold pt-2 first:pt-0 pb-1 border-b',
          isDark
            ? 'text-[#D9E5C4] border-white/15'
            : 'text-[#103D29] border-[#103D29]/10'
        )}
      >
        {block.text}
      </h5>
    );
  }

  if (block.type === 'table') {
    return (
      <div
        key={idx}
        className="w-full overflow-x-auto rounded-xl border border-[#103D29]/15 bg-[#FFF3E5]/40 my-2"
      >
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="bg-[#103D29] text-white">
              {block.headers.map((h, hIdx) => (
                <th key={hIdx} className="px-2.5 py-2 font-extrabold whitespace-nowrap">
                  {h.replace(/\*\*/g, '')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#103D29]/10">
            {block.rows.map((row, rIdx) => (
              <tr key={rIdx} className={rIdx % 2 === 0 ? 'bg-white' : 'bg-[#FFF3E5]/50'}>
                {row.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    className={cn(
                      'px-2.5 py-2 align-top leading-snug min-w-[95px]',
                      cIdx === 0 ? 'font-extrabold text-[#103D29]' : 'text-[#17251D] font-medium'
                    )}
                  >
                    {renderInlineBold(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (block.type === 'bullet') {
    return (
      <div key={idx} className="flex items-start gap-2 leading-relaxed">
        {block.numPrefix ? (
          <span
            className={cn(
              'text-[11px] font-black mt-0.5 flex-shrink-0',
              isDark ? 'text-[#F9C49B]' : 'text-[#103D29]'
            )}
          >
            {block.numPrefix}
          </span>
        ) : (
          <span
            className={cn(
              'w-1.5 h-1.5 rounded-full mt-2 flex-shrink-0',
              isDark ? 'bg-[#F9C49B]' : 'bg-[#103D29]'
            )}
          />
        )}
        <span className={cn('text-xs sm:text-[13px]', isDark ? 'text-white/95' : 'text-[#17251D]')}>
          {renderInlineBold(block.text, isDark ? 'font-extrabold text-[#F9C49B]' : 'font-extrabold text-[#103D29]')}
        </span>
      </div>
    );
  }

  return (
    <p
      key={idx}
      className={cn('text-xs sm:text-[13px] leading-relaxed', isDark ? 'text-white/95' : 'text-[#17251D]')}
    >
      {renderInlineBold(block.text, isDark ? 'font-extrabold text-[#F9C49B]' : 'font-extrabold text-[#103D29]')}
    </p>
  );
}

function FormattedBotMessage({ content }: { content: string }) {
  const { regularBlocks, verdictBlocks } = parseBotBlocks(content);

  return (
    <div className="space-y-2.5">
      {regularBlocks.length > 0 && (
        <div className="space-y-2">
          {regularBlocks.map((block, idx) => renderBlock(block, idx, false))}
        </div>
      )}

      {verdictBlocks.length > 0 && (
        <div className="mt-2 p-3.5 rounded-2xl bg-gradient-to-br from-[#103D29] to-[#174C32] text-white border border-[#D9E5C4]/30 shadow-sm space-y-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#F9C49B]">
            <Award className="w-3.5 h-3.5 text-[#F9C49B]" />
            <span>Final Verdict</span>
          </div>
          <div className="space-y-1">
            {verdictBlocks.map((block, idx) => renderBlock(block, idx, true))}
          </div>
        </div>
      )}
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
        border: 'border-[#103D29]/20 bg-white',
        badge: 'bg-[#D9E5C4] text-[#103D29] border-[#103D29]/20',
        Icon: ArrowDownRight,
      }
    : isSame
    ? {
        border: 'border-[#103D29] bg-white ring-2 ring-[#103D29]/12',
        badge: 'bg-[#103D29] text-white border-[#103D29]',
        Icon: Scale,
      }
    : {
        border: 'border-[#E28E5C]/50 bg-white',
        badge: 'bg-[#F9C49B]/60 text-[#8A411A] border-[#E28E5C]/40',
        Icon: ArrowUpRight,
      };

  const TierIcon = tierStyles.Icon;

  return (
    <div className={cn('rounded-2xl border-2 p-3.5 space-y-2.5 transition-all shadow-xs', tierStyles.border)}>
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <span
            className={cn(
              'inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border',
              tierStyles.badge
            )}
          >
            <TierIcon className="w-3 h-3" />
            <span>{opt.tierLabel}</span>
          </span>
          <h4 className="font-extrabold text-sm sm:text-base text-[#17251D] leading-snug">
            {opt.name}
          </h4>
          <p className="text-[11px] font-bold text-[#68736A]">{opt.bestFor}</p>
        </div>

        <div className="text-right flex-shrink-0 bg-[#FFF3E5] px-2.5 py-1.5 rounded-xl border border-[#103D29]/10">
          <div className="text-sm sm:text-base font-black text-[#103D29]">
            ₹{opt.priceINR.toLocaleString()}
          </div>
          <div className="text-[10px] font-bold text-[#68736A]">
            Net ~₹{opt.netAfterExchangeINR.toLocaleString()} w/ trade-in
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {opt.keySpecs.map((spec, idx) => (
          <span
            key={idx}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FFF3E5]/70 border border-[#103D29]/15 text-[10px] font-bold text-[#17251D]"
          >
            <CheckCircle2 className="w-2.5 h-2.5 text-[#103D29]" />
            <span>{spec}</span>
          </span>
        ))}
      </div>

      <p className="text-[11px] text-[#4A5F52] font-medium leading-relaxed">{opt.whyPickThis}</p>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => onAskAbout(opt.name)}
          className="px-3 py-1.5 rounded-xl bg-[#103D29] hover:bg-[#174C32] text-white text-[11px] font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <MessageSquare className="w-3 h-3 text-[#F9C49B]" />
          <span>Ask AI About This</span>
        </button>

        <a
          href={opt.amazonUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="px-3 py-1.5 rounded-xl bg-[#FFF3E5]/60 hover:bg-[#F9EBDD] border border-[#103D29]/20 text-[#17251D] text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
        >
          <span>Amazon</span>
          <ExternalLink className="w-3 h-3" />
        </a>

        <a
          href={opt.flipkartUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="px-3 py-1.5 rounded-xl bg-[#FFF3E5]/60 hover:bg-[#F9EBDD] border border-[#103D29]/20 text-[#17251D] text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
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
  const deviceLabel = getCleanDeviceLabel(context);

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
          `Here are 3 curated options compared to ${deviceLabel} — below, within, and above your current price bracket:`,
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
        content: data.reply || 'Ask me about any budget, camera comparison, or exchange quote!',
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
        <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px] animate-in fade-in duration-200">
          <div
            className="fixed inset-0"
            onClick={() => onOpenChange(false)}
            aria-hidden="true"
          />

          <aside className="relative z-10 w-full max-w-[600px] h-full bg-[#FFF3E5] border-l-2 border-[#103D29]/20 shadow-2xl flex flex-col">
            {/* Top Drawer Header */}
            <div className="bg-[#103D29] text-white px-5 py-3.5 flex items-center justify-between gap-3 border-b border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[#F9C49B] text-[#103D29] flex items-center justify-center flex-shrink-0 shadow-xs">
                  <Bot className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-sm sm:text-base truncate">
                      Renewix Replacement Advisor
                    </h3>
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#D9E5C4]/20 text-[#D9E5C4] border border-[#D9E5C4]/30">
                      AI
                    </span>
                  </div>
                  <p className="text-[11px] text-[#D9E5C4] truncate font-medium">
                    3 Price-Tier Picks & Q&A · {deviceLabel}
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
            <div className="px-5 py-2 bg-white border-b border-[#103D29]/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 font-bold text-[#17251D]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#103D29]" />
                <span>
                  Current Bracket:{' '}
                  <strong className="text-[#103D29]">
                    ₹{(context.currentPriceINR || 27999).toLocaleString()}
                  </strong>
                </span>
              </div>
              {context.repairCostINR ? (
                <span className="font-bold text-[#68736A]">
                  Repair Est: <strong className="text-[#17251D]">₹{context.repairCostINR.toLocaleString()}</strong>
                </span>
              ) : null}
              {context.exchangeValueINR ? (
                <span className="font-bold text-[#C66C3C]">
                  Trade-In Est: <strong>-₹{context.exchangeValueINR.toLocaleString()}</strong>
                </span>
              ) : null}
            </div>

            {/* Priority Filter Bar (Wraps cleanly without horizontal scroll clipping) */}
            <div className="px-5 py-2.5 bg-[#F9EBDD]/70 border-b border-[#103D29]/10 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#103D29] uppercase tracking-wider mr-1">
                <SlidersHorizontal className="w-3 h-3" />
                Focus:
              </span>
              {FOCUS_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={loadingRecs}
                  onClick={() => handleFocusChange(opt.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer',
                    focusPreference === opt.id
                      ? 'bg-[#103D29] text-white border-[#103D29]'
                      : 'bg-white text-[#17251D] border-[#103D29]/20 hover:bg-[#FFF3E5]'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Chat Messages Feed */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    'flex flex-col gap-1.5',
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  )}
                >
                  <div
                    className={cn(
                      'rounded-2xl px-4 py-3 shadow-xs',
                      msg.role === 'user'
                        ? 'max-w-[85%] bg-[#103D29] text-white rounded-br-sm text-xs sm:text-[13px] font-medium'
                        : 'w-full bg-white border border-[#103D29]/15 rounded-bl-sm'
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
                              `Compare pros, cons, real battery life, and whether ${phoneName} is worth buying over repairing ${deviceLabel}. Give a Final Verdict.`
                            )
                          }
                        />
                      ))}
                    </div>
                  )}

                  <span className="text-[10px] text-[#68736A] font-semibold px-1">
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
                      : 'Analyzing specs, budgets & trade-in verdict...'}
                  </span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Clean Wrapped Quick Prompts (No clipped horizontal scrollbar) */}
            <div className="px-4 py-2.5 bg-white/90 border-t border-[#103D29]/10 flex flex-wrap items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#E28E5C] flex-shrink-0 mr-0.5" />
              {QUICK_PROMPTS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={sendingChat}
                  onClick={() => handleSendMessage(q)}
                  className="px-2.5 py-1 rounded-full bg-[#FFF3E5] hover:bg-[#F9C49B]/50 border border-[#103D29]/15 text-[11px] font-bold text-[#17251D] transition-colors cursor-pointer"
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
                placeholder="Ask anything: phone around 50k, camera vs battery, exchange..."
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
