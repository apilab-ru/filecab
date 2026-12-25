import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { PosterFetchStatus, PosterSource } from './poster-source';

const ORIGIN = 'https://image.tmdb.org';

let server: Server;
let base: string;
let answer: (path: string, response: ServerResponse) => void;
let paths: string[];
let source: PosterSource;

beforeEach(async () => {
  paths = [];
  server = createServer((request, response) => {
    paths.push(request.url!);
    answer(request.url!, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  source = new PosterSource(ORIGIN, (input, init) =>
    fetch(String(input).replace(ORIGIN, base), init),
  );
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

test.each([
  'https://image.tmdb.org.evil.test/t/p/w342/abc.jpg',
  'https://user@image.tmdb.org/t/p/w342/abc.jpg',
  'http://image.tmdb.org/t/p/w342/abc.jpg',
  'https://image.tmdb.org/t/p/w342/../../secret.jpg',
  'https://image.tmdb.org/t/p/w342/%2e%2e.jpg',
  'https://image.tmdb.org/t/p/w342/abc.svg',
  'https://image.tmdb.org/t/p/w342/abc.jpg?x=1',
  'https://image.tmdb.org/t/p/w342/abc.jpg\n',
  'https://avatars.mds.yandex.net/get/abc.jpg',
  '',
  null,
])('does not accept the poster link %j', (link) => {
  expect(source.fileName(link)).toBeNull();
});

test('downloads a permitted image and keeps the source format', async () => {
  answer = (_path, response) => {
    response.setHeader('Content-Type', 'image/png; charset=binary');
    response.end('image');
  };

  expect(source.fileName(`${ORIGIN}/t/p/w342/aB1.png`)).toBe('aB1.png');
  const result = await source.download('aB1.png');

  expect(result).toMatchObject({
    status: PosterFetchStatus.Image,
    image: { contentType: 'image/png' },
  });
  expect(paths).toEqual(['/t/p/w342/aB1.png']);
});

test('does not follow a redirect', async () => {
  answer = (_path, response) => {
    response.writeHead(302, { Location: `${base}/internal` }).end();
  };

  expect(await source.download('abc.jpg')).toMatchObject({ status: PosterFetchStatus.Failed });
  expect(paths).toEqual(['/t/p/w342/abc.jpg']);
});

test('stops a body over 1 MB that has no content length', async () => {
  let sent = 0;
  answer = (_path, response) => {
    response.setHeader('Content-Type', 'image/jpeg');
    const send = () => {
      while (!response.destroyed && sent < 50_000_000) {
        sent += 65_536;

        if (!response.write(Buffer.alloc(65_536))) {
          response.once('drain', send);

          return;
        }
      }

      response.end();
    };
    send();
  };

  expect(await source.download('abc.jpg')).toEqual({ status: PosterFetchStatus.Rejected });
  expect(sent).toBeLessThan(50_000_000);
});

test.each([
  [200, 'text/html', PosterFetchStatus.Rejected],
  [200, 'image/svg+xml', PosterFetchStatus.Rejected],
  [404, 'text/html', PosterFetchStatus.Rejected],
  [403, 'text/html', PosterFetchStatus.Refused],
  [429, 'text/html', PosterFetchStatus.Refused],
  [500, 'text/html', PosterFetchStatus.Failed],
])('an answer %i with %s gives %s', async (status, type, expected) => {
  answer = (_path, response) => {
    response.writeHead(status, { 'Content-Type': type }).end('body');
  };

  expect(await source.download('abc.jpg')).toMatchObject({ status: expected });
});
