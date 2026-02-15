# 交互式 MCP 配置脚本实现计划

## 目标
创建一个交互式命令行工具，引导用户完成 AgentBus MCP 服务器配置，无需手动编辑配置文件。

## 当前状态分析

### 现有 setup 命令的局限性
- 仅输出 JSON 配置示例
- 不自动写入配置文件
- 只支持 HTTP 传输模式
- 不检测 AI CLI 工具类型
- 不验证 daemon 运行状态

### 技术栈选择
- 使用 Node.js 内置 `readline` 模块（无需额外依赖）
- 使用 `fs` 和 `path` 进行文件操作
- 集成到现有 commander.js CLI 结构

## 实现计划

### Task 1: 创建交互式配置模块
**文件**: `src/setup/interactive-setup.ts`

#### Step 1.1: 定义配置接口和常量
```typescript
// Provider 定义
interface ProviderConfig {
  name: string;
  displayName: string;
  transport: AgentTransport;
  configPath: string;
  description: string;
}

// 支持的 AI CLI 工具列表
const PROVIDERS: ProviderConfig[] = [
  {
    name: 'claude-code',
    displayName: 'Claude Code',
    transport: 'streamable-http',
    configPath: '~/.claude/settings.local.json',
    description: 'Anthropic Claude CLI (推荐用于 Leader)'
  },
  {
    name: 'codex-cli',
    displayName: 'Codex CLI',
    transport: 'stdio',
    configPath: '~/.codex/mcp.json',
    description: 'OpenAI Codex CLI (适合 Worker)'
  },
  {
    name: 'gemini',
    displayName: 'Gemini CLI',
    transport: 'streamable-http',
    configPath: '~/.gemini/config.json',
    description: 'Google Gemini CLI'
  },
  {
    name: 'cursor',
    displayName: 'Cursor Editor',
    transport: 'streamable-http',
    configPath: '~/.cursor/mcp.json',
    description: 'Cursor AI Editor'
  },
  {
    name: 'zed',
    displayName: 'Zed Editor',
    transport: 'stdio',
    configPath: '~/.config/zed/mcp.json',
    description: 'Zed Editor'
  },
  {
    name: 'custom',
    displayName: '自定义配置',
    transport: 'streamable-http',
    configPath: '',
    description: '手动指定配置文件路径'
  }
];
```

#### Step 1.2: 实现交互式问答工具类
```typescript
class InteractiveSetup {
  private rl: readline.Interface;

  constructor() {
    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
  }

  // 提问方法
  async ask(question: string): Promise<string>

  // 选择列表
  async select(prompt: string, options: string[]): Promise<number>

  // 确认提示
  async confirm(question: string, defaultValue: boolean = true): Promise<boolean>

  // 清理资源
  close(): void
}
```

#### Step 1.3: 实现 daemon 状态检测
```typescript
async function checkDaemonStatus(port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://localhost:${port}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(2000)
    });
    return response.ok;
  } catch {
    return false;
  }
}
```

#### Step 1.4: 实现配置文件读写
```typescript
interface McpServerConfig {
  mcpServers?: {
    [key: string]: {
      type?: string;
      url?: string;
      command?: string;
      args?: string[];
    };
  };
}

async function readConfigFile(filePath: string): Promise<McpServerConfig>

async function writeConfigFile(filePath: string, config: McpServerConfig): Promise<void>

async function backupConfigFile(filePath: string): Promise<string>
```

