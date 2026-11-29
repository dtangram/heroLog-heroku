import { z } from 'zod';
import API from '../API';

/** Where to PUT an image, and the address it will have once it's uploaded */
export interface SignedUpload {
  signedRequest: string;
  url: string;
}

// The API sends { success, data, timestamp }; the signed URL is in data
const signReplySchema = z.object({
  data: z.object({
    signedRequest: z.string().min(1),
    url: z.string().min(1),
  }),
});

/** Asks the API for a signed S3 upload for this file; throws if the reply has no signed URL */
export const signUpload = async (file: File): Promise<SignedUpload> => {
  const reply = signReplySchema.safeParse(
    await API.post('/s3/sign', { fileName: file.name, fileType: file.type })
  );
  if (!reply.success) throw new Error('Invalid S3 response - missing signed URL');
  return reply.data.data;
};