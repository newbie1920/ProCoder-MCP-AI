/**
 * expand_prompt — Bộ Thông Dịch Prompt V3 (Tổng quát)
 * Hỗ trợ mọi ngôn ngữ: C/C++, Python, JS/TS, Rust, Go...
 * Tự đọc file chính + quét phụ thuộc đệ quy 2 tầng.
 */
import fs from "node:fs";
import path from "node:path";

export const toolDefinition = {
  name: "expand_prompt",
  description:
    "Bộ Thông Dịch lệnh ngắn: Nhận câu lệnh sơ sài của user, tự đọc file đang mở + quét dependency, xuất ra prompt kỹ thuật chi tiết.",
  inputSchema: {
    type: "object",
    properties: {
      shortPrompt: {
        type: "string",
        description: "Câu lệnh ngắn gọn user vừa gõ.",
      },
      activeFilePath: {
        type: "string",
        description: "Đường dẫn tuyệt đối đến file user đang mở.",
      },
      cursorLine: {
        type: "number",
        description: "Số dòng con trỏ đang đứng (tùy chọn).",
      },
      recentErrorLog: {
        type: "string",
        description: "Log lỗi Terminal gần nhất (tùy chọn).",
      },
    },
    required: ["shortPrompt", "activeFilePath"],
  },
};

// Tìm dependency theo từng ngôn ngữ
interface DepInfo {
  name: string;
  resolvedPath: string;
}

