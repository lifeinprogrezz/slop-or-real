#!/usr/bin/env node
// Local stdio MCP server. Read only: no key, no wallet, no network call.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './create_server.ts';

const server = await createServer();
await server.connect(new StdioServerTransport());
