const agentCounters = new Map<string, number>();

function timestamp(): string {
  const now = new Date();
  const date = now.toISOString().slice(0, 10).replace(/-/g, "");
  const time = now.toTimeString().slice(0, 8).replace(/:/g, "");
  const ms = String(now.getMilliseconds()).padStart(3, "0");
  return `${date}-${time}-${ms}`;
}

export function generateMsgId(): string {
  return `msg-${timestamp()}`;
}

export function generateIrqId(): string {
  return `irq-${timestamp()}`;
}

export function generateAgentId(namePrefix: string): string {
  const count = agentCounters.get(namePrefix) ?? 0;
  agentCounters.set(namePrefix, count + 1);
  return `${namePrefix}-${count}`;
}

export function resetAgentCounters(): void {
  agentCounters.clear();
}
