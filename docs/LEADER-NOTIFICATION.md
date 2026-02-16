# Leader 接收 Worker 通知指南

## 问题说明

之前 Worker 调用 `bus_progress` 和 `bus_report` 后，Leader 无法收到通知。

现在已经修复！Leader 有三种方式接收通知：

## 方式 1：SSE 实时通知（推荐）✨

Leader 订阅 SSE 事件流，实时接收 Worker 的进度和完成通知。

### Leader 端代码示例

```javascript
// Leader 注册后订阅 SSE
const leaderAgentId = 'leader-0';
const eventSource = new EventSource(`http://localhost:9800/events/${leaderAgentId}`);

eventSource.onmessage = (event) => {
  const data = JSON.parse(event.data);

  switch (data.type) {
    case 'message_progress':
      console.log(`📊 Worker 进度: ${data.data.percent}%`);
      console.log(`   任务: ${data.data.msgId}`);
      console.log(`   日志: ${data.data.log}`);
      break;

    case 'message_completed':
      console.log(`✅ 任务完成: ${data.data.msgId}`);
      console.log(`   退出码: ${data.data.exitCode}`);

      // 查询详细结果
      const msg = await callTool('bus_get_message', {
        msgId: data.data.msgId
      });
      console.log(`   结果: ${msg.result}`);
      break;
  }
};
```

### 完整工作流程

```
Leader: bus_send(to=worker-0, action="implement-api")
    ↓ 返回 msgId="msg-001"
    ↓
Leader: 订阅 SSE，等待通知
    ↓
Worker: bus_progress(msgId="msg-001", percent=30)
    ↓ 触发事件
    ↓
Leader: 收到 message_progress 事件 ✅
    ↓
Worker: bus_progress(msgId="msg-001", percent=60)
    ↓
Leader: 收到 message_progress 事件 ✅
    ↓
Worker: bus_report(msgId="msg-001", result="完成", exitCode=0)
    ↓ 触发事件
    ↓
Leader: 收到 message_completed 事件 ✅
    ↓
Leader: 调用 bus_get_message 查询详细结果
```

## 方式 2：使用 bus_get_message 工具

新增的 `bus_get_message` 工具允许 Leader 查询消息详情。

### 使用示例

```javascript
// Leader 发送任务
const { msgId } = await callTool('bus_send', {
  from: 'leader-0',
  to: 'worker-0',
  action: 'implement-api',
  body: 'Implement REST API...'
});

// 定期查询状态
const checkInterval = setInterval(async () => {
  const msg = await callTool('bus_get_message', { msgId });

  console.log(`状态: ${msg.status}`);

  if (msg.status === 'completed') {
    console.log(`完成: ${msg.result}`);
    clearInterval(checkInterval);
  }
}, 5000); // 每 5 秒检查一次
```

### 消息对象结构

```json
{
  "msgId": "msg-001",
  "type": "task",
  "from": "leader-0",
  "to": "worker-0",
  "priority": 5,
  "payload": {
    "action": "implement-api",
    "body": "Implement REST API...",
    "format": "text"
  },
  "status": "completed",
  "result": "API implemented successfully",
  "exitCode": 0,
  "changedFiles": ["src/api/routes.ts"],
  "createdAt": 1707950399000,
  "completedAt": 1707950500000
}
```

## 方式 3：Response Piggybacking

Leader 在调用其他工具时，通过 `_bus` 字段被动接收更新。

```javascript
// Leader 发送任务后，再发送另一个任务
const result = await callTool('bus_send', {
  from: 'leader-0',
  to: 'worker-1',
  action: 'review-code',
  body: '...'
});

// 检查 _bus 字段
if (result._bus.pending_tasks > 0) {
  console.log('有待处理任务，可能是之前的任务完成了');
  // 调用 bus_poll 获取详情
}
```

## SSE 事件类型

Leader 可以接收以下事件：

### 1. message_progress（进度更新）

```json
{
  "type": "message_progress",
  "timestamp": 1707950450000,
  "data": {
    "msgId": "msg-001",
    "from": "leader-0",
    "to": "worker-0",
    "percent": 50,
    "log": "正在实现 API 路由..."
  }
}
```

### 2. message_completed（任务完成）

```json
{
  "type": "message_completed",
  "timestamp": 1707950500000,
  "data": {
    "msgId": "msg-001",
    "from": "leader-0",
    "to": "worker-0",
    "exitCode": 0
  }
}
```

### 3. message_queued（新任务入队）

如果其他 Agent 发送任务给 Leader：

```json
{
  "type": "message_queued",
  "timestamp": 1707950400000,
  "data": {
    "msgId": "msg-002",
    "from": "worker-0",
    "to": "leader-0"
  }
}
```

## 实际使用示例

### 场景：Leader 监控多个 Worker

```javascript
class LeaderAgent {
  constructor(agentId) {
    this.agentId = agentId;
    this.tasks = new Map(); // msgId -> task info
  }

