import http from "node:http";
import type { AddressInfo } from "node:net";
import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";
import type { TestProject } from "vitest/node";

/** A local server for tests that need the Workers runtime's own fetch. */
export default async function setup(project: TestProject) {
  const encoders: Record<string, (data: string) => Buffer> = { gzip: gzipSync, br: brotliCompressSync, deflate: deflateSync };
  const server = http.createServer((request, response) => {
    const encoding = request.url!.slice(1);
    response.writeHead(200, { "content-encoding": encoding }).end(encoders[encoding]!("plain ".repeat(50)));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  project.provide("encodingServer", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  return () => new Promise<void>((resolve) => server.close(() => resolve()));
}

declare module "vitest" {
  export interface ProvidedContext {
    encodingServer: string;
  }
}
