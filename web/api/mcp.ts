// The HTTP door: stateless streamable HTTP at /mcp. No session, no login, no cookie, no storage.
import { answerHttp } from '../../mcp/src/create_server.ts';
import { TOOL_NAMES } from '../../mcp/src/tools.ts';

export const MAX_BODY_BYTES = 64 * 1024;
export const TIME_LIMIT_MS = 5_000;
const MAX_ERROR_CHARS = 2_000;

// Every origin may call: the tools are public, read only and take no credential.
const HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': '*, Authorization',
  'access-control-max-age': '86400',
  'cache-control': 'no-store',
};

const failure = (status: number, code: number, message: string, extra: Record<string, string> = {}): Response =>
  Response.json({ jsonrpc: '2.0', error: { code, message }, id: null }, { status, headers: { ...HEADERS, ...extra } });

/** Counts the bytes that arrive. The content-length header can be absent or wrong. */
async function readBody(request: Request): Promise<string | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader?.read()) {
    size += part.value.byteLength;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(part.value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** An error text can carry a path of the host, or one line for each of 10,000 bad values. */
const cleanError = (text: string): string => {
  const short = text.slice(0, MAX_ERROR_CHARS);
  return /file:\/\/|[A-Z]:\\|(?:^|[\s'"`(])\/[\w.@-]+\//.test(short) ? 'The call failed.' : short;
};

interface Answer { error?: { message: string; data?: unknown }; result?: { isError?: boolean; content?: { text?: string }[] } }

async function post(request: Request): Promise<Response> {
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) {
    return failure(415, -32000, 'Content-Type must be application/json.');
  }
  const body = await readBody(request);
  if (body === null) return failure(413, -32000, `The body is over ${MAX_BODY_BYTES} bytes.`);
  let message: { method?: unknown; params?: { name?: unknown } } | null;
  try { message = JSON.parse(body); } catch { return failure(400, -32700, 'The body is not valid JSON.'); }
  if (Array.isArray(message)) return failure(400, -32600, 'Send one JSON-RPC message for each request, not a batch.');

  const response = await answerHttp(request, message);
  const headers = { ...Object.fromEntries(response.headers), ...HEADERS };
  let text = await response.text();
  if (text === '') return new Response(null, { status: response.status, headers });

  const answer = JSON.parse(text) as Answer;
  const failed = answer.error !== undefined || answer.result?.isError === true;
  if (failed) {
    if (answer.error) { answer.error.message = cleanError(answer.error.message); delete answer.error.data; }
    for (const part of answer.result?.content ?? []) if (part.text) part.text = cleanError(part.text);
    text = JSON.stringify(answer);
  }
  if (message?.method === 'tools/call') {
    // The name comes from the caller: only a name of the list goes to the log.
    const name = TOOL_NAMES.find((n) => n === message.params?.name) ?? 'unknown_tool';
    console.log(`${name} ${failed ? 'error' : 'ok'}`);
  }
  return new Response(text, { status: response.status, headers });
}

async function handle(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (request.method !== 'POST') {
    // The specification asks for 405 when a server has no stream (GET) and no session (DELETE).
    return failure(405, -32000, 'This is an MCP server. Connect an MCP client to this address. It accepts POST only.', { allow: 'POST, OPTIONS' });
  }
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<Response>((resolve) => {
    timer = setTimeout(() => resolve(failure(408, -32000, 'The request took too long.')), TIME_LIMIT_MS);
  });
  try {
    return await Promise.race([post(request), late]);
  } catch {
    console.log('door error');
    return failure(500, -32603, 'Internal error.');
  } finally {
    clearTimeout(timer);
  }
}

export default { fetch: handle };
