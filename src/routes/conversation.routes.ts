import { Router } from "express";
import { list, messages } from "../controllers/conversation.controller";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import {
  conversationIdSchema,
  listMessagesQuerySchema,
} from "../validators/conversation.validator";

export const conversationRouter = Router();

conversationRouter.use(requireAuth);

conversationRouter.get("/", list);
conversationRouter.get(
  "/:id/messages",
  validate(conversationIdSchema, "params"),
  validate(listMessagesQuerySchema, "query"),
  messages,
);