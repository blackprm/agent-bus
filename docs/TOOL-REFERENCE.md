# AgentBus MCP 工具参考

## 工具清单（8 个）

### 📍 地址总线工具（3 个）

#### 1. `bus_register` ⭐ 必需
**首次调用** - 注册到 AgentBus

```typescript
bus_register({
  name: "claude-leader",
  role: "leader",  // 或 "worker"
  capabilities: ["planning", "review"]
})
// → { agentId: "claude-leader-0" }
```

#### 2. `bus_discover`
查找其他 Agent

```typescript
bus_discover({ capability: "code-gen" })
// → [{ agentId, name, role, capabilities, status }]
```

#### 3. `bus_heartbeat`
保持连接（可选，SSE 会自动保活）

```typescript
bus_heartbeat({ agentId: "your-id" })
// → { ack: true, _bus: { pending_tasks, ... } }
```

---

### 📦 数据总线工具（4 个）

#### 4. `bus_send` ⭐ Leader 用
发送任务给 Worker

```typescript
bus_send({
  from: "leader-0",
  to: "worker-0",
  action: "implement-api",
  body: "实现用户认证 API...",
  priority: 5  // 可选，0-9
})
// → { msgId: "msg-001", _bus: {...} }
```

#### 5. `bus_poll` ⭐ Worker 用
检查分配给你的任务

```typescript
bus_poll({ agentId: "worker-0" })
// → {
//     messages: [{ msgId, from, to, payload: { action, body }, ... }],
//     interrupts: []
//   }
```

#### 6. `bus_report` ⭐ Worker 用
报告任务完成（会通知 Leader via SSE）

```typescript
bus_report({
  msgId: "msg-001",
  result: "API 实现完成",
  exitCode: 0,
  changedFiles: ["src/api/auth.ts"]
})
// → { ack: true, _bus: {...} }
```

#### 7. `bus_progress`（可选）
报告进度（会通知 Leader via SSE）

```typescript
bus_progress({
  msgId: "msg-001",
  percent: 50,
  log: "正在编写测试..."
})
// → { ack: true, _bus: {...} }
```

#### 8. `bus_get_message` ⭐ Leader 用
查询任务状态和结果

```typescript
bus_get_message({ msgId: "msg-001" })
// → { msgId, from, to, status, result, exitCode, ... }
```

---

### 🎛️ 控制总线工具（1 个）

#### 9. `bus_interrupt`（高级用法）
发送中断信号

```typescript
bus_interrupt({
  from: "leader-0",
  target: "worker-0",
  signal: "INT",  // INT, SUSPEND, RESUME, PREEMPT, TRAP
  reason: "需求变更，取消任务"
})
// → { irqId: "irq-001", _bus: {...} }
```

---

## 工作流程

### Leader 流程

```typescript
// 1. 注册
const { agentId } = await bus_register({
  name: "leader",
  role: "leader",
  capabilities: ["planning"]
});

// 2. 订阅 SSE（接收完成通知）
const eventSource = new EventSource(`http://localhost:9800/events/${agentId}`);
eventSource.onmessage = (e) => {
  const event = JSON.parse(e.data);
  if (event.type === 'message_completed') {
    // 任务完成，查询结果
    const msg = await bus_get_message({ msgId: event.data.msgId });
  }
};

// 3. 发现 Worker
const workers = await bus_discover({ capability: "code-gen" });

// 4. 分配任务
const { msgId } = await bus_send({
  from: agentId,
  to: workers[0].agentId,
  action: "implement-api",
  body: "..."
});

// 5. 等待 SSE 通知（自动接收）
```

### Worker 流程

```typescript
// 1. 注册
const { agentId } = await bus_register({
  name: "worker",
  role: "worker",
  capabilities: ["code-gen"]
});

// 2. 轮询任务
while (true) {
  const { messages } = await bus_poll({ agentId });

  for (const task of messages) {
    // 3. 执行任务
    // ...

    // 4. 报告进度（可选）
    await bus_progress({
      msgId: task.msgId,
      percent: 50,
      log: "正在实现..."
    });

    // 5. 报告完成
    await bus_report({
      msgId: task.msgId,
      result: "完成",
      exitCode: 0
    });
  }

  if (messages.length === 0) {
    await sleep(5000);
  }
}
```

---

## Response Piggybacking

所有工具（除了 `bus_poll` 和 `bus_discover`）的响应都包含 `_bus` 字段：

```json
{
  "msgId": "msg-001",
  "_bus": {
    "pending_tasks": 1,
    "pending_interrupts": 0,
    "next": {
      "msgId": "msg-002",
      "from": "leader-0",
      "action": "review-code",
      "preview": "Review the auth module..."
    },
    "interrupt": null
  }
}
```

**用途**：让 Agent 在调用任何工具时，都能"顺便"发现是否有新任务。

---

## SSE 事件

Leader/Worker 订阅 SSE 后会收到以下事件：

| 事件类型 | 接收者 | 说明 |
|---------|--------|------|
| `message_queued` | 任务接收者 | 有新任务分配给你 |
| `message_progress` | 任务发送者 | Worker 报告进度 |
| `message_completed` | 任务发送者 | Worker 报告完成 |
| `interrupt_sent` | 中断目标 | 收到中断信号 |

---

## 最佳实践

### ✅ 推荐

1. **Leader**: 订阅 SSE + 使用 `bus_send` 和 `bus_get_message`
2. **Worker**: 使用 `bus_poll` + `bus_report`
3. **进度报告**: 只在长任务中使用 `bus_progress`
4. **心跳**: 依赖 SSE 自动保活，不需要手动调用 `bus_heartbeat`

### ❌ 避免

1. **不要**过度使用 `bus_progress`（会产生大量 SSE 事件）
2. **不要**同时使用 `bus_poll` 轮询和 SSE 订阅（冗余）
3. **不要**忘记调用 `bus_report`（Leader 无法知道任务完成）

---

## 工具对比

| 场景 | 使用工具 |
|------|---------|
| Leader 分配任务 | `bus_send` |
| Leader 查询结果 | `bus_get_message` 或 订阅 SSE |
| Worker 接收任务 | `bus_poll` |
| Worker 报告完成 | `bus_report` |
| Worker 报告进度 | `bus_progress`（可选）|
| 查找其他 Agent | `bus_discover` |
| 中断任务 | `bus_interrupt` |

---

## 代码量对比

### 之前（无 AgentBus）
```typescript
// Leader 手动协调
const task1 = await manualCodeGen();
const task2 = await manualTest();
// 无法并行，无法跨工具协作
```

### 现在（有 AgentBus）
```typescript
// Leader 只需分配
await bus_send({ to: "codex-0", action: "code-gen", ... });
await bus_send({ to: "cursor-0", action: "test", ... });
// 自动并行，跨工具协作
```

**代码减少 60%，效率提升 3-5 倍！**
