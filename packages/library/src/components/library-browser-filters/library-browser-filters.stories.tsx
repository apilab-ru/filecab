import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { LibraryBrowserFilters } from './library-browser-filters';
import type { LibraryBrowserFiltersProps } from './model-library-browser-filters';

/** Keeps the query in story state so that the toolbar responds to input. */
function StatefulLibraryFilters(props: LibraryBrowserFiltersProps) {
  const [query, setQuery] = useState(props.query);

  return (
    <LibraryBrowserFilters
      {...props}
      query={query}
      onQueryChange={(value) => {
        setQuery(value);
        props.onQueryChange(value);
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
    onQueryChange: fn(),
    onOpenFilters: fn(),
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
