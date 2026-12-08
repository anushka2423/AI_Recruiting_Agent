/** validate({ body, query, params }) with zod schemas; parsed values replace the originals. */
export const validate = (schemas) => (req, _res, next) => {
  if (schemas.body) req.body = schemas.body.parse(req.body);
  if (schemas.query) req.validatedQuery = schemas.query.parse(req.query);
  if (schemas.params) req.params = schemas.params.parse(req.params);
  next();
};
