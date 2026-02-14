"""Generate the main system architecture diagram."""
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch

fig, ax = plt.subplots(1, 1, figsize=(14, 10))
ax.set_xlim(0, 14)
ax.set_ylim(0, 10)
ax.axis('off')
fig.patch.set_facecolor('#0d1117')

# Color scheme (GitHub dark theme inspired)
C_BG = '#161b22'
C_BORDER = '#30363d'
C_ACCENT_CYAN = '#58a6ff'
C_ACCENT_GREEN = '#3fb950'
C_ACCENT_YELLOW = '#d29922'
C_ACCENT_PURPLE = '#bc8cff'
C_ACCENT_RED = '#f85149'
C_ACCENT_ORANGE = '#d18616'
C_TEXT = '#e6edf3'
C_TEXT_DIM = '#8b949e'
C_BUS_ADDR = '#1f6feb'
C_BUS_DATA = '#d29922'
C_BUS_CTRL = '#bc8cff'

def draw_box(x, y, w, h, label, color=C_BORDER, bg=C_BG, fontsize=10, sublabel=None, bold=True):
    box = FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.1",
                          facecolor=bg, edgecolor=color, linewidth=1.5)
    ax.add_patch(box)
    weight = 'bold' if bold else 'normal'
    ax.text(x + w/2, y + h/2 + (0.15 if sublabel else 0), label,
            ha='center', va='center', fontsize=fontsize, color=C_TEXT,
            fontweight=weight, fontfamily='monospace')
    if sublabel:
        ax.text(x + w/2, y + h/2 - 0.2, sublabel,
                ha='center', va='center', fontsize=7, color=C_TEXT_DIM,
                fontfamily='monospace')

def draw_arrow(x1, y1, x2, y2, color=C_TEXT_DIM, style='->', lw=1.2):
    ax.annotate('', xy=(x2, y2), xytext=(x1, y1),
                arrowprops=dict(arrowstyle=style, color=color, lw=lw))

# === Title ===
ax.text(7, 9.6, 'AgentBus System Architecture', ha='center', va='center',
        fontsize=18, color=C_TEXT, fontweight='bold', fontfamily='monospace')
ax.text(7, 9.2, 'Heterogeneous Multi-Agent Collaboration via MCP Bus',
        ha='center', va='center', fontsize=9, color=C_TEXT_DIM, fontfamily='monospace')

# === Main Daemon Box ===
daemon_box = FancyBboxPatch((1, 2.8), 12, 6, boxstyle="round,pad=0.15",
                             facecolor='#0d1117', edgecolor=C_ACCENT_CYAN,
                             linewidth=2, linestyle='--')
ax.add_patch(daemon_box)
ax.text(7, 8.5, '[*]  AgentBus Daemon (Single Process, In-Memory State)',
        ha='center', va='center', fontsize=11, color=C_ACCENT_CYAN,
        fontweight='bold', fontfamily='monospace')

# === Three Bus Components ===
# Address Bus
draw_box(1.5, 6, 3.3, 2, 'AgentRegistry', color=C_BUS_ADDR, bg='#0d1f3c', fontsize=11)
ax.text(3.15, 7.7, '[ADDR] Address Bus', ha='center', fontsize=8, color=C_BUS_ADDR,
        fontweight='bold', fontfamily='monospace')
for i, txt in enumerate(['Register / Unregister', 'Service Discovery', 'Heartbeat Detection']):
    ax.text(3.15, 6.7 - i*0.3, txt, ha='center', fontsize=7, color=C_TEXT_DIM, fontfamily='monospace')

# Data Bus
draw_box(5.3, 6, 3.3, 2, 'MessageQueue', color=C_BUS_DATA, bg='#2a1f0d', fontsize=11)
ax.text(6.95, 7.7, '[DATA] Data Bus', ha='center', fontsize=8, color=C_BUS_DATA,
        fontweight='bold', fontfamily='monospace')
for i, txt in enumerate(['Task Dispatch', 'Result Collection', 'Priority Sorting']):
    ax.text(6.95, 6.7 - i*0.3, txt, ha='center', fontsize=7, color=C_TEXT_DIM, fontfamily='monospace')

