#!/usr/bin/env node
/**
 * SSE Push Test
 *
 * This script demonstrates the SSE event push functionality:
 * 1. Registers a worker agent
 * 2. Subscribes to SSE event stream
 * 3. Leader sends a task
 * 4. Worker receives real-time notification via SSE
 */

import EventSource from 'eventsource';

const DAEMON_URL = 'http://localhost:9800';

// Helper function to call MCP tools via HTTP
async function callTool(toolName, params) {
  const response = await fetch(`${DAEMON_URL}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/call',
      params: {
        name: toolName,
        arguments: params
      }
    })
  });

  const data = await response.text();

  // Parse SSE response
  const lines = data.split('\n');
  for (const line of lines) {
    if (line.startsWith('data: ')) {
      const jsonData = JSON.parse(line.substring(6));
      if (jsonData.result?.content?.[0]?.text) {
        return JSON.parse(jsonData.result.content[0].text);
      }
    }
  }
  throw new Error('Failed to parse response');
}

async function main() {
  console.log('🚀 SSE Push Test Starting...\n');

  // Step 1: Register Leader
  console.log('1️⃣  Registering Leader Agent...');
  const leader = await callTool('bus_register', {
    name: 'test-leader',
    role: 'leader',
    capabilities: ['planning']
  });
  console.log(`   ✅ Leader registered: ${leader.agentId}\n`);

  // Step 2: Register Worker
  console.log('2️⃣  Registering Worker Agent...');
  const worker = await callTool('bus_register', {
    name: 'test-worker',
    role: 'worker',
    capabilities: ['execution']
  });
  console.log(`   ✅ Worker registered: ${worker.agentId}\n`);

  // Step 3: Subscribe to Worker's SSE stream
  console.log('3️⃣  Subscribing to Worker SSE stream...');
  const eventSource = new EventSource(`${DAEMON_URL}/events/${worker.agentId}`);

  let taskReceived = false;

  eventSource.onopen = () => {
    console.log('   ✅ SSE connection established\n');
  };

  eventSource.onmessage = (event) => {
    const data = JSON.parse(event.data);

    switch (data.type) {
      case 'connected':
        console.log(`   📡 Connected to event stream`);
        break;

      case 'pending_summary':
        console.log(`   📋 Pending summary:`, data.data);
        break;

      case 'message_queued':
        console.log(`\n🎉 SUCCESS! Worker received task notification via SSE!`);
        console.log(`   📨 Task: ${data.data.msgId}`);
        console.log(`   👤 From: ${data.data.from}`);
        console.log(`   📍 To: ${data.data.to}`);
        taskReceived = true;
        cleanup();
        break;

      case 'message_completed':
        console.log(`   ✅ Task completed: ${data.data.msgId}`);
        break;

      default:
        console.log(`   📬 Event: ${data.type}`, data.data);
    }
  };

  eventSource.onerror = (error) => {
    console.error('   ❌ SSE error:', error);
    cleanup();
  };

  // Wait for SSE connection to be ready
  await new Promise(resolve => setTimeout(resolve, 1000));

  // Step 4: Leader sends task
  console.log('4️⃣  Leader sending task to Worker...');
  const sendResult = await callTool('bus_send', {
    from: leader.agentId,
    to: worker.agentId,
    action: 'test-task',
    body: 'This is a test task to verify SSE push',
    priority: 5
  });
  console.log(`   ✅ Task sent: ${sendResult.msgId}`);

  // Check piggybacking
  if (sendResult._bus) {
    console.log(`   💡 Response Piggybacking working!`);
    console.log(`      Sender has ${sendResult._bus.pending_tasks} pending tasks`);
  }

  // Step 5: Wait for SSE notification
  console.log('\n⏳ Waiting for SSE notification (should be immediate)...\n');

  // Cleanup function
  function cleanup() {
    setTimeout(() => {
      eventSource.close();
      console.log('\n🧹 Cleanup complete');

      if (taskReceived) {
        console.log('\n✅ TEST PASSED: SSE push is working correctly!\n');
        process.exit(0);
      } else {
        console.log('\n❌ TEST FAILED: No SSE notification received\n');
        process.exit(1);
      }
    }, 1000);
  }

  // Timeout after 10 seconds
  setTimeout(() => {
    if (!taskReceived) {
      console.log('\n❌ TIMEOUT: No SSE notification received within 10 seconds\n');
      cleanup();
    }
  }, 10000);
}

// Run test
main().catch(error => {
  console.error('❌ Test failed:', error);
  process.exit(1);
});
