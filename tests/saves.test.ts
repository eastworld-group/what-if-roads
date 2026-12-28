import { expect, test } from 'vitest';
import { asCode, fromCode, looksLikeCode } from '../src/saves';
import { encodeIdea } from '../src/share';
const idea = { area: 'makati', edits: [{ id: 1, type: 'close' as const, target: 'road:Ayala Avenue' }] }, packed = encodeIdea(idea);
test('an idea comes back from its code or its link, even with spaces from copying', () => {
  for (const t of [asCode(packed), `  ${asCode(packed).slice(0, 20)}\n${asCode(packed).slice(20)} `, `https://example.com/what-if-roads/#i=${packed}`]) { expect(looksLikeCode(t)).toBe(true); expect(fromCode(t)?.edits).toEqual(idea.edits); }
});
test('ordinary words and broken codes are refused', () => { expect(looksLikeCode('close Ayala Avenue')).toBe(false); for (const t of ['WIR-', 'WIR-abc', 'close Ayala Avenue', '']) expect(fromCode(t)).toBeNull(); });
