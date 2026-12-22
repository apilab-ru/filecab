import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AccountStripState } from '../../models/account-strip-state';
import { AccountStrip } from './account-strip';

const meta = {
  title: 'Popup/AccountStrip',
  component: AccountStrip,
  args: {
    email: 'v•••@gmail.com',
    busy: false,
    onSignIn: fn(),
    onClose: fn(),
    onSwitch: fn(),
    onMerge: fn(),
  },
} satisfies Meta<typeof AccountStrip>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SignedOut: Story = { args: { state: AccountStripState.SignedOut } };

export const Paused: Story = { args: { state: AccountStripState.Paused } };

export const PausedWithoutEmail: Story = {
  args: { state: AccountStripState.Paused, email: null },
};

export const Conflict: Story = { args: { state: AccountStripState.Conflict } };
