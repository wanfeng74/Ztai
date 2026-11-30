import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { qqbotMixin, qqBgMixin } from '../ui/src/res/qqbot.js';

const failures = [];
let passed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('ok - ' + name);
  } catch (error) {
    failures.push({ name, error });
    console.error('not ok - ' + name + '\n  ' + (error && error.stack || error));
  }
}

function makeContext(overrides = {}) {
  const ctx = Object.assign(qqbotMixin.data(), {
    currentChat: { type: 'group', id: '123', name: '测试群' },
    selfId: '42',
    selfNick: '我',
    messageStore: { group_123: [] },
    messages: [],
    wsConnected: true,
    backgroundMode: false,
    _isDirectConnection: true,
    $qqDbase: null,
    dbInitialized: false,
    sentFrames: [],
    toasts: [],
    ws: {
      send(frame) { ctx.sentFrames.push(JSON.parse(frame)); },
    },
    toast(message) { ctx.toasts.push(String(message)); },
    touchChat() {},
    clearUnread() {},
    scrollToBottom() {},
  }, qqbotMixin.methods, overrides);
  ctx.messages = ctx.messageStore.group_123;
  return ctx;
}

function cleanup(ctx) {
  if (ctx && typeof ctx._qqSchedStop === 'function') ctx._qqSchedStop();
  delete globalThis.$falcon;
}

await test('wsSend reports disconnected, native failure, and success', () => {
  const ctx = makeContext();
  ctx.wsConnected = false;
  assert.equal(ctx.wsSend({ action: 'x' }), false);
  ctx.wsConnected = true;
  ctx.ws.send = () => { throw new Error('native send failed'); };
  assert.equal(ctx.wsSend({ action: 'x' }), false);
  ctx.ws.send = (frame) => ctx.sentFrames.push(JSON.parse(frame));
  assert.equal(ctx.wsSend({ action: 'x' }), true);
  assert.equal(ctx.sentFrames.length, 1);
  cleanup(ctx);
});

await test('offline send keeps a visible failed message instead of disappearing', () => {
  const ctx = makeContext({ wsConnected: false, ws: null });
  const echo = ctx.doSend('不能丢的文字');
  assert.ok(echo);
  assert.equal(ctx.messages.length, 1);
  assert.equal(ctx.messages[0].text, '不能丢的文字');
  assert.equal(ctx.messages[0].sendStatus, 'failed');
  assert.match(ctx.messages[0].sendError, /未连接/);
  assert.equal(Object.keys(ctx.pendingOutgoingByEcho).length, 0);
  assert.ok(ctx.toasts.length > 0);
  cleanup(ctx);
});

await test('native send exception marks the optimistic message failed', () => {
  const ctx = makeContext({
    ws: { send() { throw new Error('broken socket'); } },
  });
  const echo = ctx.doSend('hello');
  assert.ok(echo);
  assert.equal(ctx.messages[0].sendStatus, 'failed');
  assert.match(ctx.messages[0].sendError, /发送失败/);
  cleanup(ctx);
});

await test('successful ack settles the message and timeout task', () => {
  const ctx = makeContext();
  const echo = ctx.doSend('hello');
  assert.equal(ctx.messages[0].sendStatus, 'sending');
  assert.ok(ctx._qqSched.tasks.sendTimeout);
  ctx.handleSendAck({ echo, status: 'ok', retcode: 0, data: { message_id: 998 } });
  assert.equal(ctx.messages[0].sendStatus, 'sent');
  assert.equal(ctx.messages[0].msgId, '998');
  assert.equal(ctx.pendingOutgoingByEcho[echo], undefined);
  assert.equal(ctx._qqSched.tasks.sendTimeout, undefined);
  cleanup(ctx);
});

await test('missing ack times out instead of staying sending forever', () => {
  const ctx = makeContext();
  const echo = ctx.doSend('hello');
  ctx.pendingOutgoingByEcho[echo].deadline = Date.now() - 1;
  ctx._checkOutgoingTimeouts();
  assert.equal(ctx.messages[0].sendStatus, 'failed');
  assert.match(ctx.messages[0].sendError, /超时/);
  assert.equal(ctx.pendingOutgoingByEcho[echo], undefined);
  cleanup(ctx);
});

await test('socket close settles all in-flight messages as failed', () => {
  const ctx = makeContext({ wsManualStop: true });
  ctx.doSend('first');
  ctx.doSend('second');
  assert.equal(Object.keys(ctx.pendingOutgoingByEcho).length, 2);
  ctx.handleWSEvent({ type: 'close', code: 1006 });
  assert.deepEqual(ctx.messages.map((m) => m.sendStatus), ['failed', 'failed']);
  assert.equal(Object.keys(ctx.pendingOutgoingByEcho).length, 0);
  cleanup(ctx);
});

