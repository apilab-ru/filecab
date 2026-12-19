import type { Route } from '@playwright/test';

/** Allows the website origin to send owner requests with credentials and custom headers. */
export const API_HEADERS = {
  'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Headers': 'X-Filecab-Request,X-Filecab-Owner,Content-Type',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
};

/** Answers a CORS preflight request. Returns false for other requests. */
export async function preflight(route: Route): Promise<boolean> {
  if (route.request().method() !== 'OPTIONS') return false;

  await route.fulfill({ status: 204, headers: API_HEADERS });

  return true;
}

/** Answers a replication pull with no server changes after the given checkpoint. */
export function emptyPull(route: Route) {
  const checkpoint = route.request().postDataJSON()?.checkpoint ?? { cursor: '0', entryId: null };

  return route.fulfill({
    headers: API_HEADERS,
    json: { schemaVersion: 1, documents: [], checkpoint, hasMore: false },
  });
}
