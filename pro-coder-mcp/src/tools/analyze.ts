/**
 * analyze_project — Cố vấn Kiến trúc Dự án
 * Quét thư mục dự án, tìm dự án tương tự trong máy,
 * lập bảng so sánh Phần cứng / Phần mềm / Giao thức / Rủi ro.
 */
import fs from "node:fs";
import path from "node:path";

// --- Khai báo Tool Schema cho MCP ---
export const toolDefinition = {
  name: "analyze_project",
  description:
    "Cố vấn Kiến trúc: Quét thư mục dự án hiện tại, tự tìm dự án cũ tương tự trong máy, lập bảng so sánh phần cứng/phần mềm/giao thức và cảnh báo rủi ro TRƯỚC KHI code.",
  inputSchema: {
    type: "object",
    properties: {
      projectPath: {
        type: "string",
        description: "Đường dẫn tuyệt đối tới thư mục dự án cần phân tích.",
      },
      projectDescription: {
        type: "string",
        description:
          "Mô tả ngắn về dự án (ví dụ: 'xe tự hành dùng ESP32 điều khiển qua web').",
      },
      scanPaths: {
        type: "array",
        items: { type: "string" },
        description:
          "Danh sách thư mục gốc chứa các dự án cũ để so sánh (ví dụ: ['C:\\\\code1', 'C:\\\\code2']). Mặc định quét C:\\\\code1 và C:\\\\code2.",
      },
    },
    required: ["projectPath"],
  },
};

// --- Dấu hiệu nhận diện tech stack ---
interface TechProfile {
  name: string;
  path: string;
  languages: string[];
  frameworks: string[];
  hardware: string[];
  protocols: string[];
  databases: string[];
  buildTools: string[];
}

const INDICATOR_MAP: {
  file: string;
  check?: (content: string) => Record<string, string[]>;
  defaults?: Record<string, string[]>;
}[] = [
  {
    file: "platformio.ini",
    defaults: { languages: ["C/C++"], buildTools: ["PlatformIO"] },
    check: (c) => {
      const hw: string[] = [];
      const fw: string[] = [];
      if (/esp32/i.test(c)) hw.push("ESP32");
      if (/esp32s3/i.test(c)) hw.push("ESP32-S3");
      if (/stm32/i.test(c)) hw.push("STM32");
      if (/arduino/i.test(c)) fw.push("Arduino Framework");
      if (/espidf/i.test(c)) fw.push("ESP-IDF");
      return { hardware: hw, frameworks: fw };
    },
  },
  {
    file: "package.json",
    defaults: { languages: ["JavaScript/TypeScript"] },
    check: (c) => {
      const fw: string[] = [];
      const db: string[] = [];
      const bt: string[] = [];
      if (/"react"/.test(c)) fw.push("React");
      if (/"vue"/.test(c)) fw.push("Vue");
      if (/"next"/.test(c)) fw.push("Next.js");
      if (/"express"/.test(c)) fw.push("Express");
      if (/"fastify"/.test(c)) fw.push("Fastify");
      if (/"vite"/.test(c)) bt.push("Vite");
      if (/"webpack"/.test(c)) bt.push("Webpack");
      if (/"tauri"/.test(c)) fw.push("Tauri (Desktop)");
      if (/"electron"/.test(c)) fw.push("Electron");
      if (/"supabase"/.test(c)) db.push("Supabase");
      if (/"firebase"/.test(c)) db.push("Firebase");
      if (/"mongoose|mongodb"/.test(c)) db.push("MongoDB");
      if (/"prisma"/.test(c)) db.push("Prisma/PostgreSQL");
      if (/"mqtt"/.test(c)) return { frameworks: fw, databases: db, buildTools: bt, protocols: ["MQTT"] };
      return { frameworks: fw, databases: db, buildTools: bt };
    },
  },
  {
    file: "requirements.txt",
    defaults: { languages: ["Python"] },
    check: (c) => {
      const fw: string[] = [];
      if (/flask/i.test(c)) fw.push("Flask");
      if (/django/i.test(c)) fw.push("Django");
      if (/fastapi/i.test(c)) fw.push("FastAPI");
      if (/tensorflow|keras/i.test(c)) fw.push("TensorFlow/Keras");
      if (/torch/i.test(c)) fw.push("PyTorch");
      if (/ros/i.test(c)) fw.push("ROS");
      return { frameworks: fw };
    },
  },
  {
    file: "pyproject.toml",
    defaults: { languages: ["Python"] },
    check: () => ({}),
  },
  {
    file: "Cargo.toml",
    defaults: { languages: ["Rust"], buildTools: ["Cargo"] },
    check: () => ({}),
  },
  {
    file: "CMakeLists.txt",
    defaults: { languages: ["C/C++"], buildTools: ["CMake"] },
    check: () => ({}),
  },
  {
    file: "go.mod",
    defaults: { languages: ["Go"] },
    check: () => ({}),
  },
  {
    file: "docker-compose.yml",
    defaults: { buildTools: ["Docker"] },
    check: () => ({}),
  },
  {
    file: "Dockerfile",
    defaults: { buildTools: ["Docker"] },
    check: () => ({}),
  },
];

