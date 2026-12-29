// R2L-ADMIN-TIDY: admin pages put stored text (a public sign-up's Zalo field among it) into innerHTML through escapeHtml.
import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml } from '../src/lib/admin-shared.mjs';

// \x26 is the ampersand (kept as an escape so the expected entities cannot be turned back into raw characters)
const AMP = '\x26amp;', LT = '\x26lt;', GT = '\x26gt;', QUOT = '\x26quot;', APOS = '\x26#39;';
const decode = (s) => s.split(LT).join('<').split(GT).join('>').split(QUOT).join('"').split(APOS).join("'").split(AMP).join('\x26');

test('each dangerous character becomes its entity', () => {
  assert.equal(escapeHtml('\x26'), AMP);
  assert.equal(escapeHtml('<'), LT);
  assert.equal(escapeHtml('>'), GT);
  assert.equal(escapeHtml('"'), QUOT);
  assert.equal(escapeHtml("'"), APOS);
  for (const e of [AMP, LT, GT, QUOT, APOS]) assert.ok(e.length > 1 && e.startsWith('\x26') && e.endsWith(';'));
});

test('hostile strings keep no tag and no quote that could leave an attribute', () => {
  for (const bad of ['<img src=x onerror=window.__x=1>', '<script>alert(1)</script>', '" autofocus onfocus="alert(1)', "' onmouseover='alert(1)", '"><svg onload=alert(1)>']) {
    const out = escapeHtml(bad);
    assert.doesNotMatch(out, /[<>"']/, bad);
    assert.equal(decode(out), bad, 'the text reads back the same');
  }
});

test('an ampersand survives a round trip, typed entities stay text, empty values give an empty string', () => {
  assert.equal(escapeHtml('A \x26 B'), `A ${AMP} B`);
  assert.equal(escapeHtml(LT), `${AMP}lt;`);
  assert.equal(decode(escapeHtml(`Tom ${AMP} Jerry <3`)), `Tom ${AMP} Jerry <3`);
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(0), '0');
  assert.equal(escapeHtml('Chị Mai 0901234567'), 'Chị Mai 0901234567');
});
