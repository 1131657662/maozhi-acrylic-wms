import { createConnection } from 'node:net';

export async function assertApiStopped(): Promise<void> {
  for (const port of [4311, 4310]) {
    await new Promise<void>((resolve, reject) => {
      const socket = createConnection({ host: '127.0.0.1', port });
      socket.once('connect', () => {
        socket.destroy();
        reject(new Error(`本地 API ${port} 仍在线，禁止继续迁移`));
      });
      socket.once('error', (error: NodeJS.ErrnoException) => (error.code === 'ECONNREFUSED' ? resolve() : reject(error)));
    });
  }
}
