import './account-avatar.scss';

import { Icon, IconName } from '@filecab/ui';
import { avatarLetter } from '../../domain/account-state';
import type { AccountAvatarProps } from './model-account-avatar';

/** Shows the first letter of the username or the email, or a person icon. */
export function AccountAvatar({ username, email }: AccountAvatarProps) {
  const letter = avatarLetter(username, email);

  return (
    <span className="account-avatar" aria-hidden="true">
      {letter ?? <Icon name={IconName.User} />}
    </span>
  );
}
