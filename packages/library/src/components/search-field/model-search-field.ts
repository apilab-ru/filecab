/** Configures a search field that keeps its own text while the owner types. */
export interface SearchFieldProps {
  /** The applied query, for example from the URL. It can lag behind the typed text. */
  value: string;
  label: string;
  onChange: (value: string) => void;
  /** The block class of the field box, which owns its layout. */
  className: string;
  /** The class of the text field. */
  inputClassName: string;
  maxLength?: number;
}
