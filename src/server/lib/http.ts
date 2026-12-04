import { validator } from "hono/validator";
import { z } from "zod";

const POSITIVE_INT_RE = /^[1-9]\d*$/u;

const sqliteErrorFieldsSchema = z.object({
  code: z.string().optional(),
  message: z.string().optional(),
});

const sqliteErrorSchema = sqliteErrorFieldsSchema.extend({
  cause: sqliteErrorFieldsSchema.optional(),
});

export const parseId = (raw: string): number | null => {
  if (!POSITIVE_INT_RE.test(raw)) {
    return null;
  }

  const parsed = Number(raw);

  return Number.isSafeInteger(parsed) ? parsed : null;
};

const isUniqueFields = (
  fields: z.output<typeof sqliteErrorFieldsSchema> | undefined
): boolean => {
  if (fields === undefined) {
    return false;
  }

  return (
    fields.code === "SQLITE_CONSTRAINT_UNIQUE" ||
    (fields.message?.includes("UNIQUE constraint failed") ?? false)
  );
};

export const isUniqueConstraintError = (err: Error): boolean => {
  const parsed = sqliteErrorSchema.safeParse(err);

  if (!parsed.success) {
    return false;
  }

  return isUniqueFields(parsed.data) || isUniqueFields(parsed.data.cause);
};

export const jsonValidator = <T extends z.ZodType>(schema: T) =>
  validator("json", (value: z.input<T>, c) => {
    const parsed = schema.safeParse(value);

    if (!parsed.success) {
      return c.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid request body",
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        400
      );
    }

    return parsed.data;
  });
