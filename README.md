# AgentBus

<p align="center">
  <img src="docs/images/concepts.png" alt="AgentBus Architecture" width="600"/>
</p>

<p align="center">
  <strong>A bus-based multi-agent collaboration system via MCP protocol</strong>
  <br/>
  Connect heterogeneous AI coding tools (Claude Code, Codex CLI, Coco CLI, Cursor) like devices on a CPU bus
</p>

<p align="center">
  <a href="docs/README.zh-CN.md">中文文档</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#features">Features</a> •
  <a href="#architecture">Architecture</a>
</p>

---

## What is AgentBus?

AgentBus is a CLI tool that implements a **bus-based multi-agent collaboration architecture** using the MCP (Model Context Protocol). It allows you to:

- 🔌 **Connect multiple AI agents** to a unified message bus
- 👔 **Leader-worker pattern**: One leader delegates tasks to multiple workers
- 🔄 **Parallel execution**: Workers execute tasks independently and concurrently
- 📊 **Real-time monitoring**: TUI dashboard showing agent status, message queues, and event logs

## Why AgentBus?

| Problem | Solution |
|---------|----------|
| AI CLI tools work in isolation | Unified MCP protocol integration, zero intrusion |
| Single agent inefficient for complex tasks | Leader splits work, multiple workers execute in parallel |
| No visibility into multi-agent state | Real-time TUI dashboard with agent/queue/event monitoring |

## Quick Start

### Installation

```bash
npm install -g agent-bus

# Or clone and build from source
git clone https://github.com/yourusername/agent-bus.git
cd agent-bus
npm install
npm run build
```

### Basic Usage

#### 1. Start the AgentBus daemon

```bash
# Auto-detect and configure AI tools (Claude Code, Codex CLI, Coco CLI, Cursor)
agent-bus --auto-config

# Or start with custom port
agent-bus --port 9800
```

The daemon will:
- ✅ Detect installed AI coding tools (Claude Code, Codex CLI, Coco CLI, Cursor)
- ✅ Add MCP server configuration automatically
- ✅ Install agent skills (leader/worker)
- ✅ Start HTTP MCP server on port 9800

#### 2. Configure AI tools manually (if needed)

Add to your AI tool's MCP config (e.g., `~/.config/claude-code/mcp.json`):

```json
{
  "mcpServers": {
    "agent-bus": {
      "command": "node",
      "args": ["/path/to/agent-bus/dist/bin/agent-bus-proxy.js"],
      "env": {}
    }
  }
}
```

#### 3. Use in AI coding tools

**Leader (e.g., Claude Code):**
```
Load skill: /agent-bus-leader

"Implement a user authentication system"

→ Leader will:
  - Break down into subtasks
  - Discover available workers
  - Assign tasks to workers
  - Monitor progress
  - Aggregate results
```

**Worker (e.g., Codex CLI or Coco CLI):**
```
Load skill: /agent-bus-worker

→ Worker will:
  - Register with capabilities
  - Poll for tasks continuously
  - Execute assigned tasks
  - Report progress and results
```

**Note for Coco CLI users:**
```bash
# After auto-config, verify installation
coco plugin list  # Should show agent-bus-leader and agent-bus-worker

# Load skills in Coco
coco "your task" --config plugin=agent-bus-worker
```

## Features

### 🎯 Core Capabilities

- **Message Queue**: Priority-based task queue with TTL and status tracking
- **Response Piggybacking**: For stdio-mode agents, task notifications are embedded in tool responses
- **SSE Push**: Real-time notifications for HTTP-connected agents
- **TUI Dashboard**: Monitor agents, queues, and events in real-time
- **Auto-configuration**: Automatically detect and configure AI tools

### 🛠️ MCP Tools

**Address Tools:**
- `bus_register` - Register agent with capabilities
- `bus_discover` - Discover agents by capability
- `bus_heartbeat` - Keep connection alive

**Data Tools:**
- `bus_send` - Send task to agent
- `bus_poll` - Poll for pending tasks
- `bus_report` - Report task completion
- `bus_progress` - Report task progress
- `bus_get_message` - Query message status

See [TOOL-REFERENCE.md](docs/TOOL-REFERENCE.md) for detailed API documentation.

### 📋 Agent Skills

AgentBus includes pre-built skills for common workflows:

- **agent-bus-leader**: Skill for planning, delegating, and monitoring tasks
- **agent-bus-worker**: Skill for receiving, executing, and reporting tasks

Skills are automatically installed to AI tool skill directories during auto-configuration.

