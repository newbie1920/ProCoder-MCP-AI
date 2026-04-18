/**
 * scaffold_project — Tạo cấu trúc dự án tổng quát
 * Hỗ trợ nhiều loại: esp32, web, python, rust, general.
 */
import fs from "node:fs";
import path from "node:path";

export const toolDefinition = {
  name: "scaffold_project",
  description:
    "Tự động tạo cấu trúc thư mục + file cơ bản cho dự án mới. Hỗ trợ: ESP32/Arduino, Web (React/Vite), Python, Rust, hoặc General.",
  inputSchema: {
    type: "object",
    properties: {
      projectName: {
        type: "string",
        description: "Tên dự án.",
      },
      targetPath: {
        type: "string",
        description: "Thư mục cha để tạo dự án (ví dụ: 'C:\\\\code2').",
      },
      projectType: {
        type: "string",
        enum: ["esp32", "web", "python", "rust", "general"],
        description:
          "Loại dự án. Mỗi loại sẽ sinh cấu trúc khác nhau.",
      },
    },
    required: ["projectName", "targetPath", "projectType"],
  },
};

function mkdirSafe(dirPath: string) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function writeFile(filePath: string, content: string) {
  fs.writeFileSync(filePath, content, "utf-8");
}

interface ScaffoldTemplate {
  dirs: string[];
  files: Record<string, string>;
}

function getTemplate(
  projectName: string,
  projectType: string
): ScaffoldTemplate {
  const common: ScaffoldTemplate = {
    dirs: ["docs", "tests"],
    files: {
      ".gitignore": `node_modules/\nbuild/\ndist/\n.env\n*.log\n__pycache__/\ntarget/\n.pio/\n`,
      "README.md": `# ${projectName}\n\nMô tả dự án ở đây.\n\n## Cài đặt\n\n\`\`\`bash\n# Hướng dẫn cài đặt\n\`\`\`\n\n## Sử dụng\n\n\`\`\`bash\n# Hướng dẫn chạy\n\`\`\`\n`,
    },
  };

  const templates: Record<string, ScaffoldTemplate> = {
    esp32: {
      dirs: [...common.dirs, "src", "lib", "include"],
      files: {
        ...common.files,
        "platformio.ini": `[env:esp32dev]\nplatform = espressif32\nboard = esp32dev\nframework = arduino\nmonitor_speed = 115200\nlib_deps =\n`,
        "src/main.cpp": `/**\n * ${projectName}\n * Main entry point\n */\n#include <Arduino.h>\n\nvoid setup() {\n  Serial.begin(115200);\n  Serial.println("${projectName} starting...");\n}\n\nvoid loop() {\n  // Main loop\n}\n`,
        "include/config.h": `#ifndef CONFIG_H\n#define CONFIG_H\n\n// Pin definitions\n// #define LED_PIN 2\n\n// WiFi credentials\n// #define WIFI_SSID "your-ssid"\n// #define WIFI_PASS "your-pass"\n\n#endif\n`,
      },
    },
    web: {
      dirs: [...common.dirs, "src", "src/components", "src/pages", "public"],
      files: {
        ...common.files,
        "package.json": `{\n  "name": "${projectName.toLowerCase().replace(/\s+/g, "-")}",\n  "version": "0.1.0",\n  "private": true,\n  "scripts": {\n    "dev": "vite",\n    "build": "vite build",\n    "preview": "vite preview"\n  }\n}\n`,
        "src/main.js": `// ${projectName} — Entry point\nconsole.log("${projectName} loaded");\n`,
        "index.html": `<!DOCTYPE html>\n<html lang="vi">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>${projectName}</title>\n</head>\n<body>\n  <div id="app"></div>\n  <script type="module" src="/src/main.js"></script>\n</body>\n</html>\n`,
      },
    },
    python: {
      dirs: [
        ...common.dirs,
        "src",
        `src/${projectName.toLowerCase().replace(/\s+/g, "_")}`,
      ],
      files: {
        ...common.files,
        "requirements.txt": "# Thêm dependencies ở đây\n",
        [`src/${projectName.toLowerCase().replace(/\s+/g, "_")}/__init__.py`]:
          `"""${projectName}"""\n__version__ = "0.1.0"\n`,
        [`src/${projectName.toLowerCase().replace(/\s+/g, "_")}/main.py`]:
          `"""${projectName} — Main module"""\n\ndef main():\n    print("${projectName} starting...")\n\nif __name__ == "__main__":\n    main()\n`,
        "tests/test_main.py": `"""Unit tests"""\n\ndef test_placeholder():\n    assert True\n`,
      },
    },
    rust: {
      dirs: [...common.dirs, "src"],
      files: {
        ...common.files,
        "Cargo.toml": `[package]\nname = "${projectName.toLowerCase().replace(/\s+/g, "-")}"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\n`,
        "src/main.rs": `/// ${projectName}\nfn main() {\n    println!("${projectName} starting...");\n}\n`,
      },
    },
    general: {
      dirs: [...common.dirs, "src", "lib"],
      files: {
        ...common.files,
      },
    },
  };

  return templates[projectType] || templates.general;
}

export async function handler(args: Record<string, unknown>) {
  const projectName = String(args.projectName);
  const targetPath = String(args.targetPath);
  const projectType = String(args.projectType || "general");
  const fullPath = path.join(targetPath, projectName);

  try {
    // Kiểm tra nếu folder đã tồn tại
    if (fs.existsSync(fullPath)) {
      const existing = fs.readdirSync(fullPath);
      if (existing.length > 0) {
        return {
          content: [
            {
              type: "text",
              text: `⚠️ Thư mục "${fullPath}" đã tồn tại và không trống (${existing.length} items). Hủy scaffold để tránh ghi đè.`,
            },
          ],
        };
      }
    }

    const template = getTemplate(projectName, projectType);

    // Tạo thư mục
    mkdirSafe(fullPath);
    for (const dir of template.dirs) {
      mkdirSafe(path.join(fullPath, dir));
    }

    // Tạo files
    const createdFiles: string[] = [];
    for (const [filePath, content] of Object.entries(template.files)) {
      const full = path.join(fullPath, filePath);
      mkdirSafe(path.dirname(full));
      writeFile(full, content);
      createdFiles.push(filePath);
    }

    let report = `# ✅ Scaffold thành công!\n`;
    report += `- **Dự án:** ${projectName}\n`;
    report += `- **Loại:** ${projectType}\n`;
    report += `- **Vị trí:** ${fullPath}\n\n`;
    report += `## Files đã tạo:\n`;
    for (const f of createdFiles) {
      report += `- 📄 \`${f}\`\n`;
    }
    report += `\n## Thư mục:\n`;
    for (const d of template.dirs) {
      report += `- 📁 \`${d}/\`\n`;
    }

    return { content: [{ type: "text", text: report }] };
  } catch (e: any) {
    return {
      content: [
        { type: "text", text: `Lỗi Scaffold: ${e.message}` },
      ],
      isError: true,
    };
  }
}
