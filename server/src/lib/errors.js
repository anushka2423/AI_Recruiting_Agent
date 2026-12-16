export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const notFound = (what = 'Item') => new AppError(404, 'not_found', `${what} was not found.`);

/** Unwrap a supabase-js response, turning database errors into AppErrors. */
export function unwrap({ data, error }) {
  if (error) {
    if (error.code === '23505') throw new AppError(409, 'conflict', 'That already exists.');
    if (error.code === '23503') throw new AppError(409, 'in_use', 'That is still in use, so it cannot be removed.');
    if (error.code === '22P02') throw new AppError(400, 'bad_request', 'One of the values has the wrong format.');
    throw new AppError(500, 'database_error', error.message);
  }
  return data;
}