// Quét protocol từ source code
function detectProtocols(dirPath: string): string[] {
  const protocols: Set<string> = new Set();
  const keywords: [RegExp, string][] = [
    [/mqtt/i, "MQTT"],
    [/websocket|ws:\/\//i, "WebSocket"],
    [/http[s]?:\/\//i, "HTTP/HTTPS"],
    [/grpc/i, "gRPC"],
    [/bluetooth|ble/i, "Bluetooth/BLE"],
    [/wifi|wi-fi/i, "WiFi"],
    [/lora/i, "LoRa"],
    [/uart|serial/i, "UART/Serial"],
    [/i2c/i, "I2C"],
    [/spi\b/i, "SPI"],
    [/can\s*bus|canbus/i, "CAN Bus"],
    [/ros2?[\s\/]/i, "ROS/ROS2"],
  ];

  try {
    const files = fs.readdirSync(dirPath);
    for (const f of files.slice(0, 20)) {
      // Chỉ quét 20 file đầu để tránh lag
      const fp = path.join(dirPath, f);
      try {
        const stat = fs.statSync(fp);
        if (
          stat.isFile() &&
          stat.size < 500_000 &&
          /\.(c|cpp|h|js|ts|py|rs|go|ino)$/i.test(f)
        ) {
          const content = fs.readFileSync(fp, "utf-8");
          for (const [regex, name] of keywords) {
            if (regex.test(content)) protocols.add(name);
          }
        }
      } catch {}
    }
    // Quét thêm thư mục src/ nếu có
    const srcDir = path.join(dirPath, "src");
    if (fs.existsSync(srcDir) && fs.statSync(srcDir).isDirectory()) {
      const srcFiles = fs.readdirSync(srcDir);
      for (const f of srcFiles.slice(0, 30)) {
        const fp = path.join(srcDir, f);
        try {
          const stat = fs.statSync(fp);
          if (
            stat.isFile() &&
            stat.size < 500_000 &&
            /\.(c|cpp|h|js|ts|py|rs|go|ino)$/i.test(f)
          ) {
            const content = fs.readFileSync(fp, "utf-8");
            for (const [regex, name] of keywords) {
              if (regex.test(content)) protocols.add(name);
            }
          }
        } catch {}
      }
    }
  } catch {}
  return [...protocols];
}

function scanProject(dirPath: string): TechProfile | null {
  if (!fs.existsSync(dirPath)) return null;
  const profile: TechProfile = {
    name: path.basename(dirPath),
    path: dirPath,
    languages: [],
    frameworks: [],
    hardware: [],
    protocols: [],
    databases: [],
    buildTools: [],
  };

  for (const indicator of INDICATOR_MAP) {
    const fp = path.join(dirPath, indicator.file);
    if (fs.existsSync(fp)) {
      // Gộp defaults
      if (indicator.defaults) {
        for (const [key, vals] of Object.entries(indicator.defaults)) {
          (profile as any)[key].push(...vals);
        }
      }
      // Chạy check nếu có
      if (indicator.check) {
        try {
          const content = fs.readFileSync(fp, "utf-8");
          const result = indicator.check(content);
          for (const [key, vals] of Object.entries(result)) {
            if (Array.isArray(vals)) (profile as any)[key].push(...vals);
          }
        } catch {}
      }
    }
  }

  // Quét protocol từ source
  profile.protocols.push(...detectProtocols(dirPath));

  // Deduplicate
  for (const key of Object.keys(profile) as (keyof TechProfile)[]) {
    if (Array.isArray(profile[key])) {
      (profile as any)[key] = [...new Set(profile[key] as string[])];
    }
  }

  // Kiểm tra xem có đáng gọi là dự án không
  const hasAnything =
    profile.languages.length > 0 ||
    profile.frameworks.length > 0 ||
    profile.hardware.length > 0;
  return hasAnything ? profile : null;
}

function findSimilarProjects(
  currentProfile: TechProfile,
  scanPaths: string[]
): TechProfile[] {
  const results: TechProfile[] = [];
  for (const scanPath of scanPaths) {
    if (!fs.existsSync(scanPath)) continue;
    try {
      const entries = fs.readdirSync(scanPath);
      for (const entry of entries) {
        const fullPath = path.join(scanPath, entry);
        try {
          if (!fs.statSync(fullPath).isDirectory()) continue;
          if (fullPath === currentProfile.path) continue;

          const profile = scanProject(fullPath);
          if (!profile) continue;

          // Tính điểm tương đồng
          const overlap =
            currentProfile.languages.filter((l) =>
              profile.languages.includes(l)
            ).length +
            currentProfile.hardware.filter((h) =>
              profile.hardware.includes(h)
            ).length +
            currentProfile.frameworks.filter((f) =>
              profile.frameworks.includes(f)
            ).length;
          if (overlap > 0) {
            results.push(profile);
          }
        } catch {}
      }
    } catch {}
  }
  return results.slice(0, 5); // Top 5
}

function profileToRow(p: TechProfile): string {
  return `| **${p.name}** | ${p.languages.join(", ") || "—"} | ${p.frameworks.join(", ") || "—"} | ${p.hardware.join(", ") || "—"} | ${p.protocols.join(", ") || "—"} | ${p.databases.join(", ") || "—"} |`;
}

// --- Handler chính ---
export async function handler(args: Record<string, unknown>) {
  const projectPath = String(args.projectPath);
  const description = args.projectDescription
    ? String(args.projectDescription)
    : "";
  const scanPaths = (args.scanPaths as string[]) || [
    "C:\\code1",
    "C:\\code2",
  ];

  if (!fs.existsSync(projectPath)) {
    return {
      content: [
        {
          type: "text",
          text: `Lỗi: Thư mục "${projectPath}" không tồn tại.`,
        },
      ],
      isError: true,
    };
  }

  const current = scanProject(projectPath);
  if (!current) {
    return {
      content: [
        {
          type: "text",
          text: `Thư mục "${projectPath}" không chứa dấu hiệu dự án nào (platformio.ini, package.json, requirements.txt, Cargo.toml...). Hãy mô tả ý tưởng để tôi tư vấn từ đầu.`,
        },
      ],
    };
  }

  const similar = findSimilarProjects(current, scanPaths);

  let report = `# 📊 BÁO CÁO CỐ VẤN KIẾN TRÚC\n`;
  report += `**Dự án:** ${current.name} (${projectPath})\n`;
  if (description) report += `**Mô tả:** ${description}\n`;
  report += `\n## Hồ sơ Tech Stack hiện tại\n`;
  report += `- **Ngôn ngữ:** ${current.languages.join(", ") || "Chưa rõ"}\n`;
  report += `- **Framework:** ${current.frameworks.join(", ") || "Chưa rõ"}\n`;
  report += `- **Phần cứng:** ${current.hardware.join(", ") || "Không có"}\n`;
  report += `- **Giao thức:** ${current.protocols.join(", ") || "Chưa rõ"}\n`;
  report += `- **Database:** ${current.databases.join(", ") || "Không có"}\n`;
  report += `- **Build Tools:** ${current.buildTools.join(", ") || "Chưa rõ"}\n`;

  if (similar.length > 0) {
    report += `\n## Bảng So Sánh với Dự Án Tương Tự (Tìm thấy ${similar.length})\n`;
    report += `| Dự án | Ngôn ngữ | Framework | Phần cứng | Giao thức | Database |\n`;
    report += `|:------|:---------|:----------|:----------|:----------|:---------|\n`;
    report += profileToRow(current) + "\n";
    for (const s of similar) {
      report += profileToRow(s) + "\n";
    }
  } else {
    report += `\n## Không tìm thấy dự án tương tự trong ${scanPaths.join(", ")}.\n`;
  }

  // Cảnh báo rủi ro tự động
  report += `\n## ⚠️ Phân tích Rủi ro Tiềm ẩn\n`;
  const risks: string[] = [];

  if (
    current.hardware.some((h) => /esp32/i.test(h)) &&
    current.protocols.includes("WiFi") &&
    current.protocols.includes("Bluetooth/BLE")
  ) {
    risks.push(
      "ESP32 dùng đồng thời WiFi + BLE có thể gây xung đột bộ nhớ và giảm throughput."
    );
  }
  if (
    current.hardware.some((h) => /esp32/i.test(h)) &&
    current.frameworks.some((f) => /ros/i.test(f))
  ) {
    risks.push(
      "ROS/ROS2 rất nặng cho ESP32, nên chạy ROS trên máy tính và giao tiếp ESP32 qua Serial/MQTT."
    );
  }
  if (current.protocols.includes("MQTT") && current.databases.length === 0) {
    risks.push(
      "Dùng MQTT nhưng chưa có database — nếu cần lưu lịch sử dữ liệu, nên thêm InfluxDB hoặc Supabase."
    );
  }
  if (
    current.protocols.includes("HTTP/HTTPS") &&
    current.protocols.includes("MQTT")
  ) {
    risks.push(
      "Đang dùng cả HTTP và MQTT — cân nhắc chọn 1 giao thức chính để tránh phức tạp code."
    );
  }
  if (current.hardware.length > 0 && current.buildTools.includes("Docker")) {
    risks.push(
      "Docker ít phù hợp cho firmware embedded, hãy chắc Docker chỉ dùng cho phần backend/server."
    );
  }
  if (current.frameworks.includes("Electron")) {
    risks.push(
      "Electron rất nặng RAM (~300MB). Nếu app đơn giản, cân nhắc Tauri (nhẹ hơn 10x)."
    );
  }

  if (risks.length === 0) {
    report +=
      "Không phát hiện rủi ro rõ ràng từ cấu hình hiện tại. Nhưng hãy mô tả chi tiết hơn để tôi đánh giá sâu.\n";
  } else {
    for (const r of risks) {
      report += `- 🔴 ${r}\n`;
    }
  }

  report += `\n## 💡 Khuyến nghị\n`;
  report +=
    "Dựa trên phân tích trên, hãy yêu cầu tôi đi sâu vào bất kỳ khía cạnh nào (phần cứng, giao thức, database, framework) để tôi lập bảng đánh giá chi tiết hơn và đưa ra phương án tối ưu.\n";

  return { content: [{ type: "text", text: report }] };
}
