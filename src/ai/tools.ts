import { z } from "zod";
import * as orderModel from "../models/order.model";
import * as productModel from "../models/product.model";
import { formatNaira } from "../utils/money";
import type { Tool } from "./aiService";
import { toToolParameters } from "./toolParameters";

type ToolContext = {
  vendorId: string;
  customerId: string;
  sourceMessageId: string;
};

const noInput = z.object({});

const orderInput = z.object({
  items: z
    .array(
      z.object({
        productName: z
          .string()
          .min(1)
          .describe("The product name exactly as listed by list_products"),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1)
    .max(10),
});

export function createTools(context: ToolContext): Tool[] {
  const listProducts: Tool = {
    name: "list_products",
    description:
      "Get the shop's products with their prices and stock. Use this before answering any question about products, prices or availability.",
    parameters: toToolParameters(noInput),
    run: async () => {
      const products = await productModel.findActiveProducts(context.vendorId);

      if (products.length === 0) {
        return "The shop has no products available right now.";
      }

      return products
        .map((p) => {
          const stock = p.stockQty > 0 ? `${p.stockQty} in stock` : "sold out";
          return `- ${p.name}: ${formatNaira(p.priceKobo)} (${stock})`;
        })
        .join("\n");
    },
  };

  const prepareOrder: Tool = {
    name: "prepare_order",
    description:
      "Prepare a draft order when the customer says what they want to buy. This does NOT confirm the order: the customer must reply YES to confirm it.",
    parameters: toToolParameters(orderInput),
    run: async (input) => {
      const parsed = orderInput.safeParse(input);
      if (!parsed.success) {
        return "The draft was NOT prepared: the details were not valid. Ask the customer which products they want and how many (1 to 50 of each).";
      }

      const result = await orderModel.prepareOrder({
        vendorId: context.vendorId,
        customerId: context.customerId,
        sourceMessageId: context.sourceMessageId,
        lines: parsed.data.items,
      });

      if (!result.ok) {
        return `The draft was NOT prepared: ${result.reason}`;
      }

      const lines = result.order.items
        .map((item) => `${item.quantity} x ${item.product.name}`)
        .join(", ");

      return `Draft prepared: ${lines}. Total: ${formatNaira(result.order.totalKobo)}. Tell the customer this summary and ask them to reply YES to confirm.`;
    },
  };

  return [listProducts, prepareOrder];
}