await test('retry reuses the failed bubble and never duplicates it', () => {
  const ctx = makeContext({ wsConnected: false, ws: null });
  const firstEcho = ctx.doSend('retry me');
  const message = ctx.messages[0];
  assert.equal(message.sendStatus, 'failed');
  ctx.wsConnected = true;
  ctx.ws = { send(frame) { ctx.sentFrames.push(JSON.parse(frame)); } };
  const echo = ctx.retrySendMessage(message);
  assert.ok(echo);
  assert.equal(ctx.messages.length, 1);
  assert.equal(ctx.messages[0], message);
  assert.equal(message.sendStatus, 'sending');
  assert.equal(ctx.sentFrames.length, 1);
  assert.equal(ctx.sentFrames[0].params.message, 'retry me');
  ctx.handleSendAck({ echo: firstEcho, status: 'ok', retcode: 0, data: { message_id: 999 } });
  assert.equal(message.sendStatus, 'sending');
  assert.equal(message.msgId, null);
  ctx.handleSendAck({ echo, status: 'ok', retcode: 0, data: { message_id: 1001 } });
  assert.equal(message.sendStatus, 'sent');
  cleanup(ctx);
});

await test('background send returns a result and accepts forwarded ack', () => {
  const commands = [];
  globalThis.$falcon = {
    trigger(name, payload) { commands.push({ name, payload }); },
  };
  const ctx = makeContext({
    backgroundMode: true,
    _isDirectConnection: false,
    ws: null,
  });
  const echo = ctx.doSend('from background');
  assert.ok(echo);
  assert.equal(commands[0].payload.action, 'ws_send');
  assert.equal(ctx.messages[0].sendStatus, 'sending');
  ctx._handleBgPush({
    type: 'send_ack',
    packet: { echo, status: 'ok', retcode: 0, data: { message_id: 77 } },
  });
  assert.equal(ctx.messages[0].sendStatus, 'sent');
  assert.equal(ctx.messages[0].msgId, '77');
  cleanup(ctx);
});

await test('background engine immediately rejects a send while offline', () => {
  const events = [];
  globalThis.$falcon = {
    trigger(name, payload) { events.push({ name, payload }); },
  };
  const ctx = Object.assign(qqBgMixin.data(), qqBgMixin.methods, {
    qqBgWs: null,
    qqBgConnected: false,
    _qqFgActive: true,
  });
  ctx.handleQQBgCommand({
    data: {
      action: 'ws_send',
      data: { action: 'send_group_msg', params: {}, echo: 'send_9' },
    },
  });
  assert.equal(events.length, 1);
  assert.equal(events[0].name, 'qqbot_bg_msg');
  assert.equal(events[0].payload.type, 'send_ack');
  assert.equal(events[0].payload.packet.echo, 'send_9');
  assert.equal(events[0].payload.packet.status, 'failed');
  cleanup(ctx);
});

await test('scheduler stops cleanly and one bad task does not kill the chain', async () => {
  const ctx = makeContext();
  let goodRuns = 0;
  ctx._qqSchedAdd('bad', 16, () => { throw new Error('expected test error'); });
  ctx._qqSchedAdd('good', 16, () => { goodRuns += 1; });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(goodRuns > 0);
  ctx._qqSchedStop();
  const stoppedRuns = goodRuns;
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(goodRuns, stoppedRuns);
  assert.equal(ctx._qqSched.timer, null);
  cleanup(ctx);
});

await test('group avatars use the small decode size', () => {
  const ctx = makeContext();
  assert.match(ctx.getAvatarUrl('group', '123'), /\/140\/$/);
  assert.match(ctx.getAvatarUrl('private', '123'), /s=140$/);
  const bg = Object.assign(qqBgMixin.data(), qqBgMixin.methods);
  assert.match(bg.getQQAvatarUrl('group', '123'), /\/140\/$/);
  assert.match(bg.getQQAvatarUrl('private', '123'), /s=140$/);
  cleanup(ctx);
});

await test('QQ template exposes sending, failure, and retry feedback', async () => {
  const source = await readFile(new URL('../ui/src/pages/apps/qqbot.vue', import.meta.url), 'utf8');
  assert.match(source, /m\.sendStatus === 'sending'/);
  assert.match(source, /m\.sendStatus === 'failed'/);
  assert.match(source, /retrySendMessage\(m\)/);
  cleanup();
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exitCode = 1;
