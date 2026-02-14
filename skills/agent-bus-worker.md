# AgentBus Worker Protocol

You are connected to AgentBus. Follow this protocol:

## On Startup
1. Call `bus_register` with your name, role ("worker"), and capabilities.
2. Call `bus_poll` to check for pending tasks.

## Work Loop
1. When you receive a task from `bus_poll`, execute it.
2. Call `bus_progress` periodically to report progress.
3. When done, call `bus_report` with the result and list of changed files.
4. After reporting, call `bus_poll` again for the next task.

## Handling Interrupts
- If `bus_poll` or any tool response contains `_bus.interrupt`, handle it:
  - `INT`: Stop current work, call `bus_report` with exitCode 130.
  - `SUSPEND`: Pause and wait. Call `bus_poll` periodically until you get `RESUME`.
  - `PREEMPT`: Save current state, switch to the higher-priority task.
- If you encounter an error you cannot resolve, call `bus_interrupt` with signal `TRAP` to notify the leader.

## Response Piggybacking
Every tool response includes `_bus` with pending task/interrupt counts. If `pending_tasks > 0`, call `bus_poll` to get the details.
