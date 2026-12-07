import { join, relative, isAbsolute } from 'node:path';
import { existsSync } from 'node:fs';
// eslint-disable-next-line import-js/no-extraneous-dependencies
import { app } from 'electron';

// The Microsoft Store (MSIX) version's files under AppData\Roaming (config, log) are really in its package folder, see
// https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-behind-the-scenes
// The app itself sees them at the normal path, but other programs (Explorer, Notepad) don't, so a path we hand to them
// must point to where the file really is.
// identityName (package.json build.appx) + "_" + the publisher ID (a hash of build.appx.publisher)
export const packageFamilyName = '57275mifi.no.LosslessCut_eg8x93dt4dxje';

export default function devirtualizePath(path: string) {
  const localAppData = process.env['LOCALAPPDATA'];
  if (!process.windowsStore || !localAppData) return path;
  const relativePath = relative(app.getPath('appData'), path);
  if (relativePath === '' || relativePath.startsWith('..') || isAbsolute(relativePath)) return path;
  const realPath = join(localAppData, 'Packages', packageFamilyName, 'LocalCache', 'Roaming', relativePath);
  // Files that were there before the app was installed stay at the normal path
  return existsSync(realPath) ? realPath : path;
}
