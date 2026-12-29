import type {
  MarkDecisionList,
  MarkDecisionWriteRequest,
  MarkDecisionWriteResponse,
} from '@filecab/contracts';

/**
 * Sends the private decision requests of the bound owner to the API. The website supplies it with
 * its session cookies and the `X-Filecab-Owner` precondition. A failed request throws, for example a
 * `SyncError` with the API error code.
 */
export interface MarkDecisionTransport {
  /** `GET /api/v1/library/mark-decisions`. */
  list(ownerId: string): Promise<MarkDecisionList>;
  /** `POST /api/v1/library/mark-decisions` with at most 500 writes. */
  write(ownerId: string, request: MarkDecisionWriteRequest): Promise<MarkDecisionWriteResponse>;
}
