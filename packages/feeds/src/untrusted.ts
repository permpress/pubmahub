/**
 * HTML exactly as a publisher wrote it. Sanitise it before showing it anywhere.
 * It is an object so that it cannot be passed where a safe string is expected.
 */
export interface UntrustedHtml {
  untrustedHtml: string;
}
