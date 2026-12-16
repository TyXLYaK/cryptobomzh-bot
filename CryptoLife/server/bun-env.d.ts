/// <reference types="node" />

declare module 'bun' {
  export interface ServerWebSocket<T = unknown> {
    data: T;
    readonly readyState: number;
    send(data: string | ArrayBuffer | Uint8Array): number;
    close(code?: number, reason?: string): void;
    subscribe(topic: string): void;
    unsubscribe(topic: string): void;
    isSubscribed(topic: string): boolean;
  }

  export interface WebSocketHandler<T = unknown> {
    maxPayloadLength?: number;
    idleTimeout?: number;
    open?: (ws: ServerWebSocket<T>) => void;
    message?: (ws: ServerWebSocket<T>, message: string | Buffer) => void | Promise<void>;
    close?: (ws: ServerWebSocket<T>, code?: number, reason?: string) => void;
    drain?: (ws: ServerWebSocket<T>) => void;
  }

  export interface Server<T = unknown> {
    readonly port: number;
    readonly hostname: string;
    upgrade(req: Request, options?: { data?: T }): boolean;
    publish(topic: string, data: string | ArrayBuffer | Uint8Array): number;
    stop(closeActiveConnections?: boolean): void;
  }
}

interface ImportMeta {
  readonly dir: string;
  readonly env: Record<string, string | undefined>;
}

declare var Bun: {
  serve<T = unknown>(options: {
    port?: number;
    hostname?: string;
    fetch: (req: Request, server: import('bun').Server<T>) => Response | Promise<Response | undefined> | undefined;
    websocket?: {
      maxPayloadLength?: number;
      idleTimeout?: number;
      open?: (ws: import('bun').ServerWebSocket<T>) => void;
      message?: (ws: import('bun').ServerWebSocket<T>, message: string | Buffer | Uint8Array) => void | Promise<void>;
      close?: (ws: import('bun').ServerWebSocket<T>, code?: number, reason?: string) => void;
    };
  }): import('bun').Server<T>;
  file(path: string | URL): Blob & {
    exists(): Promise<boolean>;
    text(): Promise<string>;
  };
};
