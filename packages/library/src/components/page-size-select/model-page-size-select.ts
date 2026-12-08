/** Configures the Per page select of a pagination panel. */
export interface PageSizeSelectProps {
  size: number;
  options: number[];
  disabled?: boolean;
  onChange: (size: number) => void;
}
