# SSE 推送功能使用指南

## 功能概述

AgentBus 现在支持两种任务通知机制：

1. **SSE 事件推送** - 实时推送，Worker 订阅后立即收到通知
2. **Response Piggybacking** - 兼容方案，在工具响应中附带待处理任务摘要

## 1. SSE 事件推送

### 订阅事件流

Worker Agent 可以订阅自己的事件流，实时接收任务通知：

```bash
# 订阅事件流
curl -N http://localhost:9800/events/{agentId}
```

### 事件格式

所有事件使用 SSE 格式：

```
data: {"type":"event_type","timestamp":1234567890,"data":{...}}

```

### 事件类型

#### 1. 连接成功
```json
{
  "type": "connected",
  "timestamp": 1707950399000,
  "data": {
    "agentId": "worker-0"
  }
}
```

#### 2. 待处理任务摘要（连接时立即发送）
```json
{
  "type": "pending_summary",
  "timestamp": 1707950399000,
  "data": {
    "pending_tasks": 2,
    "pending_interrupts": 1,
    "next": {
      "msgId": "msg-001",
      "from": "leader-0",
      "action": "execute-task",
      "preview": "Implement user authentication..."
    },
    "interrupt": {
      "irqId": "irq-002",
      "signal": "PREEMPT",
      "reason": "Critical bug fix"
    }
  }
}
```

#### 3. 新任务入队
```json
{
  "type": "message_queued",
  "timestamp": 1707950399000,
  "data": {
    "msgId": "msg-003",
    "from": "leader-0",
    "to": "worker-0"
  }
}
```

#### 4. 中断信号
```json
{
  "type": "interrupt_sent",
  "timestamp": 1707950399000,
  "data": {
    "irqId": "irq-004",
    "signal": "PREEMPT",
    "target": "worker-0"
  }
}
```

#### 5. 任务完成（广播）
```json
{
  "type": "message_completed",
  "timestamp": 1707950399000,
  "data": {
    "msgId": "msg-001"
  }
}
```

#### 6. Agent 注册/注销（广播）
```json
{
  "type": "agent_registered",
  "timestamp": 1707950399000,
  "data": {
    "agentId": "worker-1"
  }
}
```

### Keep-alive

服务器每 30 秒发送一次 keep-alive 消息：
```
: keepalive

```

### 使用示例

#### JavaScript/Node.js
```javascript
const EventSource = require('eventsource');

const agentId = 'worker-0';
const eventSource = new EventSource(`http://localhost:9800/events/${agentId}`);

eventSource.onmessage = (event) => {
  const data = JSON.parse(event.data);

  switch (data.type) {
    case 'connected':
      console.log('✅ Connected to event stream');
      break;

    case 'pending_summary':
      console.log(`📋 Pending: ${data.data.pending_tasks} tasks, ${data.data.pending_interrupts} interrupts`);
      if (data.data.next) {
        console.log(`   Next: ${data.data.next.action} from ${data.data.next.from}`);
        // 调用 bus_poll 获取完整任务
      }
      break;

    case 'message_queued':
      console.log(`📨 New task: ${data.data.msgId}`);
      // 立即调用 bus_poll
      break;

    case 'interrupt_sent':
      console.log(`⚡ Interrupt: ${data.data.signal}`);
      // 处理中断信号
      break;
  }
};

eventSource.onerror = (error) => {
  console.error('❌ SSE error:', error);
};
```

#### Python
```python
import requests
import json

agent_id = 'worker-0'
url = f'http://localhost:9800/events/{agent_id}'

response = requests.get(url, stream=True)

for line in response.iter_lines():
    if line and line.startswith(b'data: '):
        data = json.loads(line[6:])

        if data['type'] == 'message_queued':
            print(f"📨 New task: {data['data']['msgId']}")
            # 调用 bus_poll

        elif data['type'] == 'interrupt_sent':
            print(f"⚡ Interrupt: {data['data']['signal']}")