  async start() {
    // 订阅 SSE
    this.subscribeSSE();
  }

  subscribeSSE() {
    const eventSource = new EventSource(
      `http://localhost:9800/events/${this.agentId}`
    );

    eventSource.onmessage = (event) => {
      const data = JSON.parse(event.data);
      this.handleEvent(data);
    };
  }

  handleEvent(event) {
    switch (event.type) {
      case 'message_progress':
        this.updateTaskProgress(event.data);
        break;

      case 'message_completed':
        this.handleTaskCompleted(event.data);
        break;
    }
  }

  updateTaskProgress(data) {
    console.log(`[${data.msgId}] 进度: ${data.percent}% - ${data.log}`);

    // 更新任务状态
    const task = this.tasks.get(data.msgId);
    if (task) {
      task.progress = data.percent;
      task.lastUpdate = data.log;
    }
  }

  async handleTaskCompleted(data) {
    console.log(`[${data.msgId}] 任务完成`);

    // 查询详细结果
    const msg = await this.callTool('bus_get_message', {
      msgId: data.msgId
    });

    if (data.exitCode === 0) {
      console.log(`✅ 成功: ${msg.result}`);
      console.log(`   修改文件: ${msg.changedFiles?.join(', ')}`);
    } else {
      console.error(`❌ 失败: ${msg.result}`);
    }

    // 分配下一个任务
    this.assignNextTask();
  }

  async assignTask(workerId, action, body) {
    const result = await this.callTool('bus_send', {
      from: this.agentId,
      to: workerId,
      action,
      body,
      priority: 5
    });

    // 记录任务
    this.tasks.set(result.msgId, {
      workerId,
      action,
      progress: 0,
      status: 'queued'
    });

    console.log(`📨 任务已分配: ${result.msgId} → ${workerId}`);

    return result.msgId;
  }
}

// 使用
const leader = new LeaderAgent('leader-0');
await leader.start();

// 分配任务
await leader.assignTask('worker-0', 'implement-api', '...');
await leader.assignTask('worker-1', 'write-tests', '...');

// Leader 会自动收到所有 Worker 的进度和完成通知
```

## 测试步骤

### 1. 启动 daemon（新代码）

```bash
# 停止旧的 daemon
ps aux | grep agent-bus-daemon
kill <PID>

# 启动新的 daemon
npm run build
node dist/bin/agent-bus-daemon.js start
```

### 2. 测试 Leader 接收通知

**终端 1 - Leader（使用 curl 模拟）：**

```bash
# 1. 注册 Leader
curl -X POST http://localhost:9800/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "bus_register",
      "arguments": {
        "name": "test-leader",
        "role": "leader",
        "capabilities": ["planning"]
      }
    }
  }'

# 记录 agentId（假设是 test-leader-0）

# 2. 订阅 SSE（在新终端中运行）
curl -N http://localhost:9800/events/test-leader-0
```

**终端 2 - Worker：**

```bash
# 1. 注册 Worker
# 2. Leader 发送任务给 Worker
# 3. Worker 调用 bus_progress
# 4. Worker 调用 bus_report
```

**终端 1（SSE 订阅）应该会看到：**

```
data: {"type":"message_progress","timestamp":...,"data":{"msgId":"msg-001","percent":50,"log":"..."}}

data: {"type":"message_completed","timestamp":...,"data":{"msgId":"msg-001","exitCode":0}}
```

## 故障排查

### 问题：Leader 收不到通知

**检查清单：**

1. ✅ Daemon 是否已重启（加载新代码）
2. ✅ Leader 是否已订阅 SSE
3. ✅ SSE 连接是否正常（检查 `/health` 的 `sse_subscribers` 字段）
4. ✅ Worker 是否正确调用了 `bus_report`
5. ✅ 消息的 `from` 和 `to` 是否正确

**调试命令：**

```bash
# 检查 SSE 订阅者数量
curl http://localhost:9800/health

# 应该返回
{
  "status": "ok",
  "agents": 2,
  "messages": 1,
  "sse_subscribers": 1  ← Leader 已订阅
}
```

### 问题：SSE 连接中断

**解决方案：** 添加重连逻辑

```javascript
let eventSource;

function connectSSE() {
  eventSource = new EventSource(`http://localhost:9800/events/${agentId}`);

  eventSource.onerror = (error) => {
    console.error('SSE 连接断开，5 秒后重连');
    eventSource.close();

    setTimeout(() => {
      connectSSE();
    }, 5000);
  };

  eventSource.onmessage = handleEvent;
}

connectSSE();
```

## 总结

现在 Leader 可以通过以下方式接收 Worker 通知：

1. ✅ **SSE 实时推送** - 延迟 < 1 秒（推荐）
2. ✅ **bus_get_message 轮询** - 定期查询状态
3. ✅ **Response Piggybacking** - 被动接收更新

**推荐使用 SSE**，结合 `bus_get_message` 查询详细结果，获得最佳体验！
