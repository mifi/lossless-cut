import { it, expect } from 'vitest';

import { escapeTemplateLiteral } from './templateLiteral';

// eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call
const evalTemplate = (template: string) => new Function(`return \`${template}\``)() as unknown;

it('should leave ordinary file names alone', () => {
  expect(escapeTemplateLiteral('My video (1) $5 {a}-merged-123.mp4')).toBe('My video (1) $5 {a}-merged-123.mp4');
});

it('should escape so that the template evaluates to the original string', () => {
  [
    // eslint-disable-next-line no-template-curly-in-string
    'a${1+1}b.mp4',
    // eslint-disable-next-line no-template-curly-in-string
    'a$${1+1}b.mp4',
    // eslint-disable-next-line no-template-curly-in-string
    'a\\${1+1}b.mp4',
    // eslint-disable-next-line no-template-curly-in-string
    'a\\\\${1+1}b.mp4',
    'a`b.mp4',
    // eslint-disable-next-line no-template-curly-in-string
    'a`+(()=>{throw 1})()+`${x}.mp4',
    String.raw`a\b\`.mp4`,
    String.raw`trailing\\`,
    String.raw`\u{41}\n`,
  ].forEach((str) => {
    expect(evalTemplate(escapeTemplateLiteral(str))).toBe(str);
  });
});
