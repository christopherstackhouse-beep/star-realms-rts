import { createFoundationServer } from './server';

const port = Number(process.env.PORT ?? 2567);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new RangeError('PORT must be an integer between 1 and 65535.');
}
const host = process.env.HOST ?? '127.0.0.1';
const server = createFoundationServer();
await server.listen(port, host);
console.log(`Foundation server listening at http://${host}:${port}`);
