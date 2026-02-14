"""Generate the interrupt signals reference diagram."""
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

fig, ax = plt.subplots(1, 1, figsize=(12, 5))
ax.set_xlim(0, 12)
ax.set_ylim(0, 5)
ax.axis('off')
fig.patch.set_facecolor('#0d1117')

C_TEXT = '#e6edf3'
C_TEXT_DIM = '#8b949e'
C_RED = '#f85149'
C_YELLOW = '#d29922'
C_GREEN = '#3fb950'
C_PURPLE = '#bc8cff'
C_CYAN = '#58a6ff'
C_BG = '#161b22'

ax.text(6, 4.7, 'Interrupt Signal Reference', ha='center', fontsize=14,
        color=C_TEXT, fontweight='bold', fontfamily='monospace')

signals = [
    ('INT', '[X]', C_RED, 'Cancel Task', 'Stop immediately, report exitCode=130', 'Leader → Worker'),
    ('SUSPEND', '[||]', C_YELLOW, 'Pause Execution', 'Save state, wait for RESUME', 'Leader → Worker'),
    ('RESUME', '[>]', C_GREEN, 'Resume Execution', 'Continue paused work', 'Leader → Worker'),
    ('PREEMPT', '[CTRL]', C_PURPLE, 'Priority Override', 'Switch to higher priority task', 'Leader → Worker'),
    ('TRAP', '[!]', C_CYAN, 'Error Report', 'Unresolvable error, notify leader', 'Worker → Leader'),
]

for i, (name, icon, color, title, desc, direction) in enumerate(signals):
    y = 3.8 - i * 0.8
    # Signal badge
    badge = FancyBboxPatch((0.3, y - 0.25), 1.8, 0.5, boxstyle="round,pad=0.05",
                            facecolor=C_BG, edgecolor=color, linewidth=1.5)
    ax.add_patch(badge)
    ax.text(1.2, y, f'{icon} {name}', ha='center', fontsize=10, color=color,
            fontweight='bold', fontfamily='monospace')

    # Title
    ax.text(2.5, y + 0.05, title, fontsize=10, color=C_TEXT,
            fontweight='bold', fontfamily='monospace')

    # Description
    ax.text(2.5, y - 0.2, desc, fontsize=8, color=C_TEXT_DIM, fontfamily='monospace')

    # Direction
    dir_color = C_RED if 'Leader → Worker' in direction else C_CYAN
    ax.text(10.5, y, direction, ha='center', fontsize=8, color=dir_color,
            fontfamily='monospace',
            bbox=dict(facecolor=C_BG, edgecolor=dir_color, boxstyle='round,pad=0.15', lw=0.8))

plt.tight_layout()
plt.savefig('/Users/bytedance/allProject/TeamAgents/teamAgents/agent-bus/docs/images/signals.png',
            dpi=200, bbox_inches='tight', facecolor='#0d1117', edgecolor='none')
plt.close()
print("signals.png generated")
