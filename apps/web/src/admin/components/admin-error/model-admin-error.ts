/** Supplies the failure of an operator request. */
export interface AdminErrorProps {
  error: unknown;
  /** Replaces the message of the server. */
  message?: string;
  onRetry?: () => void;
}
