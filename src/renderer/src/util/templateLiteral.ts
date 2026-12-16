// Escapes a string so that it can be put inside a JS template literal and evaluate to itself
// Needed when turning untrusted text (like a file name) into an output file name template, or else `${...}` in it would be run as code
// eslint-disable-next-line import/prefer-default-export
export function escapeTemplateLiteral(str: string) {
  return str.replaceAll(/[\\`]|\$(?=\{)/g, String.raw`\$&`);
}
