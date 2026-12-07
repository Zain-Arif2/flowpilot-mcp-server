import { z } from "zod";

export const searchInputSchema = z.object({
  query: z.string().trim().min(1, "query must not be empty"),
  limit: z.number().int().min(1).max(5, "less than or equal to 5").default(3)
});

export const draftInputSchema = z.object({
  complaint: z.string().trim().min(1, "complaint must not be empty"),
  customer_name: z.string().trim().min(1).optional()
});

export const searchToolSchema = {
  query: z.string(),
  limit: z.number().optional()
};

export const draftToolSchema = {
  complaint: z.string(),
  customer_name: z.string().optional()
};
