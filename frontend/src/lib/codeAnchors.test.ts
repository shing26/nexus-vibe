import { describe, expect, it } from 'vitest';
import { anchorsByBlock, parseFencedCodeBlocks, resolveEvidenceAnchors } from './codeAnchors';

const CONTENT = [
  'Intro text.',
  '',
  '```ts',
  'interface ComponentProps {',
  '  title: string;',
  '  features: string[];',
  '}',
  '```',
  '',
  'Then some closing prose that mentions features: string[]; inline maybe.',
  '',
  '```json',
  '{ "a": 1 }',
  '```',
].join('\n');

describe('parseFencedCodeBlocks', () => {
  it('extracts each fenced block with its language and content start line', () => {
    const blocks = parseFencedCodeBlocks(CONTENT);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].language).toBe('ts');
    expect(blocks[0].contentStartLine).toBe(4);
    expect(blocks[0].code.split('\n')).toEqual([
      'interface ComponentProps {',
      '  title: string;',
      '  features: string[];',
      '}',
    ]);
    expect(blocks[1].language).toBe('json');
    expect(blocks[1].contentStartLine).toBe(13);
  });

  it('handles unclosed fences and ignores non-fence lines', () => {
    const blocks = parseFencedCodeBlocks('text\n```js\nconst a = 1;');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].code).toBe('const a = 1;');
    expect(parseFencedCodeBlocks('no fences here')).toEqual([]);
  });
});

describe('resolveEvidenceAnchors', () => {
  it('matches quotes against the block whose text contains them', () => {
    const anchors = resolveEvidenceAnchors(CONTENT, [
      { quote: 'features: string[];', startLine: 3, endLine: 3 },
      { quote: 'interface ComponentProps {', startLine: 1, endLine: 1 },
      { quote: '{ "a": 1 }', startLine: 1, endLine: 1 },
    ]);
    expect(anchors[0]).toMatchObject({ blockIndex: 0, startLine: 3, endLine: 3 });
    expect(anchors[1]).toMatchObject({ blockIndex: 0, startLine: 1, endLine: 1 });
    expect(anchors[2]).toMatchObject({ blockIndex: 1, startLine: 1, endLine: 1 });
  });

  it('normalizes whitespace inside quotes and spans multiple lines', () => {
    const anchors = resolveEvidenceAnchors(CONTENT, [
      { quote: 'title:   string;   features:   string[];', startLine: 2, endLine: 3 },
    ]);
    expect(anchors[0]).toMatchObject({ blockIndex: 0, startLine: 2, endLine: 3 });
  });

  it('maps a whole-content quote into its containing block', () => {
    const anchors = resolveEvidenceAnchors(CONTENT, [
      { quote: '```ts\ninterface ComponentProps {', startLine: 3, endLine: 4 },
    ]);
    expect(anchors[0]).toMatchObject({ blockIndex: 0, startLine: 1, endLine: 1 });
  });

  it('returns null for quotes that match no code, and for empty input', () => {
    expect(resolveEvidenceAnchors(CONTENT, [{ quote: 'not present anywhere', startLine: 1, endLine: 1 }])).toEqual([null]);
    expect(resolveEvidenceAnchors('', [{ quote: 'x' }])).toEqual([null]);
    expect(resolveEvidenceAnchors(CONTENT, null)).toEqual([]);
  });

  it('collects unique anchor lines per block', () => {
    const anchors = resolveEvidenceAnchors(CONTENT, [
      { quote: 'interface ComponentProps {', startLine: 1, endLine: 1 },
      { quote: '  title: string;\n  features: string[];', startLine: 2, endLine: 3 },
    ]);
    const byBlock = anchorsByBlock(anchors);
    expect(byBlock.get(0)).toEqual([1, 2, 3]);
    expect(byBlock.has(1)).toBe(false);
  });
});
