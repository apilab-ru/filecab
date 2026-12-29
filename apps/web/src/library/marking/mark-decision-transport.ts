import type { MarkDecisionList, MarkDecisionWriteResponse } from '@filecab/contracts';
import type { MarkDecisionTransport } from '@filecab/local-library';
import { markRequest } from './mark-request';

const DECISIONS_PATH = '/library/mark-decisions';

/** Sends the private decision requests of the website with its session cookies. */
export const markDecisionTransport: MarkDecisionTransport = {
  list: (ownerId) => markRequest<MarkDecisionList>(ownerId, DECISIONS_PATH, 'GET'),
  write: (ownerId, request) =>
    markRequest<MarkDecisionWriteResponse>(ownerId, DECISIONS_PATH, 'POST', request),
};
