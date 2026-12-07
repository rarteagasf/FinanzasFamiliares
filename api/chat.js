// Serverless function proxy para Vercel (/api/chat)
// Proporciona acceso universal y seguro a los motores de IA sin exponer claves en el cliente.
import { timingSafeEqual } from 'node:crypto';

function isOriginAllowed(origin, host) {
  if (!origin) return false;
  if (host && (origin === `https://${host}` || origin === `http://${host}`)) {
    return true;
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return true;
  }
  const extraAllowed = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  return extraAllowed.includes(origin);
}

function isValidToken(provided, expected) {
  if (!expected) return true;
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(String(provided || ''), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

export default async function handler(req, res) {
  const origin = req.headers?.origin;
  const host = req.headers?.host;
  const fetchSite = req.headers?.['sec-fetch-site'];
  const originAllowed = isOriginAllowed(origin, host);

  res.setHeader('Vary', 'Origin, Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-family-token');

  if (originAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }

  if (req.method === 'OPTIONS') {
    if (origin && !originAllowed) {
      return res.status(403).json({ error: 'Origen no permitido.' });
    }
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido. Solo se acepta POST.' });
  }

  if ((origin && !originAllowed) || fetchSite === 'cross-site') {
    return res.status(403).json({ error: 'Petición bloqueada por política de origen.' });
  }

  const expectedToken = (process.env.FAMILY_TOKEN || process.env.VITE_FAMILY_TOKEN || '').trim();
  if (!isValidToken(req.headers?.['x-family-token'], expectedToken)) {
    return res.status(401).json({ error: 'Token de acceso inválido o ausente.' });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (_parseErr) {
        return res.status(400).json({ error: 'Cuerpo de petición no es JSON válido.' });
      }
    }

    const { messages = [], systemPrompt = '' } = body || {};

    if (!messages.length) {
      return res.status(400).json({ error: 'No se han proporcionado mensajes para el asistente.' });
    }

    // Admite tanto variables seguras del servidor como variables públicas heredadas
    const groqKey = (process.env.GROQ_API_KEY || process.env.VITE_GROQ_API_KEY || '').trim();
    const geminiKey = (process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim();

    if (!groqKey && !geminiKey) {
      return res.status(500).json({
        error: 'No hay ninguna clave API configurada en el servidor (GROQ_API_KEY o GEMINI_API_KEY). Añádela en las variables de entorno de Vercel.'
      });
    }

    let lastError = null;

    // === 1. INTENTO CON GROQ (Motor recomendado: ultrarrápido y estable) ===
    if (groqKey) {
      try {
        const groqResult = await callGroq(groqKey, systemPrompt, messages);
        return res.status(200).json({
          content: groqResult.content,
          provider: 'groq',
          model: groqResult.model,
          fallbackUsed: false
        });
      } catch (err) {
        console.warn('Groq falló, intentando conmutación a Gemini:', err.message);
        lastError = err;
      }
    }

    // === 2. FALLBACK O INTENTO DIRECTO CON GOOGLE GEMINI ===
    if (geminiKey) {
      try {
        const geminiResult = await callGemini(geminiKey, systemPrompt, messages);
        return res.status(200).json({
          content: geminiResult.content,
          provider: 'gemini',
          model: geminiResult.model,
          fallbackUsed: Boolean(groqKey && lastError)
        });
      } catch (err) {
        console.error('Gemini también falló:', err.message);
        lastError = err;
      }
    }

    return res.status(502).json({
      error: `Error al consultar los motores de IA: ${lastError?.message || 'Servidores no disponibles temporalmente'}.`
    });

  } catch (globalErr) {
    console.error('Error no controlado en /api/chat:', globalErr);
    return res.status(500).json({
      error: `Error interno en el servidor proxy de IA: ${globalErr.message}`
    });
  }
}

// Llamada a Groq API
async function callGroq(apiKey, systemPrompt, messages) {
  const formattedMessages = [];
  if (systemPrompt) {
    formattedMessages.push({ role: 'system', content: systemPrompt });
  }

  // Filtrar y formatear historial limpio
  messages.forEach(msg => {
    if (msg.role === 'user' || msg.role === 'assistant') {
      formattedMessages.push({ role: msg.role, content: msg.content });
    }
  });

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: 'openai/gpt-oss-120b',
      messages: formattedMessages,
      temperature: 0.3,
      max_tokens: 2500
    })
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => null);
    throw new Error(errData?.error?.message || `Groq devolvió HTTP ${response.status}`);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('Respuesta vacía recibida del motor Groq');
  }

  return {
    content: text,
    model: 'openai/gpt-oss-120b'
  };
}

// Llamada a Google Gemini API
async function callGemini(apiKey, systemPrompt, messages) {
  const contents = messages
    .filter(msg => msg.role === 'user' || msg.role === 'assistant')
    .map(msg => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }]
    }));

  const payload = {
    contents,
    generationConfig: {
      maxOutputTokens: 8192,
      thinkingConfig: {
        thinkingLevel: 'low'
      }
    }
  };

  if (systemPrompt) {
    payload.systemInstruction = {
      parts: [{ text: systemPrompt }]
    };
  }

  const response = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(payload)
    }
  );

  if (!response.ok) {
    const errData = await response.json().catch(() => null);
    throw new Error(errData?.error?.message || `Google Gemini devolvió HTTP ${response.status}`);
  }

  const data = await response.json();
  const candidate = data?.candidates?.[0];
  const textParts = candidate?.content?.parts
    ?.filter(p => !p.thought && p.text)
    ?.map(p => p.text) || [];

  const text = textParts.join('').trim() || candidate?.content?.parts?.[0]?.text || '';
  if (!text) {
    throw new Error('Respuesta vacía recibida de Google Gemini');
  }

  return {
    content: text,
    model: 'gemini-3.6-flash'
  };
}
