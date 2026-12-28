import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import ts from 'typescript';

/** What a source file can put on the screen: its strings and the text between its tags, comments and names left out. */
function shown(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  if (!/claude|anthropic/i.test(text)) return [];
  const all: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isJsxText(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddleOrTemplateTail(node)
    ) {
      all.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(
    ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    ),
  );
  return all;
}

const app = globSync('src/**/*.{ts,tsx}').filter((file) => !file.endsWith('.test.ts'));
const site = globSync('server/public/*.html');

describe('what people read about the AI', () => {
  it('never says Claude', () => {
    assert.ok(app.length > 100 && site.length > 3);
    for (const file of app) for (const words of shown(file)) assert.doesNotMatch(words, /claude/i, file);
    for (const file of site) assert.doesNotMatch(readFileSync(file, 'utf8'), /claude/i, file);
  });

  it('says who reads their data only where they’re asked for it', () => {
    const naming = app.filter((file) => shown(file).some((words) => /anthropic/i.test(words)));
    assert.deepEqual(naming, ['src/lib/ai.ts']);
    assert.deepEqual(
      site.filter((file) => /anthropic/i.test(readFileSync(file, 'utf8'))),
      ['server/public/privacy.html'],
    );
  });
});