#### Step 1.5: 实现主交互流程
```typescript
export async function runInteractiveSetup(options: {
  port?: number;
  forceStdio?: boolean;
}): Promise<void> {
  const setup = new InteractiveSetup();

  try {
    // 1. 欢迎信息
    console.log(chalk.bold.cyan('\n🚀 AgentBus MCP 配置向导\n'));

    // 2. 检测 daemon 状态
    const port = options.port || getConfig().httpPort;
    const isDaemonRunning = await checkDaemonStatus(port);

    if (!isDaemonRunning) {
      console.log(chalk.yellow('⚠️  AgentBus daemon 未运行'));
      const shouldStart = await setup.confirm('是否现在启动 daemon？');
      if (shouldStart) {
        // 启动 daemon
        await startDaemon(port);
      } else {
        console.log(chalk.red('请先运行: agent-bus start'));
        return;
      }
    }

    // 3. 选择 AI CLI 工具
    console.log('\n请选择您要配置的 AI CLI 工具:');
    const providerIndex = await setup.select(
      '请输入序号',
      PROVIDERS.map(p => `${p.displayName} - ${p.description}`)
    );
    const provider = PROVIDERS[providerIndex];

    // 4. 处理自定义路径
    let configPath = provider.configPath;
    if (provider.name === 'custom') {
      configPath = await setup.ask('请输入配置文件路径: ');
    }

    // 5. 解析配置路径
    const resolvedPath = configPath.replace(/^~/, os.homedir());

    // 6. 检查文件是否存在
    const fileExists = fs.existsSync(resolvedPath);
    if (fileExists) {
      console.log(chalk.green(`✓ 找到配置文件: ${resolvedPath}`));
      const shouldBackup = await setup.confirm('是否备份现有配置？', true);
      if (shouldBackup) {
        const backupPath = await backupConfigFile(resolvedPath);
        console.log(chalk.green(`✓ 备份已保存至: ${backupPath}`));
      }
    } else {
      console.log(chalk.yellow(`配置文件不存在，将创建: ${resolvedPath}`));
      // 创建目录
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }

    // 7. 生成 MCP 配置
    let mcpConfig: any;

    if (provider.transport === 'streamable-http' || options.forceStdio === false) {
      mcpConfig = {
        type: 'streamable-http',
        url: `http://localhost:${port}/mcp`
      };
    } else {
      // stdio 模式
      const proxyPath = path.resolve(__dirname, '../../dist/bin/agent-bus-proxy.js');
      mcpConfig = {
        command: 'node',
        args: [proxyPath]
      };
    }

    // 8. 读取现有配置并合并
    let fullConfig: McpServerConfig = {};
    if (fileExists) {
      fullConfig = await readConfigFile(resolvedPath);
    }

    if (!fullConfig.mcpServers) {
      fullConfig.mcpServers = {};
    }

    fullConfig.mcpServers['agent-bus'] = mcpConfig;

    // 9. 显示配置预览
    console.log(chalk.bold('\n📝 将要写入的配置:'));
    console.log(JSON.stringify({ mcpServers: { 'agent-bus': mcpConfig } }, null, 2));

    // 10. 确认写入
    const shouldWrite = await setup.confirm('\n确认写入配置文件？', true);
    if (!shouldWrite) {
      console.log(chalk.yellow('❌ 配置已取消'));
      return;
    }

    // 11. 写入配置
    await writeConfigFile(resolvedPath, fullConfig);
    console.log(chalk.green(`\n✅ 配置成功写入: ${resolvedPath}`));

    // 12. 后续步骤提示
    console.log(chalk.bold('\n📚 后续步骤:'));
    console.log(`1. 重启 ${provider.displayName}`);
    console.log(`2. 验证 MCP 工具: 运行 AI CLI 并检查 agent-bus 工具是否可用`);
    console.log(`3. 测试连接: 使用 bus_register 工具注册 agent`);

  } finally {
    setup.close();
  }
}
```

**预期输出**: 完整的交互式配置模块

---

### Task 2: 更新 daemon CLI 命令
**文件**: `bin/agent-bus-daemon.ts`

#### Step 2.1: 导入交互式模块
```typescript
import { runInteractiveSetup } from '../src/setup/interactive-setup.js';
```

#### Step 2.2: 重写 setup 命令
```typescript
program
  .command('setup')
  .description('交互式配置向导 - 引导您设置 AgentBus MCP 服务器')
  .option('-p, --port <port>', 'AgentBus HTTP 端口', '9800')
  .option('--stdio', '强制使用 stdio 传输模式')
  .option('--http', '强制使用 HTTP 传输模式')
  .action(async (opts: { port: string; stdio?: boolean; http?: boolean }) => {
    try {
      await runInteractiveSetup({
        port: parseInt(opts.port, 10),
        forceStdio: opts.stdio ? true : opts.http ? false : undefined
      });
    } catch (error) {
      logger.error('Setup failed:', error);
      process.exit(1);
    }
  });
