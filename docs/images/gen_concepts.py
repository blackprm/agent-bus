"""Generate the core concepts diagram showing the three buses."""
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.patches import FancyBboxPatch

fig, ax = plt.subplots(1, 1, figsize=(14, 6))
ax.set_xlim(0, 14)
ax.set_ylim(0, 6)
ax.axis('off')
fig.patch.set_facecolor('#0d1117')

C_TEXT = '#e6edf3'
C_TEXT_DIM = '#8b949e'
C_BG = '#161b22'
C_ADDR = '#1f6feb'
C_DATA = '#d29922'
C_CTRL = '#bc8cff'
C_GREEN = '#3fb950'

# Title
ax.text(7, 5.6, 'Three-Bus Architecture (Inspired by CPU Bus)', ha='center',
        fontsize=15, color=C_TEXT, fontweight='bold', fontfamily='monospace')

buses = [
    (0.5, 'Address Bus', 'AgentRegistry', C_ADDR, '[ADDR]',
     ['Agent Registration', 'Service Discovery', 'Heartbeat & Status', 'Offline Sweep']),
    (5, 'Data Bus', 'MessageQueue', C_DATA, '[DATA]',
     ['Task Dispatch (priority)', 'Result Collection', 'Progress Tracking', 'TTL Expiration']),
    (9.5, 'Control Bus', 'IRQController', C_CTRL, '[CTRL]',
     ['INT — Cancel', 'SUSPEND / RESUME', 'PREEMPT — Priority', 'TRAP — Error Report']),
]

for x, title, engine, color, icon, items in buses:
    # Main box
    box = FancyBboxPatch((x, 0.5), 4, 4.5, boxstyle="round,pad=0.12",
                          facecolor='#0d1117', edgecolor=color, linewidth=2)
    ax.add_patch(box)

    # Icon + title
    ax.text(x + 2, 4.6, f'{icon}  {title}', ha='center', fontsize=13,
            color=color, fontweight='bold', fontfamily='monospace')

    # Engine name
    engine_box = FancyBboxPatch((x + 0.4, 3.5), 3.2, 0.7, boxstyle="round,pad=0.05",
                                 facecolor=C_BG, edgecolor=color, linewidth=1, alpha=0.8)
    ax.add_patch(engine_box)
    ax.text(x + 2, 3.85, engine, ha='center', fontsize=11, color=C_TEXT,
            fontweight='bold', fontfamily='monospace')

    # Items
    for i, item in enumerate(items):
        y = 2.9 - i * 0.55
        ax.text(x + 0.6, y, '>', fontsize=9, color=color, fontfamily='monospace')
        ax.text(x + 0.9, y, item, fontsize=9, color=C_TEXT_DIM, fontfamily='monospace')

# Connecting line at bottom
ax.plot([2.5, 11.5], [0.3, 0.3], color=C_GREEN, lw=2.5, solid_capstyle='round')
ax.text(7, 0.05, 'BusEngine (EventEmitter) — Unified Orchestration Layer',
        ha='center', fontsize=9, color=C_GREEN, fontweight='bold', fontfamily='monospace')

# Vertical connectors
for x_center in [2.5, 7, 11.5]:
    ax.plot([x_center, x_center], [0.3, 0.5], color=C_GREEN, lw=1.5)

plt.tight_layout()
plt.savefig('/Users/bytedance/allProject/TeamAgents/teamAgents/agent-bus/docs/images/concepts.png',
            dpi=200, bbox_inches='tight', facecolor='#0d1117', edgecolor='none')
plt.close()
print("concepts.png generated")
