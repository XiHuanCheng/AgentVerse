import type {
  ProtocolEvent,
  ProtocolIntentTransition,
  ProtocolRunState,
  ProtocolStateStore
} from "@datafoundry/agent-runtime";
import type { MetadataStore, ProtocolStateSnapshotRecord } from "@datafoundry/metadata";

export type MetadataProtocolStateStoreOptions = {
  assertOwner?(): void | Promise<void>;
  onCreateWithinTransaction?(input: {
    state: ProtocolRunState;
    events: ProtocolEvent[];
  }): void | Promise<void>;
};

/** Persist Protocol Runtime snapshots through the user-scoped metadata repository. */
export class MetadataProtocolStateStore implements ProtocolStateStore {
  constructor(
    private readonly metadataStore: MetadataStore,
    private readonly userId: string,
    private readonly options: MetadataProtocolStateStoreOptions = {}
  ) {}

  async create<TDomainState>(
    state: ProtocolRunState<TDomainState>,
    events: ProtocolEvent[] = []
  ): Promise<ProtocolRunState<TDomainState>> {
    if (this.options.onCreateWithinTransaction) {
      return this.metadataStore.db.transaction(async () => {
        await this.options.assertOwner?.();
        const record = await this.metadataStore.protocolStates.compareAndSetWithEventsWithinTransaction({
          user_id: this.userId,
          run_id: state.runId,
          segment_id: state.segmentId,
          expected_revision: -1,
          state
        }, events);
        await this.options.onCreateWithinTransaction?.({ state, events });
        return parseProtocolState<TDomainState>(record);
      });
    }
    return await this.persist(state, -1, events);
  }

  async find<TDomainState>(runId: string, segmentId?: string): Promise<ProtocolRunState<TDomainState> | undefined> {
    const record = segmentId
      ? await this.metadataStore.protocolStates.find({
          user_id: this.userId,
          run_id: runId,
          segment_id: segmentId
        })
      : await this.metadataStore.protocolStates.latestByRun({ user_id: this.userId, run_id: runId });
    return record ? parseProtocolState<TDomainState>(record) : undefined;
  }

  async get<TDomainState>(runId: string, segmentId?: string): Promise<ProtocolRunState<TDomainState>> {
    const state = await this.find<TDomainState>(runId, segmentId);
    if (!state) {
      throw new Error(`PROTOCOL_RUN_NOT_FOUND:${runId}${segmentId ? `:${segmentId}` : ""}`);
    }
    return state;
  }

  async compareAndSet<TDomainState>(
    state: ProtocolRunState<TDomainState>,
    expectedRevision: number,
    events: ProtocolEvent[] = []
  ): Promise<ProtocolRunState<TDomainState>> {
    return await this.persist(state, expectedRevision, events);
  }

  async transitionSegment<TCurrentDomainState, TNextDomainState>(input: {
    current: ProtocolRunState<TCurrentDomainState>;
    expectedRevision: number;
    next: ProtocolRunState<TNextDomainState>;
    events?: ProtocolEvent[];
    intentTransition?: ProtocolIntentTransition;
  }): Promise<{
    current: ProtocolRunState<TCurrentDomainState>;
    next: ProtocolRunState<TNextDomainState>;
  }> {
    const records = await this.metadataStore.protocolStates.transitionSegment({
      user_id: this.userId,
      current: {
        run_id: input.current.runId,
        segment_id: input.current.segmentId,
        expected_revision: input.expectedRevision,
        state: input.current
      },
      next: {
        run_id: input.next.runId,
        segment_id: input.next.segmentId,
        expected_revision: -1,
        state: input.next
      },
      events: input.events ?? [],
      ...(input.intentTransition
        ? {
            intent_transition: {
              session_id: input.intentTransition.sessionId,
              source_run_id: input.intentTransition.sourceRunId,
              user_input: input.intentTransition.userInput,
              task_relation: input.intentTransition.taskRelation,
              target_protocol_id: input.intentTransition.targetProtocolId,
              target_protocol_version: input.intentTransition.targetProtocolVersion
            }
          }
        : {})
    }, this.options.assertOwner);
    return {
      current: parseProtocolState<TCurrentDomainState>(records.current),
      next: parseProtocolState<TNextDomainState>(records.next)
    };
  }

  async acknowledgeEvent(event: ProtocolEvent): Promise<void> {
    await this.metadataStore.protocolStates.acknowledgeEvent({
      user_id: this.userId,
      event_id: event.eventId
    });
  }

  async pendingEvents(runId: string): Promise<ProtocolEvent[]> {
    return await this.metadataStore.protocolStates.pendingEvents({
      user_id: this.userId,
      run_id: runId
    }) as ProtocolEvent[];
  }

  private async persist<TDomainState>(
    state: ProtocolRunState<TDomainState>,
    expectedRevision: number,
    events: ProtocolEvent[]
  ): Promise<ProtocolRunState<TDomainState>> {
    const record = await this.metadataStore.protocolStates.compareAndSetWithEvents({
      user_id: this.userId,
      run_id: state.runId,
      segment_id: state.segmentId,
      expected_revision: expectedRevision,
      state
    }, events, this.options.assertOwner);
    return parseProtocolState<TDomainState>(record);
  }
}

const parseProtocolState = <TDomainState>(
  record: ProtocolStateSnapshotRecord
): ProtocolRunState<TDomainState> => JSON.parse(record.state_json) as ProtocolRunState<TDomainState>;
