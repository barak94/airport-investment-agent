// Fixed values of this folder (limits, thresholds, URLs, schemas), in one place.
import { z } from 'zod';

// The request body is checked with zod before anything else runs.
export const chatRequest = z.object({
  sessionId: z.string().min(1).max(100).optional(),
  message: z.string().min(1).max(4000),
});