```

## 2. Response Piggybacking

所有工具响应现在都包含 `_bus` 字段，附带调用者的待处理任务信息。

### 支持的工具

以下工具响应会自动附加 `_bus` 字段：

- ✅ `bus_send`
- ✅ `bus_report`
- ✅ `bus_progress`
- ✅ `bus_heartbeat`
- ✅ `bus_interrupt`

### 响应格式

```json
{
  "msgId": "msg-001",
  "_bus": {
    "pending_tasks": 2,
    "pending_interrupts": 0,
    "next": {
      "msgId": "msg-002",
      "from": "leader-0",
      "action": "review-code",
      "preview": "Review the authentication module..."
    },
    "interrupt": null
  }
}
```

### 使用场景

#### 场景 1：Worker 报告任务完成后发现有新任务

```typescript
// Worker 调用 bus_report
const response = await callTool('bus_report', {
  msgId: 'msg-001',
  result: 'Task completed successfully',
  exitCode: 0
});

// 检查 _bus 字段
if (response._bus.pending_tasks > 0) {
  console.log(`发现 ${response._bus.pending_tasks} 个新任务`);
  console.log(`下一个任务: ${response._bus.next.action}`);

  // 立即调用 bus_poll 获取完整任务
  const pollResult = await callTool('bus_poll', { agentId });
  // 处理新任务...
}
```

#### 场景 2：Leader 发送任务后检查自己有无待处理事项

```typescript
// Leader 发送任务给 Worker
const response = await callTool('bus_send', {
  from: 'leader-0',
  to: 'worker-0',
  action: 'execute-task',
  body: 'Implement feature X'
});

// 检查自己是否有待处理的报告或中断
if (response._bus.pending_tasks > 0) {
  console.log('我也有待处理任务，去 poll 一下');
}
```

#### 场景 3：定期心跳时检查任务

```typescript
// Worker 定期发送心跳
const response = await callTool('bus_heartbeat', { agentId: 'worker-0' });

// 心跳响应中包含待处理任务信息
if (response._bus.pending_tasks > 0) {
  console.log('心跳时发现有新任务！');
  // 立即处理
}
```

## 3. 混合使用方案（推荐）

结合 SSE 和 Response Piggybacking，实现最优的实时性：

```typescript
// 1. 启动时订阅 SSE
const eventSource = new EventSource(`http://localhost:9800/events/${agentId}`);

eventSource.onmessage = (event) => {
  const data = JSON.parse(event.data);

  if (data.type === 'message_queued') {
    console.log('SSE 通知：有新任务');
    triggerPoll(); // 立即触发 poll
  }
};

// 2. 在执行任务过程中，检查 Response Piggybacking
async function executeTask(task) {
  // 执行任务...

  // 报告完成
  const response = await callTool('bus_report', {
    msgId: task.msgId,
    result: 'Done',
    exitCode: 0
  });

  // 检查响应中的 _bus 字段
  if (response._bus.pending_tasks > 0) {
    console.log('Response Piggybacking 发现新任务');
    triggerPoll();
  }
}

// 3. 定期心跳作为后备
setInterval(async () => {
  const response = await callTool('bus_heartbeat', { agentId });

  if (response._bus.pending_tasks > 0) {
    console.log('心跳发现有任务（SSE 可能错过了）');
    triggerPoll();
  }
}, 30000); // 30 秒
```

## 4. 健康检查

查看 SSE 订阅者数量：

```bash
curl http://localhost:9800/health
```

响应：
```json
{
  "status": "ok",
  "agents": 3,
  "messages": 5,
  "sse_subscribers": 2
}
```

## 5. 架构对比

### 方案 A：纯轮询（之前）
```
Worker 每 10 秒调用 bus_poll
延迟：最高 10 秒
```

### 方案 B：Response Piggybacking（新增）
```
Worker 调用任何工具时检查 _bus 字段
延迟：1-5 秒（取决于工具调用频率）
```

### 方案 C：SSE 推送（新增）
```
Worker 订阅 SSE，实时接收通知
延迟：< 1 秒
```

### 方案 D：混合方案（推荐）
```
SSE 主动推送 + Response Piggybacking 辅助 + 心跳兜底
延迟：< 1 秒（最优）
可靠性：最高
```

## 6. 故障处理

### SSE 连接断开

```javascript
eventSource.onerror = (error) => {
  console.error('SSE 连接断开，5 秒后重连');
  eventSource.close();

  setTimeout(() => {
    // 重新创建连接
    const newEventSource = new EventSource(`http://localhost:9800/events/${agentId}`);
    // ... 重新设置监听器
  }, 5000);
};
```

### 后备轮询

如果 SSE 不可用，降级到定期轮询：

```typescript
let sseAvailable = true;

