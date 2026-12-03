import test from 'node:test';
import assert from 'node:assert/strict';
import { contrastRatio, themeRoles } from '../src/design/tema.js';

test('tenant colors stay intact on actions while text and outlines adapt to both schemes', () => {
  const colors = new Set(['#ff6b00', '#dc2626', '#f7e49c']);
  for (let index = 0; index < 4096; index++) {
    const channels = [...index.toString(16).padStart(3, '0')];
    colors.add('#' + channels.map(channel => channel.repeat(2)).join(''));
  }
  for (const dark of [false, true]) {
    for (const color of colors) {
      const roles = themeRoles(color, color, dark);
      for (const family of ['brand', 'support']) {
        assert.equal(roles[family + '-action'], color);
        assert.ok(contrastRatio(color, roles[family + '-on-action']) >= 4.5);
        for (const surface of [roles.canvas, roles.surface, roles.subtle, roles[family + '-soft']]) {
          assert.ok(contrastRatio(roles[family + '-outline'], surface) >= 3);
          assert.ok(contrastRatio(roles[family + '-ink'], surface) >= 4.5);
        }
      }
    }
  }
});
