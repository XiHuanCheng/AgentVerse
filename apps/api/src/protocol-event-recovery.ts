import type { BaseEvent } from "@ag-ui/client";
import { createCustomEvent, type ProtocolEvent } from "@datafoundry/agent-runtime";

type ProtocolEventJournal = {
  acknowledgeEvent(event: ProtocolEvent): unknown;
  pendingEvents(runId: string): ProtocolEvent[] | Promise<ProtocolEvent[]>;
};

/** Deliver durable protocol journal entries that were not published before a previous process stopped. */
export const replayPendingProtocolEvents = async (input: {
  runId: string;
  stateStore: ProtocolEventJournal;
  emit(event: BaseEvent): unknown;
}): Promise<void> => {
  for (const event of await input.stateStore.pendingEvents(input.runId)) {
    await input.emit(createCustomEvent(event.type, event));
    await input.stateStore.acknowledgeEvent(event);
  }
};
