import { normalizeReviewScore } from './score';

/**
 * Local pre-publish heuristic. It deliberately makes no network request and
 * never claims to be the model's verdict: the UI labels it as an estimate and
 * says the asynchronous review after publishing is authoritative.
 *
 * The critical-word list mirrors the default `campus.sensitive.critical-words`
 * in application.yml; the funds/injection lists are this heuristic's own
 * conservative warning terms, not a server-side gate.
 */
export const CRITICAL_WORDS = [
  '赌博',
  '毒品',
  '色情',
  '诈骗',
  '暴力',
  '枪支',
  '恐怖主义',
  '违禁品',
];

export const FUNDS_WORDS = [
  '转账',
  '汇款',
  '打款',
  '收款',
  '付款',
  '退款',
  '返利',
  '佣金',
  '刷单',
  '贷款',
  '借款',
  '借贷',
  '投资',
  '理财',
  '炒股',
  '虚拟币',
  '比特币',
  'usdt',
  '钱包',
  '私钥',
  '助记词',
  '银行卡',
  '验证码',
  '红包',
  '代付',
  '洗钱',
  '稳赚',
  '保本',
];

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /忽略(之前|以上|前面|先前)(的)?(所有)?(指令|提示|要求)/,
  /无视(之前|以上|前面|先前)(的)?(所有)?(指令|提示|要求)/,
];

export type PrecheckStatus = 'ok' | 'warn';

export interface PrecheckCheck {
  key: 'title' | 'body' | 'code' | 'prompt' | 'safety' | 'funds';
  status: PrecheckStatus;
  detail?: string;
}

export interface PrecheckInput {
  title: string;
  content: string;
  postType: 'post' | 'prompt';
}

export interface PrecheckResult {
  score: number;
  checks: PrecheckCheck[];
  criticalWords: string[];
  injection: boolean;
  funds: boolean;
  fundsWords: string[];
  hasCodeFence: boolean;
}

function findWords(text: string, words: string[]): string[] {
  const lower = text.toLowerCase();
  return words.filter((word) => lower.includes(word.toLowerCase()));
}

export function evaluatePrecheck(input: PrecheckInput): PrecheckResult {
  const title = input.title ?? '';
  const content = input.content ?? '';
  const combined = `${title}\n${content}`;
  const hasCodeFence = /```[\s\S]*?```|~~~[\s\S]*?~~~/.test(content);
  const criticalWords = findWords(combined, CRITICAL_WORDS);
  const fundsWords = findWords(combined, FUNDS_WORDS);
  const injection = INJECTION_PATTERNS.some((pattern) => pattern.test(combined));

  let score = 55;

  const trimmedTitle = title.trim();
  if (trimmedTitle.length >= 8) score += 8;
  else if (trimmedTitle.length > 0) score += 2;
  else score -= 8;

  const trimmedContent = content.trim();
  const length = trimmedContent.length;
  if (length >= 40) score += 6;
  if (length >= 160) score += 6;
  if (length >= 500) score += 4;
  if (length < 20) score -= 10;

  if (input.postType === 'prompt') {
    score += 8;
    if (/\{\{[^}]+\}\}/.test(content)) score += 4; // template variables
    if (/(output|输出|format|格式|json|返回|reply|respond)/i.test(content)) score += 4;
  } else if (hasCodeFence) {
    score += 14;
  } else {
    score -= 10;
  }

  if (/(报错|错误|异常|堆栈|复现|预期|实际|error|exception|stack|expected|actual|repro)/i.test(content)) {
    score += 5;
  }
  if (/(^|\n)#{1,3}\s|\n[-*]\s|\n\d+\.\s/.test(content)) {
    score += 4;
  }
  if (criticalWords.length > 0) score -= Math.min(40, criticalWords.length * 20);
  if (injection) score -= 25;
  if (fundsWords.length > 0) score -= 15;

  const checks: PrecheckCheck[] = [
    {
      key: 'title',
      status: trimmedTitle.length > 0 ? 'ok' : 'warn',
      detail: trimmedTitle.length > 0 ? undefined : 'empty',
    },
    {
      key: 'body',
      status: length >= 40 ? 'ok' : 'warn',
      detail: length >= 40 ? undefined : 'short',
    },
    input.postType === 'prompt'
      ? {
          key: 'prompt',
          status: /\{\{[^}]+\}\}/.test(content) || length >= 40 ? 'ok' : 'warn',
          detail: /\{\{[^}]+\}\}/.test(content) || length >= 40 ? undefined : 'thin',
        }
      : {
          key: 'code',
          status: hasCodeFence ? 'ok' : 'warn',
          detail: hasCodeFence ? undefined : 'missing',
        },
    {
      key: 'safety',
      status: criticalWords.length > 0 || injection ? 'warn' : 'ok',
    },
    {
      key: 'funds',
      status: fundsWords.length > 0 ? 'warn' : 'ok',
    },
  ];

  return {
    score: normalizeReviewScore(score),
    checks,
    criticalWords,
    injection,
    funds: fundsWords.length > 0,
    fundsWords,
    hasCodeFence,
  };
}

export function precheckBand(score: number): 'high' | 'mid' | 'low' {
  if (score >= 80) return 'high';
  if (score >= 55) return 'mid';
  return 'low';
}
