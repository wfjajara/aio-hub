/**
 * AIO Digital Office — Central Orchestrator deterministic core.
 * Node.js 22 ESM; dependency-free; no network or provider calls.
 */
export const AGENT_ID = "AIO-AGENT-ORCH-001";
export const PERMISSION_LEVELS = Object.freeze({ P0: 0, P1: 1, P2: 2, P3: 3, P4: 4 });
export const TASK_STATES = Object.freeze([
  "NOT_STARTED", "READY", "IN_PROGRESS", "BLOCKED", "UNDER_REVIEW",
  "APPROVED", "IMPLEMENTED", "TESTED", "VERIFIED", "REJECTED", "CANCELLED"
]);

const transitions = {
  NOT_STARTED: ["READY", "CANCELLED"],
  READY: ["IN_PROGRESS", "BLOCKED", "CANCELLED"],
  IN_PROGRESS: ["BLOCKED", "UNDER_REVIEW", "REJECTED", "CANCELLED"],
  BLOCKED: ["READY", "CANCELLED"],
  UNDER_REVIEW: ["APPROVED", "REJECTED", "IN_PROGRESS"],
  APPROVED: ["IMPLEMENTED", "CANCELLED"],
  IMPLEMENTED: ["TESTED", "UNDER_REVIEW"],
  TESTED: ["VERIFIED", "REJECTED", "UNDER_REVIEW"],
  VERIFIED: [],
  REJECTED: ["READY", "CANCELLED"],
  CANCELLED: []
};

export function classifyRequest(request = {}) {
  const text = String(request.text ?? "").toLowerCase();
  const explicit = request.category;
  const category = explicit ?? (
    /deploy|publish|send|purchase|transfer|delete|production|contract/.test(text) ? "EXTERNAL_ACTION" :
    /create|write|implement|build|execute/.test(text) ? "INTERNAL_EXECUTION" :
    /plan|roadmap|architecture/.test(text) ? "PLANNING" :
    /analy[sz]|review|audit/.test(text) ? "ANALYSIS" : "INFORMATION"
  );
  const highImpact = request.highImpact === true ||
    /deploy|publish|purchase|transfer|delete|production|contract/.test(text);
  return Object.freeze({
    requestId: request.requestId ?? "REQ-UNASSIGNED",
    category,
    risk: highImpact ? "HIGH" : (request.risk ?? "NORMAL"),
    requiresCEOApproval: highImpact || category === "EXTERNAL_ACTION",
    scope: request.scope ?? "UNSPECIFIED",
    text: String(request.text ?? "")
  });
}

export function planTasks(objective, tasks = []) {
  if (!objective || typeof objective !== "string") throw new TypeError("objective is required");
  const ids = new Set();
  const normalized = tasks.map((task, index) => {
    const id = task.id ?? `TASK-${index + 1}`;
    if (ids.has(id)) throw new Error(`duplicate task id: ${id}`);
    ids.add(id);
    return { id, title: String(task.title ?? id), dependsOn: [...(task.dependsOn ?? [])], status: "NOT_STARTED" };
  });
  for (const task of normalized) {
    for (const dependency of task.dependsOn) {
      if (!ids.has(dependency)) throw new Error(`unknown dependency: ${dependency}`);
      if (dependency === task.id) throw new Error("task cannot depend on itself");
    }
  }
  const visiting = new Set(), visited = new Set();
  const byId = new Map(normalized.map(t => [t.id, t]));
  const visit = id => {
    if (visiting.has(id)) throw new Error("dependency cycle detected");
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dep of byId.get(id).dependsOn) visit(dep);
    visiting.delete(id); visited.add(id);
  };
  for (const task of normalized) visit(task.id);
  return { objective, tasks: normalized };
}

export function transitionTask(task, nextState, evidence = []) {
  if (!TASK_STATES.includes(nextState)) throw new Error("unknown task state");
  if (!transitions[task.status]?.includes(nextState)) throw new Error(`invalid transition: ${task.status} -> ${nextState}`);
  if (nextState === "VERIFIED" && (!Array.isArray(evidence) || evidence.length === 0)) {
    throw new Error("VERIFIED requires evidence");
  }
  return { ...task, status: nextState, evidence: [...(task.evidence ?? []), ...evidence] };
}

