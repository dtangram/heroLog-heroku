import { connect, ConnectedProps } from 'react-redux';
import {
  createMessaging,
  fetchMessaging,
  updateMessaging
} from '../../../store/messagings/actions';
import ReplyMessage from './ReplyMessage';

import type { RootState } from '../../../store';
import type { Message } from '../../../store/entities';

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
  createMessaging,
  fetchMessaging,
  updateMessaging
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ContainerProps = ConnectedProps<typeof connector>;

export default connector(ReplyMessage);