try {
  const eventSource = new EventSource(`http://localhost:9800/events/${agentId}`);
  // ...
} catch (error) {
  console.warn('SSE 不可用，降级到轮询模式');
  sseAvailable = false;

  // 启动轮询
  setInterval(async () => {
    const result = await callTool('bus_poll', { agentId });
    // 处理任务...
  }, 10000);
}
```

## 7. 性能优化

### SSE 连接复用

同一个 Agent 只需要一个 SSE 连接：

```typescript
// ❌ 错误：创建多个连接
const source1 = new EventSource(`http://localhost:9800/events/${agentId}`);
const source2 = new EventSource(`http://localhost:9800/events/${agentId}`); // 浪费

// ✅ 正确：复用单个连接
const eventSource = new EventSource(`http://localhost:9800/events/${agentId}`);

eventSource.onmessage = (event) => {
  // 所有事件在这里统一处理
};
```

### Response Piggybacking 的开销

每个工具响应额外增加约 100-200 字节：

```json
"_bus": {
  "pending_tasks": 0,
  "pending_interrupts": 0,
  "next": null,
  "interrupt": null
}
```

如果待处理任务较多，开销可能增加到 500 字节左右，但相比任务内容本身，这个开销可以忽略不计。

## 8. 示例：完整的 Worker 实现

```typescript
import { EventSource } from 'eventsource';

class AgentBusWorker {
  private agentId: string;
  private eventSource: EventSource | null = null;

  constructor(agentId: string) {
    this.agentId = agentId;
  }

  async start() {
    // 1. 注册到总线
    const { agentId } = await this.callTool('bus_register', {
      name: 'worker',
      role: 'worker',
      capabilities: ['code-gen', 'test']
    });
    this.agentId = agentId;

    // 2. 订阅 SSE
    this.subscribeSSE();

    // 3. 启动工作循环
    this.startWorkLoop();
  }

  private subscribeSSE() {
    this.eventSource = new EventSource(`http://localhost:9800/events/${this.agentId}`);

    this.eventSource.onmessage = (event) => {
      const data = JSON.parse(event.data);

      switch (data.type) {
        case 'message_queued':
          console.log('📨 SSE: New task arrived');
          this.triggerPoll();
          break;

        case 'interrupt_sent':
          console.log('⚡ SSE: Interrupt received');
          this.handleInterrupt(data.data);
          break;
      }
    };
  }

  private async startWorkLoop() {
    while (true) {
      // Poll for tasks
      const { messages, interrupts } = await this.callTool('bus_poll', {
        agentId: this.agentId
      });

      // Handle interrupts first
      for (const irq of interrupts) {
        await this.handleInterrupt(irq);
      }

      // Execute tasks
      for (const task of messages) {
        await this.executeTask(task);
      }

      // If no work, wait a bit
      if (messages.length === 0) {
        await this.sleep(5000);
      }
    }
  }

  private async executeTask(task: any) {
    console.log(`🔧 Executing: ${task.payload.action}`);

    // Progress report with piggybacking check
    const progress = await this.callTool('bus_progress', {
      msgId: task.msgId,
      percent: 50,
      log: 'Working...'
    });

    if (progress._bus.pending_tasks > 0) {
      console.log('💡 Piggybacking: Found new tasks while working');
      this.triggerPoll();
    }

    // Complete task
    const report = await this.callTool('bus_report', {
      msgId: task.msgId,
      result: 'Task completed',
      exitCode: 0
    });

    if (report._bus.pending_tasks > 0) {
      console.log('💡 Piggybacking: Found new tasks after completion');
      this.triggerPoll();
    }
  }

  private async handleInterrupt(interrupt: any) {
    console.log(`⚡ Handling interrupt: ${interrupt.signal}`);
    // Handle based on signal type...
  }

  private triggerPoll() {
    // Trigger immediate poll (implementation depends on your architecture)
  }

  private async callTool(name: string, params: any): Promise<any> {
    // MCP tool call implementation
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// 使用
const worker = new AgentBusWorker('');
worker.start();
```

## 总结

现在 AgentBus 支持三层通知机制：

1. **SSE 推送（实时）** - 延迟 < 1 秒
2. **Response Piggybacking（辅助）** - 延迟 1-5 秒
3. **定期心跳（兜底）** - 延迟 10-30 秒

结合使用可以实现最优的实时性和可靠性！
