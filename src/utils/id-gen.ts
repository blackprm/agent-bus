const agentCounters = new Map<string, number>();
let seqCounter = 0;

function uniqueId(prefix: string): string {
  const now = new Date();
  const date = now.toISOString().slice(0, 10).replace(/-/g, "");
  const time = now.toTimeString().slice(0, 8).replace(/:/g, "");
  const ms = String(now.getMilliseconds()).padStart(3, "0");
  const seq = String(seqCounter++).padStart(4, "0");
  return `${prefix}-${date}-${time}-${ms}-${seq}`;
}

export function generateMsgId(): string {
  return uniqueId("msg");
}

export function generateIrqId(): string {
  return uniqueId("irq");
}

export function generateAgentId(namePrefix: string): string {
  const count = agentCounters.get(namePrefix) ?? 0;
  agentCounters.set(namePrefix, count + 1);
  return `${namePrefix}-${count}`;
}

export function resetAgentCounters(): void {
  agentCounters.clear();
}