export function evaluatePolicy(action = {}, context = {}) {
  const level = PERMISSION_LEVELS[action.permissionLevel];
  if (level === undefined) return { decision: "DENY", reason: "UNKNOWN_PERMISSION_LEVEL" };
  if (!context.agentVerified) return { decision: "DENY", reason: "AGENT_NOT_VERIFIED" };
  if (action.permissionLevel === "P4" && context.ceoApproval?.actionId !== action.id) {
    return { decision: "DENY", reason: "CEO_APPROVAL_REQUIRED" };
  }
  if (action.environment === "production" && context.ceoApproval?.target !== action.target) {
    return { decision: "DENY", reason: "PRODUCTION_SCOPE_NOT_APPROVED" };
  }
  if (action.external === true && !context.ceoApproval?.actionId) {
    return { decision: "DENY", reason: "EXTERNAL_ACTION_NOT_APPROVED" };
  }
  const maxLevel = context.maxPermissionLevel ?? "P2";
  const max = PERMISSION_LEVELS[maxLevel];
  if (max === undefined) return { decision: "DENY", reason: "INVALID_PERMISSION_CEILING" };
  if (level > max) return { decision: "DENY", reason: "PERMISSION_EXCEEDS_CEILING" };
  if (action.destructive === true && context.ceoApproval?.actionId !== action.id) {
    return { decision: "DENY", reason: "DESTRUCTIVE_ACTION_NOT_APPROVED" };
  }
  return { decision: "ALLOW", reason: "WITHIN_AUTHORIZED_SCOPE" };
}

export function createAgentRegistry(entries = []) {
  const agents = new Map();
  for (const entry of entries) {
    if (!entry?.id || typeof entry.id !== "string") throw new Error("agent id is required");
    if (agents.has(entry.id)) throw new Error(`duplicate agent id: ${entry.id}`);
    agents.set(entry.id, { ...entry });
  }
  return Object.freeze({
    get(id) { const item = agents.get(id); return item ? { ...item } : null; },
    canDelegate(id) {
      const item = agents.get(id);
      return Boolean(item && item.verified === true && item.status === "ACTIVE" && Array.isArray(item.capabilities));
    },
    list() { return [...agents.values()].map(item => ({ ...item })); }
  });
}

export function createDelegationAdapter(registry, handler = async () => ({ simulated: true })) {
  return Object.freeze({
    async dispatch(agentId, task) {
      if (!registry.canDelegate(agentId)) return { accepted: false, reason: "AGENT_NOT_VERIFIED_OR_INACTIVE" };
      try {
        const result = await handler(agentId, task);
        return { accepted: true, simulated: true, result };
      } catch (error) {
        return { accepted: false, reason: "ADAPTER_FAILURE", error: String(error?.message ?? error) };
      }
    }
  });
}

export function createFixtureMemory(records = []) {
  const frozen = records.map(record => Object.freeze({ ...record }));
  return Object.freeze({
    get(id) { const found = frozen.find(record => record.id === id); return found ? { ...found } : null; },
    list() { return frozen.map(record => ({ ...record })); },
    write() { throw new Error("memory adapter is read-only"); }
  });
}

export function createAuditRecorder(clock = () => new Date().toISOString()) {
  const events = [];
  return Object.freeze({
    append(event) {
      const entry = Object.freeze({
        eventId: event.eventId ?? `EVT-${events.length + 1}`,
        timestamp: clock(),
        ...event
      });
      events.push(entry);
      return { ...entry };
    },
    list() { return events.map(event => ({ ...event })); }
  });
}

export function recoverTask(task, failure = {}) {
  if (task.status === "VERIFIED" || task.status === "CANCELLED") {
    return { recovered: false, reason: "TERMINAL_STATE" };
  }
  return {
    recovered: true,
    task: { ...task, status: "BLOCKED", recovery: {
      code: failure.code ?? "UNCLASSIFIED_FAILURE",
      retryAllowed: failure.idempotent === true,
      requiresReview: failure.idempotent !== true
    }}
  };
}

export function createOrchestrator({ agents = [], memoryRecords = [], clock } = {}) {
  const registry = createAgentRegistry(agents);
  const audit = createAuditRecorder(clock);
  const memory = createFixtureMemory(memoryRecords);
  const delegation = createDelegationAdapter(registry);
  return Object.freeze({ registry, audit, memory, delegation });
}
