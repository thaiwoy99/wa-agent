import { Router } from "express";
import { changeMode, list, messages, sendMessage } from "../controllers/conversation.controller";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import {
  changeModeSchema,
  conversationIdSchema,
  listMessagesQuerySchema,
  sendMessageSchema,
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
conversationRouter.patch(
  "/:id/mode",
  validate(conversationIdSchema, "params"),
  validate(changeModeSchema),
  changeMode,
);
conversationRouter.post(
  "/:id/messages",
  validate(conversationIdSchema, "params"),
  validate(sendMessageSchema),
  sendMessage,
);