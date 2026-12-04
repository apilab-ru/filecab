import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { LibraryBrowserFilters } from './library-browser-filters';
import type { LibraryBrowserFiltersProps } from './model-library-browser-filters';

/** Keeps the query and the view in story state so that the toolbar responds to input. */
function StatefulLibraryFilters(props: LibraryBrowserFiltersProps) {
  const [query, setQuery] = useState(props.query);
  const [list, setList] = useState(props.list);

  return (
    <LibraryBrowserFilters
      {...props}
      query={query}
      list={list}
      onQueryChange={(value) => {
        setQuery(value);
        props.onQueryChange(value);
      }}
      onToggleView={() => {
        setList(!list);
        props.onToggleView();
      }}
    />
  );
}

const meta = {
  title: 'Library/LibraryBrowserFilters',
  component: LibraryBrowserFilters,
  render: (args) => <StatefulLibraryFilters {...args} />,
  args: {
    query: '',
    activeFilters: 0,
    available: true,
    list: false,
    onQueryChange: fn(),
    onOpenFilters: fn(),
    onToggleView: fn(),
  },
} satisfies Meta<typeof LibraryBrowserFilters>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithActiveFilters: Story = {
  args: { query: 'wind', activeFilters: 3 },
};

export const Unavailable: Story = {
  args: { available: false },
};
