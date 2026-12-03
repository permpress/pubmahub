// The few parts of the Workers runtime this tool uses, so that it needs no type package.

export interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}

export interface Stub {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  HUB: string;
  /** Set as a secret at deploy time. */
  CONTROL_TOKEN: string;
  LEDGER: { idFromName(name: string): unknown; get(id: unknown): Stub };
}
