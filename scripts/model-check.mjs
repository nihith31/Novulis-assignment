// Usage: node --env-file=.env scripts/model-check.mjs [model ...]
// Checks that each NVIDIA NIM model answers and can call a tool.
const models = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [process.env.NVIDIA_MODEL, 'nvidia/nemotron-3-ultra-550b-a55b'];

const tools = [{ type: 'function', function: {
  name: 'get_measurement',
  description: 'Read a squat measurement for one repetition',
  parameters: { type: 'object', properties: { rep: { type: 'integer' } }, required: ['rep'] },
} }];

for (const model of models) {
  const t = Date.now();
  try {
    const res = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, tools, max_tokens: 600, temperature: 0,
        messages: [{ role: 'user', content: 'Use the tool to read the measurement for rep 1.' }] }),
      signal: AbortSignal.timeout(90_000),
    });
    const body = await res.text();
    const secs = ((Date.now() - t) / 1000).toFixed(1);
    if (!res.ok) { console.log(model, res.status, secs + 's', body.slice(0, 300)); continue; }
    const j = JSON.parse(body);
    console.log(model, res.status, secs + 's', JSON.stringify(j.choices[0].message.tool_calls ?? j.choices[0].message.content), JSON.stringify(j.usage));
  } catch (e) { console.log(model, 'FAILED', e.message); }
}
