import type { RequestHandler } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import type { LocalAuth } from '../modules/auth/local-auth.js';
import { HttpError } from '../shared/errors/http-error.js';

export function authenticate(auth: LocalAuth): RequestHandler {
  return async (req, res, next) => {
    try {
      const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
      if (!session) return next(new HttpError(401, 'UNAUTHENTICATED'));
      res.locals.verifiedSub = session.user.id;
      next();
    } catch { next(new HttpError(401, 'UNAUTHENTICATED')); }
  };
}
