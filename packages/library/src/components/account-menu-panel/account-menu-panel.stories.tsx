import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { SyncDisplayStatus } from '../../models/sync-display-status';
import { AccountMenuPanel } from './account-menu-panel';

const NOW = Date.UTC(2026, 0, 1, 12);

const meta = {
  title: 'Popup/AccountMenuPanel',
  component: AccountMenuPanel,
  args: {
    id: 'account-menu',
    username: 'vik',
    email: 'vik@gmail.com',
    sync: {
      status: SyncDisplayStatus.Idle,
      lastSuccess: NOW - 2 * 60 * 1000,
      locale: 'en',
      now: NOW,
    },
    publicLibraryUrl: 'https://filecab.example/u/vik',
    busy: false,
    onSignOut: fn(),
    onSelect: fn(),
  },
} satisfies Meta<typeof AccountMenuPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Synced: Story = {};

export const WithoutUsername: Story = { args: { username: null, publicLibraryUrl: null } };

export const WithoutNames: Story = {
  args: { username: null, email: null, publicLibraryUrl: null },
};

export const Syncing: Story = {
  args: {
    sync: { status: SyncDisplayStatus.Syncing, lastSuccess: null, locale: 'en', now: NOW },
  },
};

export const Paused: Story = {
  args: { sync: { status: SyncDisplayStatus.Paused, lastSuccess: null, locale: 'en', now: NOW } },
};

export const SyncError: Story = {
  args: { sync: { status: SyncDisplayStatus.Error, lastSuccess: null, locale: 'en', now: NOW } },
};
