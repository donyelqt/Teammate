import { describe, expect, it } from "vitest";

import { createOfflineQueue, type QueuedWrite } from "@/lib/cards/offlineQueue";
import { drainNotice } from "@/lib/cards/drainNotice";
import type { CardId, ListId, UserId } from "@teammate/shared";

function write(cardId: CardId): QueuedWrite {
  return {
    kind: "create",
    cardId,
    listId: "aaaaaaaa-0000-0000-0000-000000000000" as ListId,
    title: "probe",
    position: 0,
    userId: "99999999-9999-9999-9999-999999999999" as UserId,
  };
}

describe("drainNotice", () => {
  it("names the dropped cards so the caller can clear their pending state", async () => {
    const queue = createOfflineQueue({
      run: async () => {
        throw new Error("server said no");
      },
    });
    queue.enqueue(write("01a2839d-d669-46bf-6604-35507c2fee0a" as CardId));

    await new Promise((r) => setTimeout(r, 10));
    queue.flush();
    await new Promise((r) => setTimeout(r, 10));
    queue.flush();
    await new Promise((r) => setTimeout(r, 10));

    const outcome = drainNotice(queue);
    expect(outcome.notice).toBeDefined();
    expect(outcome.droppedCardIds).toEqual(["01a2839d-d669-46bf-6604-35507c2fee0a"]);
    expect(outcome.notice).toContain("did not reach the server");
  });
});
