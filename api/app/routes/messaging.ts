import { Router } from 'express';
import * as messagingCtrl from '../controllers/messaging';
import * as validationCtrl from '../controllers/validation';
import { requireAccount } from '../middleware/auth';
import { messageRecipient, ownsBodyField, ownsParam, ownsRecord } from '../middleware/ownership';

const router = Router();

// Messages are private: you can read your own inbox and the messages sent to you
router.use(requireAccount);

// GET /messagings/signups/:userId
// Get all messages received by a user
router.get(
  '/signups/:userId',
  ownsParam('userId'),
  messagingCtrl.getMessagings
);

// GET /messagings/signupsMessSent/:userId
// Get all messages sent by a user
router.get(
  '/signupsMessSent/:userId',
  ownsParam('userId'),
  messagingCtrl.getSentMessagings
);

// POST /messagings
// Send a message. You can only send as yourself.
router.post(
  '/',
  ownsBodyField('userSent'),
  validationCtrl.validate('createMessaging'),
  messagingCtrl.createMessaging
);

// GET /messagings/:id
// Get a single message by ID
router.get(
  '/:id',
  ownsRecord(messageRecipient),
  messagingCtrl.getOneById
);

// PUT /messagings/:id
// Update a message
router.put(
  '/:id',
  ownsRecord(messageRecipient),
  ownsBodyField('userSent', undefined, false),
  validationCtrl.validate('editMessaging'),
  messagingCtrl.updateMessaging
);

// DELETE /messagings/:id
// Delete a message
router.delete(
  '/:id',
  ownsRecord(messageRecipient),
  validationCtrl.validate('deleteMessaging'),
  messagingCtrl.removeMessaging
);

export default router;