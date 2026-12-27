/** Supplies one operator action. */
export interface ActionButtonProps {
  label: string;
  disabled: boolean;
  /** With it, the action runs only after a confirmation. */
  confirm?: { title: string; description: string };
  onRun: () => void;
}
