export function stripUrlsForCardCaption(text: string): string {
  return text
    .replace(/\n?\s*https:\/\/(?:t\.me|cryptohobo\.ru)\/[^\s]+/gi, '')
    .replace(/\n*[^\n]*:\s*$/g, (m) => (m.includes('━') ? m : ''))
    .replace(/\n*━+\s*$/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
