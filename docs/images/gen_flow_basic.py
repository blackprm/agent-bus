"""Generate the basic collaboration flow sequence diagram."""
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from matplotlib.patches import FancyBboxPatch

fig, ax = plt.subplots(1, 1, figsize=(12, 10))
ax.set_xlim(0, 12)
ax.set_ylim(0, 12)
ax.axis('off')
fig.patch.set_facecolor('#0d1117')

C_TEXT = '#e6edf3'
C_TEXT_DIM = '#8b949e'
C_CYAN = '#58a6ff'
C_ORANGE = '#d18616'
C_GREEN = '#3fb950'
C_PURPLE = '#bc8cff'
C_BG = '#161b22'
C_BORDER = '#30363d'

# Title
ax.text(6, 11.6, 'Basic Collaboration Flow', ha='center', fontsize=16,
        color=C_TEXT, fontweight='bold', fontfamily='monospace')
ax.text(6, 11.2, 'Leader delegates task → Worker executes → Reports back',
        ha='center', fontsize=9, color=C_TEXT_DIM, fontfamily='monospace')

# Agent headers
for x, name, role, color in [(3, 'Claude Code', 'Leader', C_CYAN), (9, 'Codex CLI', 'Worker', C_ORANGE)]:
    box = FancyBboxPatch((x-1.3, 10.3), 2.6, 0.7, boxstyle="round,pad=0.08",
                          facecolor=C_BG, edgecolor=color, linewidth=2)
    ax.add_patch(box)
    ax.text(x, 10.75, name, ha='center', fontsize=11, color=C_TEXT,
            fontweight='bold', fontfamily='monospace')
    ax.text(x, 10.45, role, ha='center', fontsize=8, color=color, fontfamily='monospace')

# Lifelines
ax.plot([3, 3], [10.3, 0.8], color=C_BORDER, lw=1, linestyle='--')
ax.plot([9, 9], [10.3, 0.8], color=C_BORDER, lw=1, linestyle='--')

# Bus column
ax.text(6, 10.75, 'AgentBus', ha='center', fontsize=10, color=C_GREEN,
        fontweight='bold', fontfamily='monospace')
ax.plot([6, 6], [10.3, 0.8], color=C_GREEN, lw=1, linestyle=':')

steps = [
    # (y, from_x, to_x, label, color, note_x, note)
    (9.6, 3, 6, 'bus_register(leader)', C_CYAN, None, None),
    (9.0, 9, 6, 'bus_register(worker)', C_ORANGE, None, None),
    (8.4, 3, 6, 'bus_discover("code-gen")', C_CYAN, 3, '← [codex-0]'),
    (7.6, 3, 6, 'bus_send(to: codex-0)', C_CYAN, None, None),
    (7.1, None, None, None, None, 6, '[DATA] task queued, priority=5'),
    (6.5, 9, 6, 'bus_poll(codex-0)', C_ORANGE, None, None),
    (6.0, None, None, None, None, 9, '[>>] receives task'),
    (5.4, None, None, None, None, 9.5, '[>>]  Executing task...'),
    (4.6, 9, 6, 'bus_progress(50%, "coding...")', C_ORANGE, None, None),
    (3.8, None, None, None, None, 9.5, '[>>]  Continue working...'),
    (3.0, 9, 6, 'bus_report(result, exitCode=0)', C_GREEN, None, None),
    (2.4, None, None, None, None, 6, '[OK] task completed'),
    (1.8, 3, 6, 'getMessage(msgId)', C_CYAN, 3, '← status: completed'),
]

for y, fx, tx, label, color, nx, note in steps:
    if fx is not None and tx is not None:
        # Arrow
        dx = 0.15 if tx > fx else -0.15
        ax.annotate('', xy=(tx - dx, y), xytext=(fx + dx, y),
                    arrowprops=dict(arrowstyle='->', color=color, lw=1.5))
        # Label on arrow
        mid = (fx + tx) / 2
        offset = 0.15
        ax.text(mid, y + offset, label, ha='center', fontsize=8, color=color,
                fontfamily='monospace')
    if nx is not None and note is not None:
        align = 'left' if nx > 6 else ('right' if nx < 6 else 'center')
        ax.text(nx, y, note, ha=align, fontsize=8, color=C_TEXT_DIM,
                fontfamily='monospace', style='italic')

# Step numbers
step_nums = [(9.6, '(1)'), (9.0, '(2)'), (8.4, '(3)'), (7.6, '(4)'), (6.5, '(5)'),
             (4.6, '(6)'), (3.0, '(7)'), (1.8, '(8)')]
for y, num in step_nums:
    ax.text(0.5, y, num, ha='center', fontsize=11, color=C_PURPLE, fontfamily='monospace')

# Activity bars
for y_start, y_end, x, color in [
    (5.4, 3.8, 9, C_ORANGE),  # Worker executing
]:
    rect = plt.Rectangle((x - 0.08, y_end), 0.16, y_start - y_end,
                          facecolor=color, alpha=0.3, edgecolor=color, lw=1)
    ax.add_patch(rect)

plt.tight_layout()
plt.savefig('/Users/bytedance/allProject/TeamAgents/teamAgents/agent-bus/docs/images/flow-basic.png',
            dpi=200, bbox_inches='tight', facecolor='#0d1117', edgecolor='none')
plt.close()
print("flow-basic.png generated")
