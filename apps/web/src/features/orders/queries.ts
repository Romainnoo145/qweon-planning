import { useQuery, type QueryClient } from '@tanstack/react-query';

import {
  fetchFleet,
  fetchOrders,
  ORDER_STATUSES,
  type Order,
  type OrderCounts,
  type OrderList,
} from '@/features/orders/api';

export const ordersKey = (date: string) => ['orders', date] as const;
export const fleetKey = ['fleet'] as const;

export function useOrders(date: string) {
  return useQuery({
    queryKey: ordersKey(date),
    queryFn: ({ signal }) => fetchOrders(date, signal),
    staleTime: 15_000,
  });
}

/** Busjes voor "Vast busje". Een fout hier blokkeert de opdrachtenlijst niet. */
export function useVehicles() {
  return useQuery({
    queryKey: fleetKey,
    queryFn: ({ signal }) => fetchFleet(signal),
    staleTime: 60_000,
    retry: false,
    select: (fleet) => fleet.vehicles,
  });
}

function countsOf(orders: Order[]): OrderCounts {
  const counts = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0])) as OrderCounts;
  for (const order of orders) counts[order.status] += 1;
  return counts;
}

/**
 * Zet het antwoord van een wijziging direct in de lijst van die datum (geen extra laadmoment)
 * en ververst daarna op de achtergrond, ook de datum waar de opdracht eventueel vandaan kwam.
 */
export function storeOrder(queryClient: QueryClient, order: Order, previousDate?: string) {
  queryClient.setQueryData<OrderList>(ordersKey(order.date), (list) => {
    if (!list) return list;
    const exists = list.orders.some((item) => item.id === order.id);
    const orders = exists
      ? list.orders.map((item) => (item.id === order.id ? order : item))
      : [...list.orders, order];
    return { ...list, orders, counts: countsOf(orders) };
  });
  if (previousDate && previousDate !== order.date) {
    queryClient.setQueryData<OrderList>(ordersKey(previousDate), (list) => {
      if (!list) return list;
      const orders = list.orders.filter((item) => item.id !== order.id);
      return { ...list, orders, counts: countsOf(orders) };
    });
    void queryClient.invalidateQueries({ queryKey: ordersKey(previousDate) });
  }
  void queryClient.invalidateQueries({ queryKey: ordersKey(order.date) });
}
