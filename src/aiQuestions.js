// aiQuestions.js
// Generates adaptive quiz questions with a LOCAL model (Ollama + Gemma).
// Free, nothing leaves your laptop. Ollama must be running: `ollama serve`
// (the desktop app starts it automatically) and the model must be pulled.

const OLLAMA_URL = 'http://localhost:11434/api/chat';
const MODEL = 'gemma3:4b'; // <- change to whichever Gemma model you pulled (`ollama list`)
const ROLES = ['RE', 'CM', 'Design', 'UX', 'Test'];
const TIMEOUT_MS = 30000;

const ROLE_HELP = `RE = Requirements Engineer (gathers/writes requirements, documentation)
CM = Configuration Manager (tools, files, versions, project structure)
Design = System Designer (architecture, how components fit together)
UX = UX Designer (interfaces, usability, visual design)
Test = QA Tester (testing, bugs, edge cases, attention to detail)`;

// JSON schema -> Ollama forces the model to answer in exactly this shape.
const schema = {
  type: 'object',
  properties: {
    text: { type: 'string' },
    options: {
      type: 'array',
      minItems: 4,
      maxItems: 5,
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, role: { type: 'string', enum: ROLES } },
        required: ['text', 'role'],
      },
    },
  },
  required: ['text', 'options'],
};

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Never trust model output: check shape, roles, duplicates.
const validate = (q, asked) => {
  if (!q || typeof q.text !== 'string' || !Array.isArray(q.options)) return null;
  const text = q.text.trim();
  if (text.length < 15 || text.length > 220) return null;
  if (asked.some((t) => t.trim().toLowerCase() === text.toLowerCase())) return null;
  // Reject "who should do this?" style questions and anything naming job titles
  if (/\bwho\b|which (team )?member|assign/i.test(text)) return null;
  const TITLES = /designer|engineer|tester|manager|developer|\bUX\b|\bQA\b/i;
  if (TITLES.test(text) || q.options.some((o) => TITLES.test(o.text || ''))) return null;
  if (q.options.length < 4 || q.options.length > 5) return null;
  const seen = new Set();
  for (const o of q.options) {
    if (!o || typeof o.text !== 'string' || !ROLES.includes(o.role)) return null;
    if (o.text.trim().length < 3 || o.text.length > 140) return null;
    if (seen.has(o.role)) return null; // one option per role
    seen.add(o.role);
  }
  return { text, options: q.options.map((o) => ({ text: o.text.trim(), role: o.role })) };
};

const callModel = async (scores, history, asked) => {
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]).map(([r, s]) => `${r}: ${s}`).join(', ');
  const system = `You write questions for a self-assessment quiz that finds which software-team role a STUDENT personally fits best.
${ROLE_HELP}

The quiz asks the student about THEMSELVES: what they enjoy, what they are good at, how they naturally work, and what they would do. Examples of the right style:
- "When you start a new project, what do you do first?"
- "Which part of a group assignment do you enjoy most?"
- "What kind of task makes you lose track of time?"
- "Your teammates ask for help. What do you usually end up doing?"

Write ONE new multiple-choice question as JSON. Rules:
- Address the student directly ("you"). Max 20 words.
- NEVER ask who on a team should handle something. NEVER describe a problem and ask who would fix it. NEVER ask the student to pick a job title.
- Do NOT write role names or job titles (designer, engineer, tester, manager, developer, UX, QA) in the question or options.
- 4 or 5 options, each describing an activity or personal trait, under 15 words, each matching a different role (never repeat a role).
- Options must sound equally appealing; do not hint which is "best".
- Focus on separating the student's current top 2-3 roles.
- Do not repeat or rephrase any question already asked.`;
  const user = `Current scores (higher = stronger fit): ${ranked}
Answers so far: ${JSON.stringify(history)}
Questions already asked (do not repeat): ${JSON.stringify(asked)}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(OLLAMA_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: MODEL,
        stream: false,
        format: schema,
        options: { temperature: 0.9 },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const data = await res.json();
    return JSON.parse(data.message.content);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Returns a question in the same shape RoleMatch.js already uses,
 * or null if the model is unavailable / output is invalid (caller falls back).
 */
export async function generateQuestion({ scores, history, asked }) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const valid = validate(await callModel(scores, history, asked), asked);
      if (valid) {
        return {
          text: valid.text,
          type: 'single',
          weight: 2.0,
          ai: true,
          options: shuffle(valid.options).map((o) => ({
            text: o.text,
            points: { [o.role]: 2 },
            roleKey: o.role,
          })),
        };
      }
    } catch (err) {
      console.warn('AI question attempt failed:', err.message);
    }
  }
  return null;
}
