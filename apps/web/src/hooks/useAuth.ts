import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/services/api";

export function useAuth() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["auth", "me"],
    queryFn: () => api.auth.me(),
    retry: (failureCount, error) => {
      if (error instanceof ApiError && error.status === 401) return false;
      return failureCount < 1;
    },
    staleTime: 60_000,
  });

  const logout = async () => {
    await api.auth.logout();
    queryClient.setQueryData(["auth", "me"], null);
    queryClient.clear();
  };

  return {
    owner: query.data?.owner ?? null,
    isLoading: query.isLoading,
    isAuthenticated: Boolean(query.data?.owner),
    refetch: query.refetch,
    logout,
  };
}
