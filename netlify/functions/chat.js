const crypto = require('crypto');

// Grenzen zodat niemand ongemerkt veel kosten kan maken.
const MAX_BERICHTEN = 20;        // alleen de laatste 20 berichten gaan mee
const MAX_TEKENS_PER_BERICHT = 8000;
const MAX_TOKENS_ANTWOORD = 2000;

function json(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

function fout(statusCode, message) {
  return json(statusCode, { error: { message } });
}

// Vergelijkt twee teksten zonder dat de tijdsduur iets verraadt.
function gelijk(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') {
    return fout(405, 'Method not allowed');
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  const appToken = process.env.APP_TOKEN;
  if (!apiKey || !appToken) {
    return fout(500, 'Server mist ANTHROPIC_API_KEY of APP_TOKEN. Zet beide als environment variable in Netlify (Site settings → Environment variables).');
  }

  // Alleen wie de toegangscode kent, mag de chat gebruiken.
  const headers = event.headers || {};
  const meegestuurd = headers['x-nexus-token'] || headers['X-Nexus-Token'] || '';
  if (!meegestuurd || !gelijk(meegestuurd, appToken)) {
    return fout(401, 'Onjuiste of ontbrekende toegangscode.');
  }

  let messages;
  try {
    messages = JSON.parse(event.body || '{}').messages;
  } catch (e) {
    return fout(400, 'Ongeldige aanvraag');
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    return fout(400, 'Geen berichten meegestuurd.');
  }

  messages = messages.slice(-MAX_BERICHTEN);
  // De API wil dat het gesprek met een gebruikersbericht begint.
  while (messages.length && messages[0] && messages[0].role !== 'user') messages.shift();

  const geldig = messages.length > 0 && messages.every(m =>
    m && (m.role === 'user' || m.role === 'assistant') &&
    typeof m.content === 'string' && m.content.length > 0 &&
    m.content.length <= MAX_TEKENS_PER_BERICHT
  );
  if (!geldig) {
    return fout(400, `Ongeldige berichten (alleen tekst, hoogstens ${MAX_TEKENS_PER_BERICHT} tekens per bericht).`);
  }

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6',
        max_tokens: MAX_TOKENS_ANTWOORD,
        messages: messages.map(m => ({ role: m.role, content: m.content }))
      })
    });
    const data = await res.json();
    return json(res.status, data);
  } catch (err) {
    return fout(502, 'Kon Claude niet bereiken. Probeer het later opnieuw.');
  }
};
