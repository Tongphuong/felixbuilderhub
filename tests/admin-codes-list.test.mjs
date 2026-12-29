import test from 'node:test';
import assert from 'node:assert/strict';

import { onRequestGet as listCodes } from '../functions/api/admin/codes.js';
import { isAccessCodeKey } from '../functions/api/_read2lead-v2-state.js';

test('isAccessCodeKey excludes system KV keys', () => {
  assert.equal(isAccessCodeKey('R2L-HOANG-CDMA'), true);
  assert.equal(isAccessCodeKey('progress:R2L-HOANG-CDMA'), false);
  assert.equal(isAccessCodeKey('task:abc'), false);
  assert.equal(isAccessCodeKey('rl:1.2.3.4'), false);
  assert.equal(isAccessCodeKey('leaderboard-cache'), false);
});

test('admin codes list enriches student_name from v2 progress state', async () => {
  const code = 'R2L-ADMIN-V2';
  const records = new Map([
    [code, {
      progress: { completed_packs: 2 },
      student_profile: {},
    }],
    [
      `progress:${code}`,
      {
        schema_version: 2,
        level_reset_version: 20260606,
        access_code: code,
        student_name: 'Huy',
        current_level: 'L2',
        completed_packs: 2,
        coins: 10,
        total_xp: 50,
      },
    ],
    ['leaderboard-cache', { leaders: [], updated_at: '2026-01-01' }],
    ['rl:127.0.0.1', { count: 1 }],
  ]);
  const kv = {
    async list() {
      return {
        keys: Array.from(records.keys()).map((name) => ({ name })),
        cursor: undefined,
        list_complete: true,
      };
    },
    async get(key, options) {
      const value = records.get(key);
      if (!value) return null;
      return options?.type === 'json' ? value : JSON.stringify(value);
    },
    async put(key, value) {
      records.set(key, JSON.parse(value));
    },
  };

  const response = await listCodes({
    request: new Request('https://example.com/api/admin/codes'),
    env: { READ2LEAD_CODES: kv },
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].code, code);
  assert.equal(body.items[0].student_profile.student_name, 'Huy');
  assert.equal(body.items[0].progress.current_level, 'L2');
});

test('admin codes list adds usage and class, and survives damaged records', async () => {
  const values = new Map(Object.entries({
    'admin:classes:v1': { classes: [{ id: 'class-a', name: 'Lớp A', student_codes: ['R2L-USED-1111'] }] },
    'R2L-USED-1111': { issued_at: '2026-12-01', last_used_at: '2026-12-03', student_profile: { student_name: 'Kid' } },
    'progress:R2L-USED-1111': { last_activity_at: '2026-12-09T18:00:00.000Z', completed_pack_ids: ['library:c1-b01-s05', 'pack-9'] },
    'osad_self:R2L-USED-1111': {
      days_seen: ['2026-12-02', '2026-12-10'],
      listens: { 'c1-b01-s05': 2 },
      games: { 'c1-b01-s06': { pic: { best: 2, plays: 1, last_at: '2026-12-04T01:00:00.000Z' } } },
      wake: { 'c1-b01-s07': { plays: 1, last_at: '2026-12-05T01:00:00.000Z' } },
      day: { date: '2026-12-06', paid: 0, n: 1 },
    },
    'r2l_links:R2L-USED-1111': [{ token: 'a' }, { token: 'gone' }],
    'r2l_link:a': { last_used_at: '2026-12-12' },
    'R2L-NONE-2222': { issued_at: '2026-12-02' },
    'R2L-BAD-3333': '{not json',
    'R2L-DMG-4444': { issued_at: '2026-12-03', last_used_at: '2026-12-07' },
    'progress:R2L-DMG-4444': '{not json',
    'osad_self:R2L-DMG-4444': '{not json',
    'r2l_links:R2L-DMG-4444': { not: 'a list' },
  }).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  const kv = {
    async list() { return { keys: [...values.keys()].map((name) => ({ name })), list_complete: true }; },
    async get(key, options) {
      const raw = values.get(key);
      if (raw == null) return null;
      return options?.type === 'json' ? JSON.parse(raw) : raw;
    },
  };
  const response = await listCodes({ request: new Request('https://example.com/api/admin/codes'), env: { READ2LEAD_CODES: kv } });
  assert.equal(response.status, 200);
  const items = Object.fromEntries((await response.json()).items.map((i) => [i.code, i]));
  const usage = (c) => [items[c].last_active, items[c].stories_done, items[c].active_days, items[c].in_class];
  // s05 (library + listen) once, pack-9, s06 = 3 stories. Days: 02, 10 (seen + progress in VN time), 03, 04, 05, 06, 12.
  assert.deepEqual(usage('R2L-USED-1111'), ['2026-12-12', 3, 7, 'Lớp A']);
  assert.equal(items['R2L-USED-1111'].student_profile.student_name, 'Kid');
  assert.deepEqual(usage('R2L-NONE-2222'), [null, 0, 0, null]);
  assert.deepEqual(usage('R2L-BAD-3333'), [null, 0, 0, null]);
  assert.deepEqual(usage('R2L-DMG-4444'), ['2026-12-07', 0, 1, null]);
});

test('admin codes list counts class homework days, and a damaged homework record falls back', async () => {
  const values = new Map(Object.entries({
    'R2L-HOME-1111': { issued_at: '2026-12-01' },
    'osad_hw:R2L-HOME-1111': {
      submissions: [{ task_id: 't1', submitted_at: '2026-12-08T18:00:00.000Z', mark: { marked_at: '2026-12-20T01:00:00.000Z' } }],
      games: { L1_Jan_05: { pic: { first_at: '2026-12-02T01:00:00.000Z', last_at: '2026-12-04T01:00:00.000Z' }, say: null }, L1_Jan_06: null },
      listen_last: { L1_Jan_05: '2026-12-05T01:00:00.000Z' },
      day: { date: '2026-12-06', n: 1 },
    },
    'R2L-DMG-2222': { issued_at: '2026-12-02', last_used_at: '2026-12-07' },
    'osad_hw:R2L-DMG-2222': '{not json',
  }).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  const kv = {
    async list() { return { keys: [...values.keys()].map((name) => ({ name })), list_complete: true }; },
    async get(key, options) {
      const raw = values.get(key);
      if (raw == null) return null;
      return options?.type === 'json' ? JSON.parse(raw) : raw;
    },
  };
  const response = await listCodes({ request: new Request('https://example.com/api/admin/codes'), env: { READ2LEAD_CODES: kv } });
  const items = Object.fromEntries((await response.json()).items.map((i) => [i.code, i]));
  // 02, 04, 05, 06 and the submission on the 9th (Vietnam time). The teacher's mark on the 20th is not activity.
  assert.deepEqual([items['R2L-HOME-1111'].last_active, items['R2L-HOME-1111'].active_days], ['2026-12-09', 5]);
  assert.deepEqual([items['R2L-DMG-2222'].last_active, items['R2L-DMG-2222'].active_days], ['2026-12-07', 1]);
});
