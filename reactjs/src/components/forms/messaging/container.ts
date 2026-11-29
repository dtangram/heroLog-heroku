import { connect, ConnectedProps } from 'react-redux';
import {
  fetchMessagings,
  createMessaging,
  fetchMessaging,
} from '../../../store/messagings/actions';

import type { RootState } from '../../../store';
import type { Message } from '../../../store/entities';

/**
 * Every loaded message, keyed by its id, across everyone's messages. The form
 * picks the one whose id is in the URL, if any. (Previously this read
 * state.messagings.byId, but messages are filed by user id first.)
 */
const mapStateToProps = (state: RootState) => {
  const messagesById: Record<string, Message> = {};

  Object.values(state.messagings).forEach(userMessages => {
    Object.entries(userMessages.byId).forEach(([messageId, messageState]) => {
      messagesById[messageId] = messageState.data;
    });
  });

  return { messagesById };
};

const mapDispatchToProps = {
  fetchMessagings,
  createMessaging,
  fetchMessaging,
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ContainerProps = ConnectedProps<typeof connector>;

export default connector;