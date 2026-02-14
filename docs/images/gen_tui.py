"""Generate a TUI dashboard mockup diagram."""
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

fig, ax = plt.subplots(1, 1, figsize=(14, 9))
ax.set_xlim(0, 14)
ax.set_ylim(0, 9)
ax.axis('off')
fig.patch.set_facecolor('#0d1117')

C_TEXT = '#e6edf3'
C_TEXT_DIM = '#8b949e'
C_CYAN = '#58a6ff'
C_YELLOW = '#d29922'
C_PURPLE = '#bc8cff'
C_GREEN = '#3fb950'
C_RED = '#f85149'
C_BG = '#161b22'
C_BG_DARK = '#0d1117'
C_BORDER = '#30363d'

# Title bar
title_bar = plt.Rectangle((0.3, 8.3), 13.4, 0.5, facecolor=C_CYAN, edgecolor='none')
ax.add_patch(title_bar)
ax.text(7, 8.55, '[*]  AgentBus Dashboard — Heterogeneous Multi-Agent Collaboration System',
        ha='center', fontsize=10, color='#000000', fontweight='bold', fontfamily='monospace')

# Agents panel
agents_box = FancyBboxPatch((0.3, 6.0), 13.4, 2.2, boxstyle="square,pad=0",
                              facecolor=C_BG_DARK, edgecolor=C_CYAN, linewidth=1.5)
ax.add_patch(agents_box)
ax.text(0.6, 7.95, ' Agents (Address Bus) ', fontsize=9, color=C_CYAN,
        fontweight='bold', fontfamily='monospace',
        bbox=dict(facecolor=C_BG_DARK, edgecolor='none'))

# Agents header
ax.text(0.8, 7.5, 'ID                    Role     Status      Transport         Capabilities',
        fontsize=8, color=C_TEXT, fontweight='bold', fontfamily='monospace')

agents_data = [
    ('claude-leader-0', 'leader', 'idle', C_GREEN, 'streamable-http', 'planning, review'),
    ('codex-backend-0', 'worker', 'busy', C_YELLOW, 'stdio', 'code-gen, backend'),
    ('gemini-review-0', 'worker', 'idle', C_GREEN, 'streamable-http', 'review, test-run'),
    ('cursor-fe-0', 'worker', 'offline', C_RED, 'streamable-http', 'frontend'),
]
for i, (aid, role, status, scolor, transport, caps) in enumerate(agents_data):
    y = 7.1 - i * 0.3
    line = f'{aid:<22}{role:<9}'
    ax.text(0.8, y, line, fontsize=7.5, color=C_TEXT, fontfamily='monospace')
    ax.text(6.2, y, status, fontsize=7.5, color=scolor, fontfamily='monospace', fontweight='bold')
    rest = f'{transport:<18}{caps}'
    ax.text(7.8, y, rest, fontsize=7.5, color=C_TEXT_DIM, fontfamily='monospace')

# Queue panel
queue_box = FancyBboxPatch((0.3, 3.4), 13.4, 2.5, boxstyle="square,pad=0",
                             facecolor=C_BG_DARK, edgecolor=C_YELLOW, linewidth=1.5)
ax.add_patch(queue_box)
ax.text(0.6, 5.65, ' Message Queue (Data Bus) ', fontsize=9, color=C_YELLOW,
        fontweight='bold', fontfamily='monospace',
        bbox=dict(facecolor=C_BG_DARK, edgecolor='none'))

ax.text(0.8, 5.2, 'MsgID                       From              To                Action            Pri  Status',
        fontsize=7.5, color=C_TEXT, fontweight='bold', fontfamily='monospace')

msgs = [
    ('msg-20260214-231401-001', 'claude-leader-0', 'codex-backend-0', 'execute-task', '5', 'delivered', C_YELLOW),
    ('msg-20260214-231402-002', 'claude-leader-0', 'gemini-review-0', 'review-code', '3', 'queued', C_CYAN),
    ('msg-20260214-231205-003', 'codex-backend-0', 'claude-leader-0', 'report', '5', 'completed', C_GREEN),
    ('msg-20260214-231100-004', 'claude-leader-0', 'cursor-fe-0', 'implement-ui', '5', 'expired', C_RED),
]
for i, (mid, fr, to, act, pri, st, scolor) in enumerate(msgs):
    y = 4.85 - i * 0.35
    line = f'{mid:<28}{fr:<18}{to:<18}{act:<18}{pri:<5}'
    ax.text(0.8, y, line, fontsize=7, color=C_TEXT_DIM, fontfamily='monospace')
    ax.text(12.2, y, st, fontsize=7, color=scolor, fontfamily='monospace', fontweight='bold')

# Log panel
log_box = FancyBboxPatch((0.3, 0.7), 13.4, 2.6, boxstyle="square,pad=0",
                           facecolor=C_BG_DARK, edgecolor=C_PURPLE, linewidth=1.5)
ax.add_patch(log_box)
ax.text(0.6, 3.05, ' Event Log (Control Bus) ', fontsize=9, color=C_PURPLE,
        fontweight='bold', fontfamily='monospace',
        bbox=dict(facecolor=C_BG_DARK, edgecolor='none'))

logs = [
    ('23:14:01', 'agent_registered', C_GREEN, '{"agentId":"claude-leader-0"}'),
    ('23:14:02', 'agent_registered', C_GREEN, '{"agentId":"codex-backend-0"}'),
    ('23:14:02', 'agent_registered', C_GREEN, '{"agentId":"gemini-review-0"}'),
    ('23:14:03', 'message_queued', C_CYAN, '{"msgId":"msg-...001","from":"claude-leader-0","to":"codex-backend-0"}'),
    ('23:14:05', 'message_delivered', C_YELLOW, '{"msgId":"msg-...001"}'),
    ('23:14:08', 'interrupt_sent', C_PURPLE, '{"signal":"INT","target":"cursor-fe-0","reason":"timeout"}'),
    ('23:14:10', 'message_completed', C_GREEN, '{"msgId":"msg-...003"}'),
]
for i, (time, evt, color, data) in enumerate(logs):
    y = 2.65 - i * 0.28
    ax.text(0.8, y, time, fontsize=7, color=C_TEXT_DIM, fontfamily='monospace')
    ax.text(2.4, y, evt, fontsize=7, color=color, fontfamily='monospace', fontweight='bold')
    ax.text(5.5, y, data[:75], fontsize=6.5, color=C_TEXT_DIM, fontfamily='monospace')

# Status bar
status_bar = plt.Rectangle((0.3, 0.3), 13.4, 0.35, facecolor='#1f3d7a', edgecolor='none')
ax.add_patch(status_bar)
shortcuts = [
    ('Tab', 'Switch'), ('i', 'Interrupt'), ('s', 'Suspend'),
    ('r', 'Resume'), ('d', 'Deregister'), ('q', 'Quit')
]
x_pos = 1.0
for key, action in shortcuts:
    ax.text(x_pos, 0.47, key, fontsize=8, color=C_TEXT, fontweight='bold', fontfamily='monospace')
    ax.text(x_pos + len(key)*0.17 + 0.15, 0.47, f':{action}', fontsize=7.5, color=C_TEXT_DIM, fontfamily='monospace')
    x_pos += len(key)*0.17 + len(action)*0.13 + 0.8

plt.tight_layout()
plt.savefig('/Users/bytedance/allProject/TeamAgents/teamAgents/agent-bus/docs/images/tui-dashboard.png',
            dpi=200, bbox_inches='tight', facecolor='#0d1117', edgecolor='none')
plt.close()
print("tui-dashboard.png generated")
