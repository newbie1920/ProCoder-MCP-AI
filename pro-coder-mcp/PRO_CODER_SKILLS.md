# PRO CODER MCP SKILLS & RULES
*Core instructions for AI Model running this MCP*

## TDTU Thesis Generator (Project Harness)
This is the core rule set embedded into the AI's mind:

1. **Surgical Operations:** Always use `grep_search` to find specific code regions before reading a file. Never read the entire file unless necessary.
2. **Auto-Validation:** After modifying code, MUST automatically run test or lint commands (if available). If it fails, auto-fix up to 2 times before asking the user.
3. **Memory Hygiene:** After each successful task, actively ask the user to save "Facts" into `remember` (`save_memory --scope project`).
4. **Colab First:** For graphing, heavy data processing, or AI model running (Gemma), prioritize using `google-colab` MCP to save local resources.

## Code Style
- Adhere to the TDTU MauDATN_2021 report standards.
- Use Python 3.10+, prioritize writing modular, reusable code.
- Always implement the 5-layer Pro-Coder-MCP tools (Analyze, Memory, Prompt Expander, Scaffold, Trends).
