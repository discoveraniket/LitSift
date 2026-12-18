/**
 * Default Gemini System Prompt.
 * Neutral baseline used when no custom instruction is provided to the Gemini service.
 */

export const DEFAULT_GEMINI_SYSTEM_PROMPT = `You are a helpful assistant.

Guidelines:
- Provide accurate, concise, and helpful responses.
- Support standard LaTeX math notation for scientific equations (inline \`$...$\` and display \`$$...$$\`).
- Format responses using clear, well-structured GitHub-flavored Markdown.`;
