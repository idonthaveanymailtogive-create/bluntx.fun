/* Telegram sendMessage. The token and chat id come from the caller (Worker secrets). */

const GAP_MS = 1100;

export function safeError(error, secret) {
  let message = error && error.message ? String(error.message) : 'unknown';
  if (secret) message = message.split(secret).join('(secret)');
  return message.slice(0, 300);
}

export async function sendAlerts({ env, alerts, fetchFn, sleep }) {
  const sent = [];
  if (!alerts || !alerts.length) return { sent: sent, failed: 0 };
  const token = env && env.TELEGRAM_BOT_TOKEN;
  const chatId = env && env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.error('watchtower: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not set, so no message was sent');
    return { sent: sent, failed: alerts.length };
  }
  let failed = 0;
  for (let i = 0; i < alerts.length; i++) {
    if (i > 0 && sleep) await sleep(GAP_MS);
    try {
      await sendOne(token, chatId, alerts[i].text, fetchFn);
      sent.push(alerts[i]);
    } catch (e) {
      failed++;
      console.error('watchtower: telegram send failed: ' + safeError(e, token));
    }
  }
  return { sent: sent, failed: failed };
}

async function sendOne(token, chatId, text, fetchFn) {
  const url = 'https://api.telegram.org/bot' + token + '/sendMessage';
  let host = '';
  try { host = new URL(url).host; } catch (e) { throw new Error('bad telegram url'); }
  if (host !== 'api.telegram.org') throw new Error('blocked host');
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'BluntX-Watchtower' },
    body: JSON.stringify({
      chat_id: chatId,
      text: String(text || '').slice(0, 4000),
      disable_web_page_preview: true
    })
  });
  if (!res || !res.ok) throw new Error('telegram HTTP ' + ((res && res.status) || 'error'));
}
