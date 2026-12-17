/** The engine and the dossier must agree on which sources are usable links. */
export function isSourceUrl(value: string): boolean {
  if (!/^https?:\/\/[^/\s\\][^\s\\]*$/i.test(value)) return false;
  try {
    const page = new URL(value);
    return !!page.hostname && !page.username && !page.password;
  } catch {
    return false;
  }
}
