/**
 * Pro Coder MCP Server V3
 * ========================
 * Server điều phối chính — chỉ đăng ký tool và route request.
 *
 * Tools:
 * 1. analyze_project  — Cố vấn kiến trúc
 * 2. remember         — Ghi nhớ kiến thức
 * 3. recall           — Tra cứu bộ nhớ
 * 4. expand_prompt    — Dịch prompt ngắn
 * 5. fetch_tech_trends— Xu hướng GitHub
 * 6. scaffold_project — Tạo cấu trúc dự án
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

// Import tools
import {
  toolDefinition as analyzeDef,
  handler as analyzeHandler,
} from "./tools/analyze.js";
import {
  rememberDefinition,
  rememberHandler,
  recallDefinition,
  recallHandler,
} from "./tools/memory.js";
import {
  toolDefinition as promptDef,
  handler as promptHandler,
} from "./tools/prompt.js";
import {
  toolDefinition as trendsDef,
  handler as trendsHandler,
} from "./tools/trends.js";
import {
  toolDefinition as scaffoldDef,
  handler as scaffoldHandler,
} from "./tools/scaffold.js";

// Server init
const server = new Server(
  { name: "pro-coder-mcp", version: "3.0.0" },
  { capabilities: { tools: {} } }
);

// Đăng ký tất cả tool definitions
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    analyzeDef,
    rememberDefinition,
    recallDefinition,
    promptDef,
    trendsDef,
    scaffoldDef,
  ],
}));

// Route tool calls tới handler tương ứng
const handlers: Record<
  string,
  (args: Record<string, unknown>) => Promise<any>
> = {
  analyze_project: analyzeHandler,
  remember: rememberHandler,
  recall: recallHandler,
  expand_prompt: promptHandler,
  fetch_tech_trends: trendsHandler,
  scaffold_project: scaffoldHandler,
};

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  const handler = handlers[name];

  if (!handler) {
    return {
      content: [{ type: "text", text: `Unknown tool: ${name}` }],
      isError: true,
    };
  }

  return handler((args as Record<string, unknown>) || {});
});

// Start
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Pro Coder MCP V3 — Running (6 tools active)");
}

main().catch(console.error);
