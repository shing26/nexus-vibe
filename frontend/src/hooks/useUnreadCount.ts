import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';

interface UnreadCountResponse {
  code: number;
  data: { count: number };
}

/**
 * The signed-in reader's unread message count, shared by the three message
 * entrances (sidebar, user menu, mobile tab bar).
 *
 * <p>One query key and one request: the badge is the same number everywhere.
 * It is only fetched once a session exists — a signed-out visitor has no
 * mailbox — and a failed or missing answer reads as zero rather than inventing
 * unread mail. Thirty seconds of staleness and a one-minute poll keep the
 * badge current without a stream.</p>
 */
export function useUnreadCount(): number {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const { data } = useQuery<UnreadCountResponse>({
    queryKey: ['messages', 'unread'],
    queryFn: async () => (await apiClient.get<UnreadCountResponse>('/messages/unread/count')).data,
    enabled: !!isAuthenticated,
    staleTime: 1000 * 30,
    refetchInterval: 1000 * 60,
    refetchOnWindowFocus: true,
  });

  return data?.data?.count ?? 0;
}

/** A badge reads `99+` past two digits so it never widens the row. */
export function formatUnreadCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}
