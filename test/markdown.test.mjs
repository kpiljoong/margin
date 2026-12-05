import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown } from '../public/markdown.js';

test('a line that starts with | but no table is text (it used to hang the preview)', () => {
  assert.equal(renderMarkdown('|'), '<p data-line="0">|</p>');
  assert.equal(renderMarkdown('Before\n| not a table\nafter'), '<p data-line="0">Before</p>\n<p data-line="1">| not a table after</p>');
  assert.match(renderMarkdown('| a | b |\n|---|---|\n| 1 | 2 |'), /<table data-line="0">/, 'a table is still one');
});

test('a quote that starts with [!type] is a callout', () => {
  const html = renderMarkdown('> [!warning] Mind the **gap**\n> Body text.');
  assert.match(html, /<div class="callout callout-warning" data-line="0" data-callout="warning"><div class="callout-title">Mind the <strong>gap<\/strong><\/div>/);
  assert.match(html, /<div class="callout-body"><p data-line="1">Body text.<\/p><\/div>/);
});

test('a callout without a title is named by its type; unknown types are notes', () => {
  assert.match(renderMarkdown('> [!TIP]\n> x'), /callout-tip".*<div class="callout-title">Tip<\/div>/);
  assert.match(renderMarkdown('> [!recipe] Soup'), /class="callout callout-note" data-line="0" data-callout="recipe"><div class="callout-title">Soup<\/div><\/div>/);
});

test('+ or - after the type folds the callout, open or shut', () => {
  assert.match(renderMarkdown('> [!faq]- Why?\n> Because.'), /^<details class="callout callout-important"[^>]*><summary class="callout-title">Why\?<\/summary>/);
  assert.match(renderMarkdown('> [!faq]+ Why?\n> Because.'), /data-callout="faq" open>/);
});

test('an ordinary quote stays a quote, and the type is escaped', () => {
  assert.match(renderMarkdown('> just [!note] words'), /^<blockquote/);
  assert.doesNotMatch(renderMarkdown('> [!x"onmouseover=y]'), /"onmouseover/);
});

test('a meeting\u2019s marks (#decision, #question\u2026): a small chip in the list item, the list as it is', () => {
  const html = renderMarkdown('- launch\n  - go w/ 20th #decision\n  - press kit? #question\n- other #tag');
  assert.match(html, /<li[^>]*>go w\/ 20th <a href="#" class="tag mark-tag callout-tip" data-tag="decision" title="#decision">decided<\/a><\/li>/);
  assert.match(html, /class="tag mark-tag callout-important" data-tag="question" title="#question">question<\/a>/);
  assert.match(html, /<a href="#" class="tag" data-tag="tag">#tag<\/a>/);
  assert.equal((html.match(/<ul>/g) || []).length, 2, 'the inner list stays inside');
  assert.ok(!html.includes('callout callout-'));
});

test('front matter in TOML (+++, Hugo) as well as YAML; an HTML comment, a block or in a line, not shown', () => {
  const html = renderMarkdown("+++\ntitle = 'T'\n+++\n\n<!--\nnote to self\n- a list in it\n-->\n\n## Heading\n\n<!-- one line -->\nWords <!-- aside --> go on.\n\n`<!-- code -->`");
  assert.match(html, /<pre class="frontmatter">title = &#39;T&#39;<\/pre>/);
  assert.doesNotMatch(html, /note to self|a list in it|one line|aside|\+\+\+/);
  assert.match(html, /<h2 id="heading"[^>]*>Heading<\/h2>/);
  assert.match(html, /Words  go on\./);
  assert.match(html, /<code>&lt;!-- code --&gt;<\/code>/);
});

test('bold and italic go on over the lines of a paragraph, its hard breaks kept', () => {
  const html = renderMarkdown('**One.  \nTwo.  \nThree.**\n\n*a\nb*');
  assert.match(html, /<strong>One\.<br> Two\.<br> Three\.<\/strong>/);
  assert.match(html, /<em>a b<\/em>/);
});

test('a field of its own (Dataview’s key:: value) is a line of its own, as Obsidian shows it; a :: in a sentence is not', () => {
  assert.equal(renderMarkdown('A notes app.\npartOf:: [[Tools]]\nfrom:: [[Weekly]]'),
    '<p data-line="0">A notes app.<br> partOf:: <a href="#" class="internal" data-target="Tools">Tools</a><br> from:: <a href="#" class="internal" data-target="Weekly">Weekly</a></p>');
  assert.equal(renderMarkdown('one\ntwo a::b'), '<p data-line="0">one two a::b</p>');
});