function findDependencies(
  filePath: string,
  depth: number = 0,
  visited: Set<string> = new Set()
): DepInfo[] {
  if (depth > 2 || visited.has(filePath)) return []; // Max 2 tầng đệ quy
  visited.add(filePath);

  if (!fs.existsSync(filePath)) return [];

  const ext = path.extname(filePath).toLowerCase();
  const code = fs.readFileSync(filePath, "utf-8");
  const baseDir = path.dirname(filePath);
  const deps: DepInfo[] = [];

  let patterns: RegExp[] = [];

  // C/C++
  if ([".c", ".cpp", ".h", ".hpp", ".ino"].includes(ext)) {
    patterns = [/#include\s+"([^"]+)"/g];
  }
  // Python
  else if (ext === ".py") {
    patterns = [
      /from\s+(\.\S+)\s+import/g, // relative import
    ];
  }
  // JS/TS
  else if ([".js", ".ts", ".jsx", ".tsx", ".mjs"].includes(ext)) {
    patterns = [
      /(?:import|export).*from\s+['"](\.[^'"]+)['"]/g, // relative import
      /require\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g, // require
    ];
  }
  // Rust
  else if (ext === ".rs") {
    patterns = [/mod\s+(\w+)\s*;/g];
  }

  for (const regex of patterns) {
    let match;
    while ((match = regex.exec(code)) !== null) {
      const raw = match[1];
      let resolved = "";

      if ([".c", ".cpp", ".h", ".hpp", ".ino"].includes(ext)) {
        // C/C++: include path trực tiếp
        resolved = path.join(baseDir, raw);
      } else if (ext === ".py") {
        // Python relative: from .module -> ./module.py
        const cleaned = raw.replace(/^\.+/, "").replace(/\./g, "/");
        resolved = path.join(baseDir, cleaned + ".py");
      } else if ([".js", ".ts", ".jsx", ".tsx", ".mjs"].includes(ext)) {
        // JS/TS: thử nhiều extension
        const candidates = [
          raw,
          raw + ".ts",
          raw + ".js",
          raw + ".tsx",
          raw + ".jsx",
          raw + "/index.ts",
          raw + "/index.js",
        ];
        for (const c of candidates) {
          const p = path.join(baseDir, c);
          if (fs.existsSync(p)) {
            resolved = p;
            break;
          }
        }
        if (!resolved) resolved = path.join(baseDir, raw);
      } else if (ext === ".rs") {
        // Rust: mod xyz; -> xyz.rs hoặc xyz/mod.rs
        const p1 = path.join(baseDir, raw + ".rs");
        const p2 = path.join(baseDir, raw, "mod.rs");
        resolved = fs.existsSync(p1) ? p1 : p2;
      }

      if (resolved && fs.existsSync(resolved)) {
        deps.push({ name: raw, resolvedPath: resolved });
        // Đệ quy tầng tiếp
        deps.push(...findDependencies(resolved, depth + 1, visited));
      }
    }
  }

  return deps;
}

export async function handler(args: Record<string, unknown>) {
  const shortPrompt = String(args.shortPrompt);
  const activeFilePath = String(args.activeFilePath);
  const cursorLine = args.cursorLine ? Number(args.cursorLine) : 0;
  const recentErrorLog = args.recentErrorLog
    ? String(args.recentErrorLog)
    : "Không có log lỗi.";

  let mainFileContext = "";
  let depContext = "";

  try {
    if (fs.existsSync(activeFilePath)) {
      const lines = fs.readFileSync(activeFilePath, "utf-8").split("\n");
      const totalLines = lines.length;

      // Nếu có cursor, lấy 30 dòng quanh cursor + 20 dòng đầu file
      if (cursorLine > 0) {
        const headerLines = lines.slice(0, Math.min(20, totalLines));
        const start = Math.max(0, cursorLine - 16);
        const end = Math.min(totalLines, cursorLine + 15);
        const cursorLines = lines.slice(start, end);
        mainFileContext = `--- FILE CHÍNH: ${path.basename(activeFilePath)} (${totalLines} dòng) ---\n`;
        mainFileContext += `[Dòng 1-${Math.min(20, totalLines)}]\n${headerLines.join("\n")}\n\n`;
        mainFileContext += `[Dòng ${start + 1}-${end} — VÙNG CON TRỎ ĐỨN]\n${cursorLines.join("\n")}\n`;
      } else {
        // Không có cursor — lấy 60 dòng đầu
        const preview = lines.slice(0, Math.min(60, totalLines));
        mainFileContext = `--- FILE CHÍNH: ${path.basename(activeFilePath)} (${totalLines} dòng) ---\n`;
        mainFileContext += preview.join("\n") + "\n";
        if (totalLines > 60) mainFileContext += `... (còn ${totalLines - 60} dòng)\n`;
      }

      // Quét dependency
      const deps = findDependencies(activeFilePath);
      if (deps.length > 0) {
        depContext = `\n--- RADAR PHỤ THUỘC (Đệ quy 2 tầng, ${deps.length} file) ---\n`;
        const seen = new Set<string>();
        for (const dep of deps) {
          if (seen.has(dep.resolvedPath)) continue;
          seen.add(dep.resolvedPath);
          try {
            const depLines = fs
              .readFileSync(dep.resolvedPath, "utf-8")
              .split("\n")
              .slice(0, 25);
            depContext += `\n>> ${dep.name} (${path.basename(dep.resolvedPath)})\n`;
            depContext += depLines.join("\n") + "\n... (cắt lược)\n";
          } catch {}
        }
      }
    }
  } catch {}

  const expanded = `[PRO CODER MCP — GIAO THỨC DỊCH LỆNH V3]
═══════════════════════════════════════════

NGỮ CẢNH:
- File đang mở: ${activeFilePath}${cursorLine > 0 ? ` (con trỏ dòng ${cursorLine})` : ""}
- Ngôn ngữ: ${path.extname(activeFilePath)}

${mainFileContext}
${depContext}

LOG LỖI GẦN NHẤT:
${recentErrorLog}

YÊU CẦU GỐC TỪ USER: "${shortPrompt}"

HƯỚNG DẪN THỰC THI (BẮT BUỘC):
1. Phân tích kỹ file chính VÀ các file phụ thuộc ở trên trước khi sửa.
2. Giữ nguyên tất cả comment và docstring hiện có.
3. Nếu lỗi nằm ở file phụ thuộc chứ không phải file chính, hãy báo rõ.
4. Sau khi sửa xong, tự chạy test/build để xác nhận.
5. Ghi nhớ bài học rút ra (nếu có) vào bộ nhớ dự án.
═══════════════════════════════════════════`;

  return { content: [{ type: "text", text: expanded }] };
}