## Architecture

### CPU Bus Analogy

AgentBus is inspired by CPU bus architecture:

```
┌─────────────────────────────────────────────────────────┐
│                       AgentBus                          │
├─────────────────────────────────────────────────────────┤
│  Address Bus  │  Data Bus                               │
│  (Discovery)  │  (Messages)                             │
└───────┬───────┴──────┬──────────────────────────────────┘
        │              │
    ┌───┴───┐     ┌────┴────┐      ┌─────────┐
    │Leader │     │Worker 1 │      │Worker 2 │
    │(Claude)│     │(Codex)  │      │(Gemini) │
    └───────┘     └─────────┘      └─────────┘
```

### Components

- **AgentBus Core**: Message routing, queue management, task coordination
- **MCP Server**: Exposes tools via MCP protocol (HTTP/stdio)
- **TUI Dashboard**: Real-time visualization of system state
- **Auto-Config**: Detects and configures AI tools automatically

### Message Flow

```
Leader                  AgentBus                  Worker
  │                        │                        │
  ├─ bus_send ────────────>│                        │
  │  (assign task)         │                        │
  │                        │<─── bus_poll ──────────┤
  │                        │    (check for tasks)   │
  │                        │                        │
  │                        │─── return task ──────>│
  │                        │                        │
  │<─── SSE push ──────────│<─── bus_progress ─────┤
  │  (progress update)     │    (report progress)   │
  │                        │                        │
  │<─── SSE push ──────────│<─── bus_report ────────┤
  │  (completion notify)   │    (report result)     │
```

## Documentation

- 📖 [Full Chinese Documentation](docs/README.zh-CN.md) - Complete guide in Chinese
- 🚀 [Auto-Configuration Guide](docs/AUTO-CONFIG-GUIDE.md) - Automatic tool setup
- 📨 [Leader Notification](docs/LEADER-NOTIFICATION.md) - Real-time notification system
- 📦 [Skill Auto-Install](docs/SKILL-AUTO-INSTALL.md) - Automatic skill deployment
- 🔔 [SSE Push Guide](docs/SSE-PUSH-GUIDE.md) - Server-Sent Events implementation
- 🛠️ [Tool Reference](docs/TOOL-REFERENCE.md) - Complete API documentation

## Examples

### Multi-Agent Collaboration

```typescript
// Leader (Claude Code)
// Task: "Build a user authentication system"

1. Leader analyzes requirements
2. Leader discovers workers:
   - Worker A (capabilities: ["backend", "node"])
   - Worker B (capabilities: ["frontend", "react"])
   - Worker C (capabilities: ["test", "e2e"])

3. Leader assigns tasks:
   - Worker A: "Implement REST API with JWT authentication"
   - Worker B: "Build login/register UI components"
   - Worker C: "Write E2E tests for auth flow"

4. Workers execute in parallel
5. Leader receives progress updates via SSE
6. Leader aggregates results and reports to user
```

### Python Worker Script

For long-running workers, create a Python script for continuous polling:

```python
#!/usr/bin/env python3
import time
import requests

AGENT_ID = "worker-001"
MCP_URL = "http://localhost:9800"

while True:
    # Poll for tasks
    response = requests.post(f"{MCP_URL}/mcp", json={
        "method": "tools/call",
        "params": {"name": "bus_poll", "arguments": {"agentId": AGENT_ID}}
    })

    messages = response.json()["result"]["messages"]

    for task in messages:
        # Execute task...
        result = execute_task(task)

        # Report completion
        requests.post(f"{MCP_URL}/mcp", json={
            "method": "tools/call",
            "params": {
                "name": "bus_report",
                "arguments": {
                    "msgId": task["msgId"],
                    "result": result,
                    "exitCode": 0
                }
            }
        })

    time.sleep(5)
```

## Development

### Build

```bash
npm install
npm run build
```

### Test

```bash
npm test
npm run test:watch
```

### Run in development

```bash
npm run dev
```

## Use Cases

- **Large-scale refactoring**: Leader splits files, workers refactor in parallel
- **Full-stack development**: Backend, frontend, and test workers collaborate
- **Code review**: Multiple reviewers check different aspects simultaneously
- **Documentation**: One agent per module, parallel doc generation
- **Performance optimization**: Workers profile different components concurrently

## Contributing

Contributions are welcome! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## License

MIT License - see [LICENSE](LICENSE) for details.

## Acknowledgments

Inspired by CPU bus architecture and the Model Context Protocol (MCP).
