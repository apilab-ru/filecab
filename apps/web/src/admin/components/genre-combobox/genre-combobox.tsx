import './genre-combobox.scss';

import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import type { Genre, Locale } from '@filecab/contracts';
import { Icon, IconName } from '@filecab/ui';
import { useInterfacePreferences, useTranslation } from '@filecab/library';
import type { GenreComboboxProps } from './model-genre-combobox';

/** Returns the genre name in the interface language. */
function genreLabel(genre: Genre, locale: Locale) {
  return genre.labels[locale] ?? genre.key;
}

/** Checks the key and the labels of all languages against the typed text. */
function matches(genre: Genre, query: string) {
  const text = query.trim().toLocaleLowerCase();

  return [genre.key, ...Object.values(genre.labels)].some((value) =>
    value.toLocaleLowerCase().includes(text),
  );
}

/** Picks one genre from a list that the typed text filters. */
export function GenreCombobox({
  genres,
  value,
  label,
  unlistedLabel,
  disabled,
  onChange,
}: GenreComboboxProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const id = useId();
  const [open, setOpen] = useState(false);
  // Null until the owner types, so an opened list shows all genres.
  const [query, setQuery] = useState<string | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const selected = genres.find((genre) => genre.key === value);
  const options = query === null ? genres : genres.filter((genre) => matches(genre, query));
  const active = open ? options.findIndex((genre) => genre.key === activeKey) : -1;
  const activeId = active < 0 ? undefined : `${id}-${active}`;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  /** Opens the full list at the selected genre. */
  const show = () => {
    setOpen(true);
    setActiveKey(value);
  };

  /** Closes the list and restores the name of the selected genre. */
  const close = () => {
    setOpen(false);
    setQuery(null);
  };

  /** Selects a genre and closes the list. */
  const pick = (genreKey: string) => {
    onChange(genreKey);
    close();
  };

  /** Moves the active option, picks it or closes the list. */
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();

      if (!open) {
        show();

        return;
      }

      const step = event.key === 'ArrowDown' ? 1 : -1;
      const start = active < 0 && step < 0 ? 0 : active;
      const next = options[(start + step + options.length) % options.length];
      setActiveKey(next?.key ?? null);

      return;
    }

    if (event.key === 'Enter' && open) {
      event.preventDefault();
      const option = options[active];

      if (option) pick(option.key);
    }

    if (event.key === 'Escape' && open) {
      event.preventDefault();
      close();
    }
  };

  return (
    <div className="genre-combobox">
      <input
        className="genre-combobox__input"
        type="text"
        disabled={disabled}
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={activeId}
        autoComplete="off"
        placeholder={label}
        value={query ?? (selected ? genreLabel(selected, locale) : (unlistedLabel ?? ''))}
        onFocus={(event) => event.target.select()}
        onClick={() => !open && show()}
        onBlur={close}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          const text = event.target.value;
          setOpen(true);
          setQuery(text);
          setActiveKey(genres.find((genre) => matches(genre, text))?.key ?? null);
        }}
      />
      <span className="genre-combobox__icon">
        <Icon name={IconName.Down} />
      </span>
      {open && (
        <div
          className="genre-combobox__popup"
          // A press in the popup must not move the focus out of the input, which closes the list.
          onMouseDown={(event) => event.preventDefault()}
        >
          <ul className="genre-combobox__list" id={id} role="listbox" aria-label={label}>
            {options.map((genre, index) => (
              <li
                key={genre.key}
                className="genre-combobox__option"
                id={`${id}-${index}`}
                role="option"
                aria-selected={genre.key === value}
                data-active={index === active || undefined}
                onClick={() => pick(genre.key)}
              >
                {genreLabel(genre, locale)}
              </li>
            ))}
          </ul>
          {!options.length && (
            <p className="genre-combobox__empty" role="status">
              {t('adminNoGenresFound')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
