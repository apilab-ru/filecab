import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { PopupWelcome } from './popup-welcome';

const meta = {
  title: 'Popup/PopupWelcome',
  component: PopupWelcome,
  args: { websiteHost: 'filecab.example', busy: false, onContinue: fn(), onSkip: fn() },
  render: (args) => (
    <div style={{ width: 380 }}>
      <PopupWelcome {...args} />
    </div>
  ),
} satisfies Meta<typeof PopupWelcome>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Busy: Story = { args: { busy: true } };
