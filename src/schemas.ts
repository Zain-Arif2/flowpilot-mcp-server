import { z } from "zod";

export const searchInputSchema = z.object({
  query: z
    .string()
    .trim()
    .min(1, "query must not be empty")
    .max(500, "query must be 500 characters or fewer"),
  limit: z.number().int().min(1).max(5, "less than or equal to 5").default(3)
});

export const draftInputSchema = z.object({
  complaint: z
    .string()
    .trim()
    .min(1, "complaint must not be empty")
    .max(5000, "complaint must be 5,000 characters or fewer"),
  customer_name: z
    .string()
    .trim()
    .min(1, "customer_name must not be empty")
    .max(60, "customer_name must be 60 characters or fewer")
    .regex(
      /^[\p{L}\p{M} .'-]+$/u,
      "customer_name may contain only letters, spaces, apostrophes, hyphens, and periods on one line"
    )
    .refine((value) => /\p{L}/u.test(value), {
      message: "customer_name must contain at least one letter"
    })
    .optional()
});

export const searchToolSchema = {
  query: z.string(),
  limit: z.number().optional()
};

export const draftToolSchema = {
  complaint: z.string(),
  customer_name: z.string().optional()
};
