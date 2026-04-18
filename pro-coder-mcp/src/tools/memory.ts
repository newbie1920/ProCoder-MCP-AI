/**
 * memory — Hệ thống Trí nhớ Dự án
 * Ghi nhớ kiến thức từ mọi dự án, tra cứu lại khi cần.
 * Dữ liệu lưu tại ~/.pro-coder-mcp/memory.json
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const MEMORY_DIR = path.join(os.homedir(), ".pro-coder-mcp");
const MEMORY_FILE = path.join(MEMORY_DIR, "memory.json");

interface MemoryEntry {
  id: string;
  topic: string;
  content: string;
  tags: string[];
  project: string;
  timestamp: string;
}

function ensureMemoryFile(): MemoryEntry[] {
  if (!fs.existsSync(MEMORY_DIR)) {
    fs.mkdirSync(MEMORY_DIR, { recursive: true });
  }
  if (!fs.existsSync(MEMORY_FILE)) {
    fs.writeFileSync(MEMORY_FILE, "[]", "utf-8");
    return [];
  }
  try {
    return JSON.parse(fs.readFileSync(MEMORY_FILE, "utf-8"));
  } catch {
    return [];
  }
}

function saveMemories(entries: MemoryEntry[]) {
  fs.writeFileSync(MEMORY_FILE, JSON.stringify(entries, null, 2), "utf-8");
}

// --- Tool 1: remember ---
export const rememberDefinition = {
  name: "remember",
  description:
    "Ghi nhớ 1 kiến thức/bài học/fact vào bộ nhớ vĩnh viễn. Dùng khi fix xong bug, học được điều mới, hoặc phát hiện pattern quan trọng.",
  inputSchema: {
    type: "object",
    properties: {
      topic: {
        type: "string",
        description: "Chủ đề ngắn gọn (ví dụ: 'ESP32 I2C conflict').",
      },
      content: {
        type: "string",
        description: "Nội dung chi tiết cần ghi nhớ.",
      },
      tags: {
        type: "array",
        items: { type: "string" },
        description:
          "Từ khóa để dễ tìm lại (ví dụ: ['esp32', 'i2c', 'hardware', 'bug']).",
      },
      project: {
        type: "string",
        description: "Tên dự án liên quan (ví dụ: 'AMR2.0').",
      },
    },
    required: ["topic", "content"],
  },
};

export async function rememberHandler(args: Record<string, unknown>) {
  const topic = String(args.topic);
  const content = String(args.content);
  const tags = (args.tags as string[]) || [];
  const project = args.project ? String(args.project) : "general";

  const entries = ensureMemoryFile();
  const newEntry: MemoryEntry = {
    id: Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
    topic,
    content,
    tags,
    project,
    timestamp: new Date().toISOString(),
  };
  entries.push(newEntry);
  saveMemories(entries);

  return {
    content: [
      {
        type: "text",
        text: `✅ Đã ghi nhớ thành công!\n- Chủ đề: ${topic}\n- Tags: ${tags.join(", ") || "không có"}\n- Dự án: ${project}\n- Tổng bộ nhớ: ${entries.length} mục`,
      },
    ],
  };
}

// --- Tool 2: recall ---
export const recallDefinition = {
  name: "recall",
  description:
    "Tra cứu bộ nhớ dự án. Tìm kiến thức đã lưu theo từ khóa, tag, hoặc tên dự án. Dùng khi gặp lỗi quen, hoặc muốn xem đã làm gì ở dự án cũ.",
  inputSchema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description:
          "Từ khóa tìm kiếm (sẽ tìm trong topic, content, tags, project).",
      },
      project: {
        type: "string",
        description: "Lọc theo tên dự án cụ thể (tùy chọn).",
      },
      limit: {
        type: "number",
        description: "Số kết quả tối đa (mặc định 10).",
      },
    },
    required: ["query"],
  },
};

export async function recallHandler(args: Record<string, unknown>) {
  const query = String(args.query).toLowerCase();
  const projectFilter = args.project ? String(args.project).toLowerCase() : "";
  const limit = Number(args.limit) || 10;

  const entries = ensureMemoryFile();

  if (entries.length === 0) {
    return {
      content: [
        {
          type: "text",
          text: "Bộ nhớ trống. Chưa có kiến thức nào được lưu.",
        },
      ],
    };
  }

  const results = entries
    .filter((e) => {
      const searchable =
        `${e.topic} ${e.content} ${e.tags.join(" ")} ${e.project}`.toLowerCase();
      const matchQuery = searchable.includes(query);
      const matchProject = projectFilter
        ? e.project.toLowerCase().includes(projectFilter)
        : true;
      return matchQuery && matchProject;
    })
    .slice(-limit); // Lấy N mục gần nhất

  if (results.length === 0) {
    return {
      content: [
        {
          type: "text",
          text: `Không tìm thấy kết quả nào cho "${query}"${projectFilter ? ` trong dự án "${projectFilter}"` : ""}. Tổng bộ nhớ: ${entries.length} mục.`,
        },
      ],
    };
  }

  let report = `# 🧠 Kết quả Tra cứu Bộ nhớ (${results.length} kết quả)\n\n`;
  for (const r of results) {
    report += `### ${r.topic}\n`;
    report += `- **Dự án:** ${r.project} | **Ngày:** ${r.timestamp.substring(0, 10)}\n`;
    report += `- **Tags:** ${r.tags.join(", ") || "—"}\n`;
    report += `- ${r.content}\n\n---\n\n`;
  }

  return { content: [{ type: "text", text: report }] };
}
