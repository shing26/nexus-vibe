/**
 * Maps review evidence quotes to lines inside the post's fenced code blocks.
 *
 * The ai-service EvidenceExtractor finds a quote either in the whole content
 * or in a fenced snippet, in which case its startLine/endLine are relative to
 * that snippet. The UI needs block-relative line numbers so CodeBlock can draw
 * the accent rail on the exact lines, plus a stable anchor id to scroll to.
 */
export interface FencedCodeBlockInfo {
  index: number;
  language: string;
  code: string;
  /** 1-based line number of the opening fence in the full post content. */
  contentStartLine: number;
}

export interface EvidenceAnchor {
  evidenceIndex: number;
  blockIndex: number;
  startLine: number;
  endLine: number;
}

interface NormalizedText {
  text: string;
  /** For each normalized char, the 0-based index in the original string. */
  originalIndex: number[];
}

/** Collapse whitespace runs to one space and trim, remembering source offsets. */
function normalizeWithMap(input: string): NormalizedText {
  let text = '';
  const originalIndex: number[] = [];
  let pendingSpace = false;
  let hasContent = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      if (hasContent) pendingSpace = true;
      continue;
    }
    if (pendingSpace) {
      text += ' ';
      originalIndex.push(i);
      pendingSpace = false;
    }
    text += ch;
    originalIndex.push(i);
    hasContent = true;
  }
  return { text, originalIndex };
}

function normalizeQuote(quote: string): string {
  return quote.replace(/\s+/g, ' ').trim();
}

function lineAtOffset(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

/** Parse ```lang ... ``` (and ~~~) blocks with their starting content line. */
export function parseFencedCodeBlocks(content: string): FencedCodeBlockInfo[] {
  const blocks: FencedCodeBlockInfo[] = [];
  if (!content) return blocks;
  const lines = content.split('\n');
  let open: { marker: string; language: string; contentStartLine: number; codeLines: string[] } | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fence = line.match(/^\s*(```+|~~~+)\s*([^\s`]*)\s*$/);
    if (!open) {
      if (fence) {
        open = {
          marker: fence[1][0].repeat(3),
          language: (fence[2] || 'text').toLowerCase(),
          contentStartLine: i + 2, // 1-based number of the first code line
          codeLines: [],
        };
      }
      continue;
    }
    if (fence && fence[1].startsWith(open.marker) && !fence[2]) {
      blocks.push({
        index: blocks.length,
        language: open.language,
        code: open.codeLines.join('\n'),
        contentStartLine: open.contentStartLine,
      });
      open = null;
      continue;
    }
    open.codeLines.push(line);
  }
  if (open) {
    // Unclosed fence: markdown renderers still treat the rest as code.
    blocks.push({
      index: blocks.length,
      language: open.language,
      code: open.codeLines.join('\n'),
      contentStartLine: open.contentStartLine,
    });
  }
  return blocks;
}

interface EvidenceLike {
  quote?: string;
  startLine?: number | null;
  endLine?: number | null;
}

interface RawMatch {
  startLine: number;
  endLine: number;
}

function matchInText(haystack: string, quote: string): RawMatch | null {
  const normalizedHaystack = normalizeWithMap(haystack);
  const needle = normalizeQuote(quote);
  if (!needle) return null;
  const at = normalizedHaystack.text.indexOf(needle);
  if (at < 0) return null;
  const startOff = normalizedHaystack.originalIndex[at] ?? 0;
  const endNormIdx = at + needle.length - 1;
  const endOff = normalizedHaystack.originalIndex[endNormIdx] ?? haystack.length - 1;
  return {
    startLine: lineAtOffset(haystack, startOff),
    endLine: lineAtOffset(haystack, endOff),
  };
}

/**
 * Resolve each evidence item to a block-relative line range. Tries every
 * fenced code block first (matching the extractor's snippet mode), then falls
 * back to the full content and maps the range into the block that contains it.
 */
export function resolveEvidenceAnchors(
  content: string,
  evidence: ReadonlyArray<EvidenceLike> | null | undefined,
): Array<EvidenceAnchor | null> {
  const list = evidence ?? [];
  if (!content || list.length === 0) return list.map(() => null);
  const blocks = parseFencedCodeBlocks(content);

  return list.map((item, evidenceIndex) => {
    const quote = item?.quote?.trim();
    if (!quote) return null;

    for (const block of blocks) {
      const hit = matchInText(block.code, quote);
      if (hit) {
        return {
          evidenceIndex,
          blockIndex: block.index,
          startLine: hit.startLine,
          endLine: Math.max(hit.startLine, hit.endLine),
        };
      }
    }

    // Whole-content fallback: the extractor sometimes quotes across the body.
    const hit = matchInText(content, quote);
    if (hit) {
      for (const block of blocks) {
        const blockStart = block.contentStartLine;
        const blockEnd = blockStart + block.code.split('\n').length - 1;
        const overlapStart = Math.max(hit.startLine, blockStart);
        const overlapEnd = Math.min(hit.endLine, blockEnd);
        if (overlapStart <= overlapEnd && hit.endLine >= blockStart && hit.startLine <= blockEnd) {
          return {
            evidenceIndex,
            blockIndex: block.index,
            startLine: overlapStart - blockStart + 1,
            endLine: overlapEnd - blockStart + 1,
          };
        }
      }
    }

    // Last resort: trust the extractor's own block-relative line numbers when
    // the quote text was reflowed or truncated but the line range still fits.
    const startLine = Number(item?.startLine);
    const endLine = Number(item?.endLine ?? item?.startLine);
    if (Number.isInteger(startLine) && startLine > 0 && blocks.length > 0) {
      const block = blocks.find(
        (candidate) =>
          startLine <= candidate.code.split('\n').length &&
          quote.length >= 4 &&
          candidate.code.split('\n').slice(startLine - 1, Math.max(startLine, endLine)).join(' ').includes(quote.split(/\s+/)[0]),
      );
      if (block) {
        return {
          evidenceIndex,
          blockIndex: block.index,
          startLine,
          endLine: Math.max(startLine, Number.isFinite(endLine) ? endLine : startLine),
        };
      }
    }
    return null;
  });
}

export function anchorsByBlock(anchors: ReadonlyArray<EvidenceAnchor | null>): Map<number, number[]> {
  const map = new Map<number, number[]>();
  for (const anchor of anchors) {
    if (!anchor) continue;
    const existing = map.get(anchor.blockIndex) ?? [];
    for (let line = anchor.startLine; line <= anchor.endLine; line += 1) {
      if (!existing.includes(line)) existing.push(line);
    }
    map.set(anchor.blockIndex, existing);
  }
  return map;
}

export function anchorElementId(blockIndex: number, line: number): string {
  return `code-anchor-${blockIndex}-${line}`;
}
