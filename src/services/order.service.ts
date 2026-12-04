import * as orderModel from "../models/order.model";
import { AppError } from "../utils/AppError";
import type { OrderStatus } from "../generated/prisma/client";

async function getOrderOr404(vendorId: string, orderId: string) {
  const order = await orderModel.findOrderForVendor(vendorId, orderId);
  if (!order) {
    throw new AppError(404, "Order not found");
  }
  return order;
}

export async function markPaid(vendorId: string, orderId: string) {
  await getOrderOr404(vendorId, orderId);

  const changed = await orderModel.markOrderPaid(vendorId, orderId);
  if (!changed) {
    throw new AppError(409, "Only orders waiting for payment can be marked paid");
  }

  return getOrderOr404(vendorId, orderId);
}

export async function cancel(vendorId: string, orderId: string) {
  await getOrderOr404(vendorId, orderId);

  const changed = await orderModel.cancelOrder(vendorId, orderId);
  if (!changed) {
    throw new AppError(409, "This order can no longer be cancelled");
  }

  return getOrderOr404(vendorId, orderId);


}


export function list(vendorId: string, status?: OrderStatus) {
  return orderModel.listOrders(vendorId, status);
}