import type { RequestHandler } from "express";
import { AppError } from "../utils/AppError";

export const requireOwner: RequestHandler = (req, res, next) => {
  if (req.auth?.role !== "owner") {
    throw new AppError(403, "Only the shop owner can do this");
  }
  next();
};