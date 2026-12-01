import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationBell } from "../NotificationBell";

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ token: "test-token" }),
}));

describe("NotificationBell", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("shows unread badge for in_app and displays in-app alerts in drawer", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [
        {
          id: "1",
          request_id: "req-1",
          channel: "in_app",
          title: "Pickup Request Queued",
          body: "Queued for 06:00-12:00",
          is_read: false,
          delivery_status: "delivered",
          external_ref: null,
          created_at: new Date().toISOString(),
        },
        {
          id: "2",
          request_id: "req-1",
          channel: "whatsapp",
          title: "Pickup Request Queued",
          body: "Queued for 06:00-12:00",
          is_read: false,
          delivery_status: "mock_sent",
          external_ref: "mock-1",
          created_at: new Date().toISOString(),
        },
      ],
    } as Response);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NotificationBell />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("unread-badge")).toHaveTextContent("1");
    });

    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("Pickup Request Queued")).toBeInTheDocument();
    expect(screen.queryByText(/WhatsApp/i)).not.toBeInTheDocument();
  });
});
