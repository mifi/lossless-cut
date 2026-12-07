import { describe, expect, it } from 'vitest';

import { filterHighlightsForPlatform } from './whatsNew';
import type { WhatsNewPlatform } from './whatsNew';

const mac: WhatsNewPlatform = { os: 'macos', windowsStore: false, mas: false };
const mas: WhatsNewPlatform = { os: 'macos', windowsStore: false, mas: true };
const windows: WhatsNewPlatform = { os: 'windows', windowsStore: false, mas: false };
const windowsStore: WhatsNewPlatform = { os: 'windows', windowsStore: true, mas: false };
const linux: WhatsNewPlatform = { os: 'linux', windowsStore: false, mas: false };

const md = `- New feature for everyone
- (Windows) Windows fix
- (macOS) macOS fix
  continued on the next line
- (Linux) Linux fix
- (Microsoft Store) Store fix
- (Mac App Store) MAS fix
- (Unknown) Shown everywhere
`;

describe('filterHighlightsForPlatform', () => {
  it('keeps only matching prefixes', () => {
    expect(filterHighlightsForPlatform(md, windows)).toBe('- New feature for everyone\n- (Windows) Windows fix\n- (Unknown) Shown everywhere');
    expect(filterHighlightsForPlatform(md, windowsStore)).toBe('- New feature for everyone\n- (Windows) Windows fix\n- (Microsoft Store) Store fix\n- (Unknown) Shown everywhere');
    expect(filterHighlightsForPlatform(md, mac)).toBe('- New feature for everyone\n- (macOS) macOS fix\n  continued on the next line\n- (Unknown) Shown everywhere');
    expect(filterHighlightsForPlatform(md, mas)).toBe('- New feature for everyone\n- (macOS) macOS fix\n  continued on the next line\n- (Mac App Store) MAS fix\n- (Unknown) Shown everywhere');
    expect(filterHighlightsForPlatform(md, linux)).toBe('- New feature for everyone\n- (Linux) Linux fix\n- (Unknown) Shown everywhere');
  });

  it('keeps text that is not a list item', () => {
    expect(filterHighlightsForPlatform('Some intro\n\n- (Linux) Linux fix\n\nOutro\n', mac)).toBe('Some intro\n\nOutro');
  });

  it('returns undefined when nothing is left', () => {
    expect(filterHighlightsForPlatform('- (Microsoft Store) Store fix\n', mac)).toBeUndefined();
  });
});
