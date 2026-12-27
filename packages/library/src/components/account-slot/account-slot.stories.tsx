import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { AuthContext } from '../../models/auth-context';
import type { AuthRepository, AuthState } from '../../models/auth-repository';
import { SyncAccountIssue } from '../../models/sync-account-issue';
import { SyncSettingsContext } from '../../models/sync-settings-context';
import { AccountSlot } from './account-slot';
import type { AccountSlotStoryArgs } from './model-account-slot-story';

/** Shows the slot with a fixed account and synchronization state. */
function SlotStory({ signedIn, username, issue }: AccountSlotStoryArgs) {
  const repository = useMemo(() => {
    const state: AuthState = {
      account: signedIn
        ? { schemaVersion: 1, ownerId: 'story', email: 'vik@gmail.com', operator: false }
        : null,
      busy: false,
      error: null,
    };

    return {
      publicLibrary: {
        read: async () => username,
        address: (name: string) => `https://filecab.example/u/${name}`,
      },
      getSnapshot: () => state,
      subscribe: () => () => {},
      signIn: async () => {},
      signOut: async () => {},
    } as unknown as AuthRepository;
  }, [signedIn, username]);
  const settings = {
    syncSettings: {
      enabled: signedIn && !issue,
      working: false,
      online: false,
      message: '',
      lastSuccess: null,
      refresh: () => {},
      accountIssue: issue,
      bindingEmail: null,
    },
    setSyncSettings: () => {},
    syncPanel: null,
    setSyncPanel: () => {},
  };

  return (
    <AuthContext.Provider value={repository}>
      <SyncSettingsContext.Provider value={settings}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', width: 320, height: 300 }}>
          <AccountSlot />
        </div>
      </SyncSettingsContext.Provider>
    </AuthContext.Provider>
  );
}

const meta = {
  title: 'Popup/AccountSlot',
  component: SlotStory,
} satisfies Meta<typeof SlotStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SignedOut: Story = { args: { signedIn: false, username: null, issue: null } };

export const SignedIn: Story = { args: { signedIn: true, username: 'vik', issue: null } };

export const Conflict: Story = {
  args: { signedIn: true, username: 'vik', issue: SyncAccountIssue.AccountConflict },
};
