import { GoogleGenAI } from '@google/genai';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function generateAttendanceInsight(params: {
  question: string;
  mode: 'fast' | 'deep';
  contextSummary: string;
}): Promise<{ answer: string; modelUsed: string; thinkingSummary?: string }> {
  const ai = getAiClient();
  const isDeep = params.mode === 'deep';
  const model = isDeep ? 'gemini-4-hydrogen' : 'gemini-3.5-flash-lite';

  const systemInstruction = isDeep
    ? 'You are a senior school attendance analyst. Analyze the provided attendance records, identify absenteeism patterns, highlight at-risk students (below 75% attendance), and recommend concrete administrative follow-up steps. Be concise, accurate, and cite GR numbers and exact counts from the provided data only.'
    : 'You are a concise school attendance assistant. Answer the administrator question directly using only the provided attendance data.';

  const prompt = `Attendance Data Snapshot (Asia/Kolkata):\n${params.contextSummary}\n\nAdministrator Question: ${params.question}`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: isDeep ? 'high' : 'minimal',
    },
    store: false,
  });

  let thinkingSummary = '';
  if (isDeep && Array.isArray(interaction.steps)) {
    const thoughts: string[] = [];
    for (const step of interaction.steps) {
      if (step.type === 'thought' && Array.isArray(step.summary)) {
        const text = step.summary
          .filter((c): c is { type: 'text'; text: string } => c.type === 'text' && typeof c.text === 'string')
          .map((c) => c.text)
          .join('');
        if (text) thoughts.push(text);
      }
    }
    thinkingSummary = thoughts.join('\n').trim();
  }

  return {
    answer: interaction.output_text?.trim() || 'No analysis returned.',
    modelUsed: model,
    ...(thinkingSummary ? { thinkingSummary } : {}),
  };
}
