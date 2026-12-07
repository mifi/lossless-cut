export interface WhatsNewPlatform {
  os: 'windows' | 'macos' | 'linux',
  windowsStore: boolean,
  mas: boolean,
}

// A list item in versions/*.md that starts with one of these prefixes is only shown on that platform (see RELEASING.md)
const prefixes: Record<string, (platform: WhatsNewPlatform) => boolean> = {
  Windows: ({ os }) => os === 'windows',
  macOS: ({ os }) => os === 'macos',
  Linux: ({ os }) => os === 'linux',
  'Microsoft Store': ({ windowsStore }) => windowsStore,
  'Mac App Store': ({ mas }) => mas,
};

const listItemRegex = /^[-*] (?:\(([^)]+)\))?/;

// Removes the list items (with their indented continuation lines) that are for other platforms.
// Returns undefined if nothing is left
export function filterHighlightsForPlatform(highlightsMd: string, platform: WhatsNewPlatform) {
  const lines: string[] = [];
  let skipping = false;
  for (const line of highlightsMd.split('\n')) {
    const match = listItemRegex.exec(line);
    if (match) {
      const prefix = match[1];
      const isForPlatform = prefix != null ? prefixes[prefix] : undefined;
      skipping = isForPlatform != null && !isForPlatform(platform);
    } else if (line.trim() !== '' && !/^\s/.test(line)) {
      skipping = false;
    }
    if (!skipping) lines.push(line);
  }
  const filtered = lines.join('\n').trim();
  return filtered !== '' ? filtered : undefined;
}
