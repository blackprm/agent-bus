"""Generate the interrupt and preemption flow diagram."""
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

fig, ax = plt.subplots(1, 1, figsize=(14, 10))
ax.set_xlim(0, 14)
ax.set_ylim(0, 12)
ax.axis('off')
fig.patch.set_facecolor('#0d1117')

C_TEXT = '#e6edf3'
C_TEXT_DIM = '#8b949e'
C_CYAN = '#58a6ff'
C_ORANGE = '#d18616'
C_GREEN = '#3fb950'
C_RED = '#f85149'
C_PURPLE = '#bc8cff'
C_YELLOW = '#d29922'
C_BG = '#161b22'
C_BORDER = '#30363d'

# Title
ax.text(7, 11.6, 'Interrupt & Preemption Flow', ha='center', fontsize=16,
        color=C_TEXT, fontweight='bold', fontfamily='monospace')
ax.text(7, 11.2, 'Leader cancels task → Sends urgent hotfix → Worker switches',
        ha='center', fontsize=9, color=C_TEXT_DIM, fontfamily='monospace')

# Agent headers
agents = [
    (2.5, 'Leader', 'Claude Code', C_CYAN),
    (7, 'Worker A', 'Codex CLI', C_ORANGE),
    (11.5, 'Worker B', 'Gemini CLI', C_GREEN),
]
for x, role, name, color in agents:
    box = FancyBboxPatch((x-1.3, 10.3), 2.6, 0.7, boxstyle="round,pad=0.08",
                          facecolor=C_BG, edgecolor=color, linewidth=2)
    ax.add_patch(box)
    ax.text(x, 10.75, name, ha='center', fontsize=10, color=C_TEXT,
            fontweight='bold', fontfamily='monospace')
    ax.text(x, 10.45, role, ha='center', fontsize=8, color=color, fontfamily='monospace')
    ax.plot([x, x], [10.3, 0.5], color=C_BORDER, lw=1, linestyle='--')

def arrow(fx, fy, tx, ty, label, color, label_offset=0.15):
    dx = 0.15 if tx > fx else -0.15
    ax.annotate('', xy=(tx - dx, ty), xytext=(fx + dx, fy),
                arrowprops=dict(arrowstyle='->', color=color, lw=1.5))
    mid = (fx + tx) / 2
    ax.text(mid, (fy + ty)/2 + label_offset, label, ha='center', fontsize=8,
            color=color, fontfamily='monospace')

def note(x, y, text, color=C_TEXT_DIM, align='center'):
    ax.text(x, y, text, ha=align, fontsize=8, color=color,
            fontfamily='monospace', style='italic')

# Phase 1: Normal task
note(7, 9.8, '-- Phase 1: Normal Task --', C_PURPLE)
arrow(2.5, 9.4, 7, 9.4, 'bus_send(task1, pri=5)', C_CYAN)

# Worker A executing
rect = plt.Rectangle((6.92, 7.4), 0.16, 2, facecolor=C_ORANGE, alpha=0.3,
                      edgecolor=C_ORANGE, lw=1)
ax.add_patch(rect)
note(8, 8.4, '[>>]  Executing task1...', C_ORANGE, 'left')

# Phase 2: Emergency
note(2.5, 7.8, '[!!] Critical bug\n    discovered!', C_RED, 'center')

note(7, 7.1, '-- Phase 2: Interrupt --', C_RED)

# Send INT
arrow(2.5, 6.7, 7, 6.7, 'bus_interrupt(INT)', C_RED)
note(4.75, 6.4, '"Requirements changed"', C_RED)

# Send high priority task
arrow(2.5, 5.9, 7, 5.9, 'bus_send(hotfix, pri=9)', C_YELLOW)

# Worker polls and sees interrupt
arrow(7, 5.3, 7, 5.3, '', C_ORANGE)  # self
note(8, 5.3, 'bus_poll() → receives INT', C_ORANGE, 'left')
note(8, 5.0, 'bus_report(task1, exitCode=130)', C_ORANGE, 'left')

# Worker starts hotfix
note(7, 4.5, '-- Phase 3: Hotfix --', C_YELLOW)
rect2 = plt.Rectangle((6.92, 3.2), 0.16, 1.2, facecolor=C_YELLOW, alpha=0.3,
                       edgecolor=C_YELLOW, lw=1)
ax.add_patch(rect2)
note(8, 3.8, '[FIX] Executing hotfix...', C_YELLOW, 'left')

# Meanwhile, leader reassigns task1 to Worker B
arrow(2.5, 4.0, 11.5, 4.0, 'bus_send(task1 → Worker B)', C_GREEN)
rect3 = plt.Rectangle((11.42, 2.2), 0.16, 1.8, facecolor=C_GREEN, alpha=0.3,
                       edgecolor=C_GREEN, lw=1)
ax.add_patch(rect3)
note(12, 3.0, '[>>]  Executing\n     task1...', C_GREEN, 'left')

# Phase 4: Completion
note(7, 2.6, '-- Phase 4: Complete --', C_GREEN)

arrow(7, 2.0, 2.5, 2.0, 'report(hotfix [OK])', C_YELLOW)
arrow(11.5, 1.4, 2.5, 1.4, 'report(task1 [OK])', C_GREEN)

# Final note
note(7, 0.7, '[OK] Both tasks completed — hotfix prioritized, task1 reassigned', C_GREEN)

plt.tight_layout()
plt.savefig('/Users/bytedance/allProject/TeamAgents/teamAgents/agent-bus/docs/images/flow-interrupt.png',
            dpi=200, bbox_inches='tight', facecolor='#0d1117', edgecolor='none')
plt.close()
print("flow-interrupt.png generated")
