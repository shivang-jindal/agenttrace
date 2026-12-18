import { existsSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { createApp, openDatabase } from "@agenttrace/server";
import type { Db } from "@agenttrace/server";
import type { ModelPrice } from "@agenttrace/shared";
import type { Flags } from "../args.ts";
import { flagNumber, flagString } from "../args.ts";
import { resolveDbPath } from "../config.ts";
import { CliError } from "../errors.ts";
import type { CliIo } from "../io.ts";
import { resolvePricing } from "../pricing.ts";

export interface ServeOptions {
  port: number;
  host: string;
  dbPath: string;
  uiDir?: string;
  /** Extra model price rules used for cost estimates at ingest time. */
  pricing?: ModelPrice[];
}

export interface ServeHandle {
  server: Server;
  db: Db;
  url: string;
  close: () => Promise<void>;
}

export function defaultUiDir(): string {
  return resolve(import.meta.dirname, "../../../client/dist");
}

export async function startServer(options: ServeOptions): Promise<ServeHandle> {
  const db = openDatabase(options.dbPath);
  const clientDist = options.uiDir && existsSync(options.uiDir) ? options.uiDir : undefined;
  const app = createApp({ db, clientDist, pricing: options.pricing });
  const server = app.listen(options.port, options.host);

  try {
    await new Promise<void>((resolveListening, reject) => {
      const onError = (error: Error): void => {
        server.off("listening", onListening);
        reject(error);
      };
      const onListening = (): void => {
        server.off("error", onError);
        resolveListening();
      };
      server.once("error", onError);
      server.once("listening", onListening);
    });
  } catch (error) {
    db.close();
    throw error;
  }

  const address = server.address() as AddressInfo;
  return {
    server,
    db,
    url: `http://${options.host}:${address.port}`,
    close: () =>
      new Promise<void>((resolveClose, rejectClose) => {
        server.close((error) => {
          db.close();
          if (error) rejectClose(error);
          else resolveClose();
        });
      }),
  };
}

function waitForShutdownSignal(): Promise<void> {
  return new Promise((resolveSignal) => {
    const stop = (): void => resolveSignal();
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
}

export async function runServe(flags: Flags, io: CliIo): Promise<number> {
  const port = flagNumber(flags, "port", 4318);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new CliError("--port must be an integer between 0 and 65535");
  const host = flagString(flags, "host") ?? "127.0.0.1";
  const dbPath = resolveDbPath(flags);
  const uiDir = flagString(flags, "ui") ?? defaultUiDir();
  const pricing = await resolvePricing(flags);

  const handle = await startServer({ port, host, dbPath, uiDir, pricing });
  io.stdout(`agenttrace listening on ${handle.url}`);
  io.stdout(`database: ${dbPath}`);
  if (!existsSync(uiDir)) {
    io.stdout("UI not built; serving the API landing page. Run `npm run build` to build the React UI.");
  }

  await waitForShutdownSignal();
  await handle.close();
  return 0;
}
