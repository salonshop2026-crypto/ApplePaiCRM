import type { StoreOrder } from '@/contexts/StoreContext';
import { businessDay, money } from '@/utils/reporting';

export type StoreSalesTimeframe = 'daily' | 'monthly' | 'yearly';

export interface StoreSalesPeriod {
  timeframe: StoreSalesTimeframe;
  selectedDate: string;
  selectedMonth: string;
  selectedYear: string;
}

export interface StoreProductSales {
  name: string;
  quantity: number;
  revenue: number;
  image: string;
}

export function filterStoreOrdersByPeriod(orders: StoreOrder[], period: StoreSalesPeriod): StoreOrder[] {
  const monthPrefix = `${period.selectedYear}-${period.selectedMonth.padStart(2, '0')}`;

  return orders.filter((order) => {
    const orderDay = businessDay(order.orderDate);
    if (!orderDay) return false;
    if (period.timeframe === 'daily') return orderDay === period.selectedDate;
    if (period.timeframe === 'monthly') return orderDay.startsWith(monthPrefix);
    return orderDay.startsWith(period.selectedYear);
  });
}

export function summarizeStoreSales(orders: StoreOrder[]) {
  const paidOrders = orders.filter(
    (order) => order.paymentStatus === 'completed' && order.orderStatus !== 'cancelled',
  );
  const totalRevenue = money(paidOrders.reduce((sum, order) => sum + money(order.totalAmount), 0));
  const productSales = new Map<string, StoreProductSales>();

  for (const order of paidOrders) {
    for (const item of order.items) {
      const existing = productSales.get(item.productId) ?? {
        name: item.productName,
        quantity: 0,
        revenue: 0,
        image: item.productImage,
      };
      existing.quantity += item.quantity;
      existing.revenue = money(existing.revenue + money(item.price) * item.quantity);
      productSales.set(item.productId, existing);
    }
  }

  return {
    paidOrders,
    totalRevenue,
    totalOrders: orders.length,
    completedPayments: paidOrders.length,
    averageOrderValue: paidOrders.length ? Math.round(totalRevenue / paidOrders.length) : 0,
    topSellingProducts: [...productSales.values()].sort((a, b) => b.revenue - a.revenue),
  };
}
