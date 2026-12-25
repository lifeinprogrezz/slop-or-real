#!/usr/bin/env node
// The same core without MCP: node mcp/src/cli.ts <tool> '<json>' [--text]
import { loadTool, TOOL_NAMES, type ToolName } from './tools.ts';

const args = process.argv.slice(2).filter((a) => a !== '--text');
const [name, json] = args;
const fail = (message: string, code: number): never => { console.error(message); process.exit(code); };

if (!TOOL_NAMES.includes(name as ToolName)) fail(`Usage: node mcp/src/cli.ts <tool> '<json>' [--text]\nTools: ${TOOL_NAMES.join(', ')}`, 2);
let input: unknown;
try { input = JSON.parse(json ?? ''); } catch { fail(`The second argument must be JSON, for example '{"venue":"orca"}'.`, 2); }
const answer = (await loadTool(name as ToolName)).call(input);
if (!answer.ok) fail(answer.text, 1);
else console.log(process.argv.includes('--text') ? answer.text : JSON.stringify(answer.data, null, 2));
