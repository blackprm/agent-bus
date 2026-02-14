import { Interrupt, Signal } from "./types.js";
import { generateIrqId } from "../utils/id-gen.js";

export interface SendInterruptInput {
  signal: Signal;
  from: string;
  target: string;
  reason: string;
  context?: unknown;
  relatedMsgId?: string;
}

export class IRQController {
  private pending = new Map<string, Interrupt[]>(); // target → interrupts

  send(input: SendInterruptInput): { irqId: string } {
    const irqId = generateIrqId();
    const interrupt: Interrupt = {
      irqId,
      signal: input.signal,
      from: input.from,
      target: input.target,
      reason: input.reason,
      context: input.context,
      relatedMsgId: input.relatedMsgId,
      timestamp: Date.now(),
    };

    const list = this.pending.get(input.target) ?? [];
    list.push(interrupt);
    this.pending.set(input.target, list);

    return { irqId };
  }

  poll(target: string): Interrupt[] {
    const list = this.pending.get(target) ?? [];
    this.pending.set(target, []);
    return list;
  }

  peek(target: string): Interrupt[] {
    return [...(this.pending.get(target) ?? [])];
  }
}
