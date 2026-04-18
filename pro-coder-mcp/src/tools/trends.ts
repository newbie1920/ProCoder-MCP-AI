/**
 * fetch_tech_trends — Rò đài xu hướng công nghệ
 * Gọi GitHub API lấy top repo trending theo chủ đề.
 * Fix: dynamic date, URL encode, timeout.
 */
import https from "node:https";

export const toolDefinition = {
  name: "fetch_tech_trends",
  description:
    "Tìm top 5-10 công cụ/thư viện open-source đang thịnh hành trên GitHub theo chủ đề bất kỳ. Dùng để khám phá công cụ miễn phí mới nhất.",
  inputSchema: {
    type: "object",
    properties: {
      topic: {
        type: "string",
        description:
          "Chủ đề hoặc từ khóa (ví dụ: 'esp32', 'react dashboard', 'machine learning python').",
      },
      count: {
        type: "number",
        description: "Số kết quả (mặc định 5, tối đa 10).",
      },
      period: {
        type: "string",
        enum: ["week", "month", "year"],
        description: "Khoảng thời gian (mặc định 'month').",
      },
    },
    required: ["topic"],
  },
};

function httpGet(url: string, timeout: number = 10000): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { "User-Agent": "ProCoder-MCP/3.0" } },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => resolve(data));
      }
    );
    req.on("error", reject);
    req.setTimeout(timeout, () => {
      req.destroy();
      reject(new Error("Request timeout (10s)"));
    });
  });
}

export async function handler(args: Record<string, unknown>) {
  const topic = String(args.topic);
  const count = Math.min(Number(args.count) || 5, 10);
  const period = String(args.period || "month");

  // Tính ngày động
  const now = new Date();
  const offset: Record<string, number> = {
    week: 7,
    month: 30,
    year: 365,
  };
  const daysAgo = offset[period] || 30;
  const sinceDate = new Date(now.getTime() - daysAgo * 86400000);
  const dateStr = sinceDate.toISOString().substring(0, 10);

  const encodedTopic = encodeURIComponent(topic);
  const url = `https://api.github.com/search/repositories?q=${encodedTopic}+pushed:>${dateStr}&sort=stars&order=desc&per_page=${count}`;

  try {
    const raw = await httpGet(url);
    const parsed = JSON.parse(raw);

    if (!parsed.items || parsed.items.length === 0) {
      return {
        content: [
          {
            type: "text",
            text: `Không tìm thấy repo nào cho "${topic}" trong ${daysAgo} ngày qua. Thử mở rộng thời gian hoặc đổi từ khóa.`,
          },
        ],
      };
    }

    let report = `# 📈 TOP ${parsed.items.length} XU HƯỚNG: "${topic.toUpperCase()}"\n`;
    report += `*(Cập nhật ${daysAgo} ngày gần đây — ${dateStr} → nay)*\n\n`;

    for (let i = 0; i < parsed.items.length; i++) {
      const item = parsed.items[i];
      report += `### ${i + 1}. ${item.full_name} ⭐ ${item.stargazers_count.toLocaleString()}\n`;
      report += `- **Mô tả:** ${item.description || "Không có mô tả"}\n`;
      report += `- **Ngôn ngữ:** ${item.language || "N/A"} | **License:** ${item.license?.spdx_id || "N/A"}\n`;
      report += `- **URL:** ${item.html_url}\n`;
      report += `- **Forks:** ${item.forks_count} | **Issues mở:** ${item.open_issues_count}\n\n`;
    }

    report += `---\n*Nguồn: GitHub Search API | Dùng \`fetch_tech_trends\` để tìm thêm.*\n`;

    return { content: [{ type: "text", text: report }] };
  } catch (e: any) {
    return {
      content: [
        {
          type: "text",
          text: `Lỗi khi gọi GitHub API: ${e.message}. Kiểm tra kết nối mạng hoặc thử lại sau.`,
        },
      ],
      isError: true,
    };
  }
}
