import type { Meta, StoryObj } from '@storybook/react-vite';
import { AccountAvatar } from './account-avatar';

const meta = {
  title: 'Popup/AccountAvatar',
  component: AccountAvatar,
} satisfies Meta<typeof AccountAvatar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Username: Story = { args: { username: 'vik', email: 'vik@gmail.com' } };

export const EmailOnly: Story = { args: { username: null, email: 'anna@gmail.com' } };

export const NoNames: Story = { args: { username: null, email: null } };
