import { auth } from "./firebase";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:3000"
).replace(/\/+$/, "");

export async function apiPost<T>(endpoint: string, body: unknown): Promise<T> {
  const user = auth?.currentUser;

  if (!user) {
    throw new Error("AUTH_REQUIRED");
  }

  const token = await user.getIdToken();

  const response = await fetch(`${API_BASE_URL}/api/${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.error || "API request failed") as Error & {
      status?: number;
    };
    error.status = response.status;
    throw error;
  }

  return data as T;
}
