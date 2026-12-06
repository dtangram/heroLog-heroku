/// <reference types="jest" />
import express, { NextFunction, Response } from 'express';
import request from 'supertest';
import type { AuthRequest } from '../../middleware/auth';

// Signed in as whoever the test names in x-test-user
jest.mock('../../middleware/auth', () => ({
  requireAccount: (req: AuthRequest, res: Response, next: NextFunction) => {
    const who = req.header('x-test-user');
    if (!who) {
      res.status(401).json({ success: false, error: 'Please sign in to continue.' });
      return;
    }
    req.user = { id: who };
    next();
  },
}));

const mockCreate = jest.fn();
const mockFindAll = jest.fn();
const mockUpdate = jest.fn();
const mockQuery = jest.fn();
jest.mock('../../models', () => ({
  __esModule: true,
  default: {
    Messagings: { create: mockCreate, findAll: mockFindAll, update: mockUpdate },
    sequelize: { query: mockQuery },
  },
}));

import messagingRouter from '../messaging';

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

const app = express();
app.use(express.json());
app.use('/api/messaging', messagingRouter);

const BUYER = '617a8f57-ece6-44df-b59a-74fe4e6bac3d';
const SELLER = '712acaa6-7f3e-4dd3-96c9-ce74650133c9';
const MESSAGE_ID = '185e2f4a-3816-4184-8340-e35ecdde5a22';

// What the Send a Message form sends
const sent = {
  name: 'dothan1',
  email: 'buyer@example.com',
  subject: 'The Amazing Spider-Man #394',
  message: 'I want this book',
  messageUsersId: SELLER,
  userSent: BUYER,
  userId: BUYER,
};

const send = (body: object, as = BUYER) =>
  request(app).post('/api/messaging').set('x-test-user', as).send(body);

describe('POST /api/messaging', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockCreate.mockReset().mockResolvedValue({ id: MESSAGE_ID });
  });

  it('saves the message, with user ids as UUIDs', async () => {
    const res = await send(sent);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ success: true, data: { id: MESSAGE_ID } });
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      subject: 'The Amazing Spider-Man #394',
      message: 'I want this book',
      messageUsersId: SELLER,
      userSent: BUYER,
    }));
  });

  it("won't send a message as someone else", async () => {
    const res = await send({ ...sent, userSent: SELLER });

    expect(res.status).toBe(404);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('needs a sender', async () => {
    const res = await send({ ...sent, userSent: '' });

    expect(res.status).toBe(400);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('turns away a recipient that is not a user id', async () => {
    const res = await send({ ...sent, messageUsersId: '42' });

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain('Message user ID must be a valid UUID.');
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe('GET /api/messaging/signupsMessSent/:userId', () => {
  beforeEach(() => {
    mockFindAll.mockReset().mockResolvedValue([{ toJSON: () => ({ id: MESSAGE_ID, userSent: BUYER }) }]);
  });

  it('finds the messages you sent by your user id', async () => {
    const res = await request(app).get(`/api/messaging/signupsMessSent/${BUYER}`).set('x-test-user', BUYER);

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(mockFindAll).toHaveBeenCalledWith({ where: { userSent: BUYER } });
  });
});

describe('PUT /api/messaging/:id (a reply)', () => {
  // What the Reply form sends: the seller answers the buyer
  const reply = { ...sent, message: 'It is still for sale', messageUsersId: BUYER, userSent: SELLER, userId: SELLER };
  const put = (body: object) =>
    request(app).put(`/api/messaging/${MESSAGE_ID}`).set('x-test-user', SELLER).send(body);

  beforeEach(() => {
    // The seller received the message, so they may reply to it
    mockQuery.mockReset().mockResolvedValue([{ owner: SELLER }]);
    mockUpdate.mockReset().mockResolvedValue([1, [{ toJSON: () => ({ id: MESSAGE_ID }) }]]);
  });

  it('saves a reply to a message whose id is a UUID', async () => {
    const res = await put(reply);

    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ messageUsersId: BUYER, userSent: SELLER }),
      expect.objectContaining({ where: { id: MESSAGE_ID } })
    );
  });

  it("won't reply as someone else", async () => {
    const res = await put({ ...reply, userSent: BUYER });

    expect(res.status).toBe(404);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});