```

**预期输出**: 更新后的 CLI 命令

---

### Task 3: 添加依赖和类型定义
**文件**: `package.json`, `src/setup/types.ts`

#### Step 3.1: 检查是否需要添加依赖
```bash
# chalk 用于彩色输出（可选，但推荐）
npm install chalk
npm install -D @types/node
```

#### Step 3.2: 创建类型定义文件
```typescript
// src/setup/types.ts
export interface SetupOptions {
  port?: number;
  forceStdio?: boolean;
}

export interface ProviderConfig {
  name: string;
  displayName: string;
  transport: 'streamable-http' | 'stdio';
  configPath: string;
  description: string;
}
```

**预期输出**: 依赖安装和类型定义完成

---

### Task 4: 编写单元测试
**文件**: `test/setup/interactive-setup.test.ts`

#### Step 4.1: 测试配置文件读写
```typescript
describe('Config File Operations', () => {
  test('readConfigFile - reads valid JSON', async () => {
    // 测试读取有效配置
  });

  test('writeConfigFile - writes config correctly', async () => {
    // 测试写入配置
  });

  test('backupConfigFile - creates backup', async () => {
    // 测试备份功能
  });
});
```

#### Step 4.2: 测试 daemon 状态检测
```typescript
describe('Daemon Status Check', () => {
  test('checkDaemonStatus - returns true when running', async () => {
    // Mock fetch 返回成功
  });

  test('checkDaemonStatus - returns false when not running', async () => {
    // Mock fetch 超时
  });
});
```

#### Step 4.3: 测试配置生成逻辑
```typescript
describe('Config Generation', () => {
  test('generates streamable-http config', () => {
    // 验证 HTTP 配置格式
  });

  test('generates stdio config with correct path', () => {
    // 验证 stdio 配置格式
  });
});
```

**预期输出**: 至少 8 个单元测试通过

---

### Task 5: 集成测试和文档更新
**文件**: `docs/README.zh-CN.md`, `test/integration/setup-flow.test.ts`

#### Step 5.1: 编写集成测试（手动测试为主）
```typescript
describe('Interactive Setup Flow', () => {
  test('full setup flow simulation', async () => {
    // 使用 mock readline 模拟用户输入
    // 验证整个流程
  });
});
```

#### Step 5.2: 更新文档 - 快速开始部分
在 `docs/README.zh-CN.md` 的"快速开始"章节，添加交互式配置说明：

```markdown
### 方式一：交互式配置（推荐）

1. 启动 AgentBus daemon:
   ```bash
   agent-bus start
   ```

2. 运行配置向导:
   ```bash
   agent-bus setup
   ```

3. 根据提示选择您的 AI CLI 工具，配置向导会自动:
   - 检测 daemon 状态
   - 选择合适的传输模式（HTTP/stdio）
   - 备份现有配置
   - 写入 MCP 配置
   - 提供后续步骤指引

### 方式二：手动配置

如果您更喜欢手动配置，请参考以下步骤...
```

#### Step 5.3: 添加命令行参数文档
更新 CLI 参考部分：

```markdown
#### `agent-bus setup`

交互式配置向导，引导您完成 MCP 服务器配置。

**选项:**
- `-p, --port <port>` - AgentBus HTTP 端口（默认: 9800）
- `--stdio` - 强制使用 stdio 传输模式
- `--http` - 强制使用 HTTP 传输模式

