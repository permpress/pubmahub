export type Method = "GET" | "POST";

export interface TransportRequest {
  url: URL;
  method: Method;
  headers: Headers;
  body?: string;
  signal: AbortSignal;
}

export interface TransportResponse {
  status: number;
  headers: Headers;
  /** Decoded body. Null when the response cannot have one. */
  body: AsyncIterable<Uint8Array> | null;
  /** Releases the connection. Safe to call more than once. */
  close(): void;
}

/**
 * Sends one request without following redirects. Returns "blocked" when the host
 * resolves to an address that is not public. Throws on network failure.
 */
export interface Transport {
  send(request: TransportRequest): Promise<TransportResponse | "blocked">;
}
