import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import type { SearchFieldProps } from './model-search-field';
import './search-field.scss';

/**
 * Shows a search field with a search icon and a Clear button. The field keeps the typed text and
 * the caret while the applied query and its results update. An outside change of the query
 * replaces the text when the field does not have focus.
 */
export function SearchField({
  value,
  label,
  onChange,
  className,
  inputClassName,
  maxLength,
}: SearchFieldProps) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(value);

  useEffect(() => {
    if (document.activeElement !== input.current) setText(value);
  }, [value]);

  /** Shows the text at once and reports it as the new query. */
  const change = (next: string) => {
    setText(next);
    onChange(next);
  };

  return (
    <label className={`search-field ${className}`}>
      <Icon name={IconName.Search} />
      <input
        ref={input}
        className={`search-field__input ${inputClassName}`}
        type="search"
        aria-label={label}
        placeholder={label}
        maxLength={maxLength}
        value={text}
        onChange={(event) => change(event.target.value)}
      />
      {text && (
        <Button
          type="button"
          className="search-field__clear"
          aria-label={t('clearSearch')}
          title={t('clearSearch')}
          onClick={() => {
            change('');
            input.current?.focus();
          }}
        >
          <Icon name={IconName.Close} />
        </Button>
      )}
    </label>
  );
}