**示例:**
```bash
# 使用默认设置
agent-bus setup

# 指定端口
agent-bus setup --port 8080

# 强制使用 stdio 模式
agent-bus setup --stdio
```
```

**预期输出**: 文档更新完成，集成测试通过

---

### Task 6: 构建和端到端测试
**文件**: N/A（系统测试）

#### Step 6.1: 编译 TypeScript
```bash
npm run build
```

#### Step 6.2: 端到端测试场景
1. **场景 1**: Claude Code + HTTP
   - 运行 `agent-bus setup`
   - 选择 Claude Code
   - 验证配置写入 `~/.claude/settings.local.json`
   - 验证 HTTP URL 格式

2. **场景 2**: Codex CLI + stdio
   - 运行 `agent-bus setup`
   - 选择 Codex CLI
   - 验证配置写入 `~/.codex/mcp.json`
   - 验证 stdio command/args 格式

3. **场景 3**: 自定义路径
   - 运行 `agent-bus setup`
   - 选择自定义配置
   - 输入自定义路径
   - 验证配置正确写入

4. **场景 4**: 备份功能
   - 准备现有配置文件
   - 运行 setup 并选择备份
   - 验证备份文件创建

5. **场景 5**: Daemon 未运行
   - 停止 daemon
   - 运行 setup
   - 验证警告提示和启动选项

#### Step 6.3: 错误场景测试
- 无写入权限
- 配置文件格式错误
- 网络不可达（daemon 检测）
- 中断配置流程（Ctrl+C）

**预期输出**: 所有场景测试通过，错误处理正确

---

## 技术决策

### 1. 为什么使用内置 readline 而非 inquirer？
- **无额外依赖**: readline 是 Node.js 内置模块
- **足够简单**: 当前需求不需要复杂的 UI 组件
- **性能更好**: 更轻量级
- **如果未来需要**: 可以轻松迁移到 inquirer

### 2. 配置文件格式处理
- 使用 `JSON.parse/stringify` 处理标准 JSON
- 保留现有配置的其他字段（只更新 mcpServers.agent-bus）
- 2 空格缩进保持可读性

### 3. 备份策略
- 备份文件命名: `{original}.backup.{timestamp}`
- 例如: `settings.local.json.backup.20260215-143022`
- 仅当文件已存在时才提示备份

### 4. 传输模式选择逻辑
```
用户指定 --stdio   → stdio
用户指定 --http    → HTTP
Provider 默认 HTTP  → HTTP
Provider 默认 stdio → stdio
```

### 5. 错误处理原则
- 文件操作失败 → 显示友好错误信息，提供手动配置链接
- Daemon 未运行 → 提示启动或继续配置（配置可以提前准备）
- 用户中断（Ctrl+C） → 清理资源，显示"配置已取消"

---

## 成功标准

- [ ] 交互式配置模块实现完成
- [ ] CLI 命令更新并集成
- [ ] 至少 8 个单元测试全部通过
- [ ] 文档更新完成（快速开始 + CLI 参考）
- [ ] 5 个端到端场景测试通过
- [ ] 错误场景处理正确
- [ ] 代码编译无错误
- [ ] 符合现有代码风格（ESLint + Prettier）

---

## 风险和缓解

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| 不同 AI CLI 工具的配置格式差异 | 中 | 预先调研主流工具的实际配置格式 |
| 文件写入权限问题 | 低 | 提供清晰的错误信息和手动配置指引 |
| Daemon 启动失败 | 中 | 允许"离线配置"，稍后手动启动 |
| 配置文件已损坏 | 低 | 捕获 JSON 解析错误，提示手动修复 |

---

## 时间估算

- Task 1: 核心交互模块 → 2-3 小时
- Task 2: CLI 集成 → 30 分钟
- Task 3: 依赖和类型 → 30 分钟
- Task 4: 单元测试 → 1-2 小时
- Task 5: 集成测试和文档 → 1 小时
- Task 6: E2E 测试 → 1-2 小时

**总计**: 6-9 小时（可分批执行）