# Control Bus
draw_box(9.1, 6, 3.3, 2, 'IRQController', color=C_BUS_CTRL, bg='#1f0d2a', fontsize=11)
ax.text(10.75, 7.7, '[CTRL] Control Bus', ha='center', fontsize=8, color=C_BUS_CTRL,
        fontweight='bold', fontfamily='monospace')
for i, txt in enumerate(['INT / SUSPEND', 'RESUME / PREEMPT', 'TRAP (Error Report)']):
    ax.text(10.75, 6.7 - i*0.3, txt, ha='center', fontsize=7, color=C_TEXT_DIM, fontfamily='monospace')

# === MCP Tools Layer ===
draw_box(3.5, 4.8, 7, 0.8, 'MCP Server — 8 Tools (bus_register, bus_send, bus_poll, bus_interrupt ...)',
         color=C_ACCENT_GREEN, bg='#0d2818', fontsize=9)

# === Transport Layer ===
draw_box(2, 3.2, 4.5, 1.2, 'Streamable HTTP Transport',
         color=C_ACCENT_CYAN, bg='#0d1f3c', fontsize=10,
         sublabel=':9800/mcp — Claude Code, Gemini CLI')
draw_box(7.5, 3.2, 4.5, 1.2, 'stdio Proxy Transport',
         color=C_ACCENT_ORANGE, bg='#2a1f0d', fontsize=10,
         sublabel='stdin/stdout — Codex CLI, Zed')

# TUI
draw_box(5.5, 3.2, 1.5, 1.2, 'TUI', color=C_ACCENT_PURPLE, bg='#1f0d2a', fontsize=10,
         sublabel='Dashboard')

# === Arrows from buses to MCP ===
draw_arrow(3.15, 6, 5.5, 5.6, color=C_BUS_ADDR)
draw_arrow(6.95, 6, 7, 5.6, color=C_BUS_DATA)
draw_arrow(10.75, 6, 8.5, 5.6, color=C_BUS_CTRL)

# === Arrows from MCP to transports ===
draw_arrow(5.5, 4.8, 4.25, 4.4, color=C_ACCENT_GREEN)
draw_arrow(8.5, 4.8, 9.75, 4.4, color=C_ACCENT_GREEN)

# === External Agents ===
agents = [
    (1.5, 1.2, 3, 1, 'Claude Code', 'Leader · Streamable HTTP', C_ACCENT_CYAN),
    (5.5, 1.2, 3, 1, 'Gemini CLI', 'Worker · Streamable HTTP', C_ACCENT_GREEN),
    (9.5, 1.2, 3, 1, 'Codex CLI', 'Worker · stdio', C_ACCENT_ORANGE),
]
for x, y, w, h, name, sub, color in agents:
    draw_box(x, y, w, h, name, color=color, bg=C_BG, fontsize=11, sublabel=sub)

# Arrows from agents to transport
draw_arrow(3, 2.2, 3.5, 3.2, color=C_ACCENT_CYAN, lw=1.8)
draw_arrow(7, 2.2, 5.5, 3.2, color=C_ACCENT_GREEN, lw=1.8)
draw_arrow(11, 2.2, 10.5, 3.2, color=C_ACCENT_ORANGE, lw=1.8)

# === Legend ===
ax.text(1.2, 0.7, 'Legend:', fontsize=8, color=C_TEXT, fontweight='bold', fontfamily='monospace')
for i, (label, color) in enumerate([
    ('Address Bus', C_BUS_ADDR),
    ('Data Bus', C_BUS_DATA),
    ('Control Bus', C_BUS_CTRL),
    ('MCP Tools', C_ACCENT_GREEN),
]):
    ax.plot([2.8 + i*2.5, 3.3 + i*2.5], [0.7, 0.7], color=color, lw=2.5)
    ax.text(3.4 + i*2.5, 0.7, label, fontsize=7, color=color, va='center', fontfamily='monospace')

plt.tight_layout()
plt.savefig('/Users/bytedance/allProject/TeamAgents/teamAgents/agent-bus/docs/images/architecture.png',
            dpi=200, bbox_inches='tight', facecolor='#0d1117', edgecolor='none')
plt.close()
print("architecture.png generated")
