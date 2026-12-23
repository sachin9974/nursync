/**
 * Durable workflow application service.
 *
 * Durability and concurrency are delegated to a trusted server-side store.
 * The store MUST implement withTransaction using a database transaction and
 * row lock/serializable protection, enforce UNIQUE(tenant_id, idempotency_key),
 * and atomically persist workflow state, command receipt and outbox event.
 * Never provide a browser-local or in-memory implementation for clinical use.
 */
import { createWorkflowCommand } from "./workflow-contract.js";

const REQUIRED_TX_METHODS = Object.freeze([
  "findCommandByIdempotencyKey",
  "lockWorkflow",
  "insertCommandReceipt",
  "updateWorkflowState",
  "insertOutboxEvent"
]);

function assertStore(store) {
  if (!store || typeof store.withTransaction !== "function") {
    throw new TypeError("A trusted transactional workflow store is required.");
  }
}

function assertTransaction(tx) {
  for (const method of REQUIRED_TX_METHODS) {
    if (typeof tx?.[method] !== "function") {
      throw new TypeError(`Workflow transaction is missing ${method}().`);
    }
  }
}

/**
 * @param {{store: {withTransaction: Function}, now?: () => string}} options
 */
export function createDurableWorkflowEngine({ store, now = () => new Date().toISOString() } = {}) {
  assertStore(store);
  if (typeof now !== "function") throw new TypeError("now must be a function.");

  async function execute(input) {
    const command = createWorkflowCommand(input);
    const timestamp = now();
    if (typeof timestamp !== "string" || !timestamp.trim()) {
      throw new TypeError("The workflow clock must return an ISO timestamp.");
    }

    return store.withTransaction(async tx => {
      assertTransaction(tx);

      const previous = await tx.findCommandByIdempotencyKey({
        tenantId: command.tenantId,
        idempotencyKey: command.idempotencyKey
      });

      if (previous) {
        if (previous.commandId !== command.commandId) {
          throw new Error("Idempotency key was already used by a different command.");
        }
        return Object.freeze({ status: "duplicate", result: previous.result ?? null });
      }

      const workflow = await tx.lockWorkflow({
        tenantId: command.tenantId,
        workflowType: command.workflowType,
        workflowId: command.workflowId
      });

      if (!workflow) throw new Error("Workflow was not found in the authenticated tenant.");
      if (workflow.tenantId !== command.tenantId) throw new Error("Workflow tenant boundary violation.");
      if (workflow.state !== command.fromState) {
        throw new Error("Workflow state changed; refresh before retrying this command.");
      }

      const receipt = Object.freeze({
        tenantId: command.tenantId,
        commandId: command.commandId,
        idempotencyKey: command.idempotencyKey,
        workflowType: command.workflowType,
        workflowId: command.workflowId,
        actorId: command.actorId,
        fromState: command.fromState,
        toState: command.toState,
        createdAt: timestamp
      });

      const updated = await tx.updateWorkflowState({
        tenantId: command.tenantId,
        workflowType: command.workflowType,
        workflowId: command.workflowId,
        expectedState: command.fromState,
        nextState: command.toState,
        actorId: command.actorId,
        updatedAt: timestamp
      });

      if (!updated) throw new Error("Workflow state update lost its concurrency check.");

      const result = Object.freeze({
        workflowType: command.workflowType,
        workflowId: command.workflowId,
        state: command.toState,
        updatedAt: timestamp
      });

      await tx.insertCommandReceipt({ ...receipt, result });
      await tx.insertOutboxEvent({
        tenantId: command.tenantId,
        eventId: command.commandId,
        eventType: `${command.workflowType}.state_changed`,
        aggregateId: command.workflowId,
        payload: result,
        occurredAt: timestamp
      });

      return Object.freeze({ status: "applied", result });
    });
  }

  return Object.freeze({ execute });
}
