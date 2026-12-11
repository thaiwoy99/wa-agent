import express from "express";
import { authRouter } from "./routes/auth.routes";
import { productRouter } from "./routes/product.routes";
import { webhookRouter } from "./routes/webhook.routes";
import { errorHandler } from "./middleware/errorHandler";
import { vendorRouter } from "./routes/vendor.routes";
import { orderRouter } from "./routes/order.routes";
import { conversationRouter } from "./routes/conversation.routes";
import { creditRouter } from "./routes/credit.routes";
export const app = express();


// Must come BEFORE express.json(): the signature check needs the raw body.

app.use("/webhooks", webhookRouter);

app.use(express.json());

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRouter);
app.use("/products", productRouter);
app.use("/vendors", vendorRouter);
app.use("/orders", orderRouter);
app.use("/conversations", conversationRouter);
app.use("/credit", creditRouter);

app.use(errorHandler);