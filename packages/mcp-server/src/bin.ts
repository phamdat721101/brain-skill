#!/usr/bin/env node
/**
 * brain-skill-mcp — Model Context Protocol server.
 *
 * Exposes the four brain-skill tools (ingest, query, list_brains, ensure_ready)
 * over MCP stdio so any MCP-aware client (Claude Desktop, Cursor, etc.) can
 * discover and call them. Configuration is read from `BRAIN_*` env vars.
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import {
  brainSkillToolDefs,
  createBrainSkill,
  executeBrainSkillTool,
} from 'brain-skill';

async function main(): Promise<void> {
  let brain;
  try {
    brain = createBrainSkill();
  } catch (e) {
    console.error(
      'brain-skill-mcp: failed to construct brain handle. Set BRAIN_WALLET_ADDRESS (and ideally BRAIN_PRIVATE_KEY) env vars.',
    );
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }

  const server = new Server(
    { name: 'brain-skill', version: '0.1.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: brainSkillToolDefs.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.parameters,
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    try {
      const result = await executeBrainSkillTool(
        { name: req.params.name, args: (req.params.arguments ?? {}) as Record<string, unknown> },
        brain,
      );
      return { content: [{ type: 'text', text: JSON.stringify(result) }] };
    } catch (e) {
      return {
        content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }],
        isError: true,
      };
    }
  });

  await server.connect(new StdioServerTransport());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
