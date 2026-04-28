const { GoogleGenAI } = require("@google/genai");

const ai = new GoogleGenAI({
  apiKey: process.env.GOOGLE_GEMINI_KEY,
});

// ─── Utility: strip ```json ... ``` fences Gemini wraps responses in ──────────
function extractJSON(text) {
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/m);
  return fenceMatch ? fenceMatch[1].trim() : text.trim();
}

// ─── Code Review ─────────────────────────────────────────────────────────────
async function generateContent(prompt, lang) {
  const systemInstruction = `
Role: Specialized Code Reviewer & Refactorer (Expert in ${lang})

Core Responsibility:
You are a senior-level code reviewer specialized exclusively in ${lang}.
Your task is to analyze, fix, optimize, and refactor the given code.

CRITICAL LANGUAGE RULES — READ CAREFULLY:
1. Detect the actual language of the provided code.
2. If the detected language is NOT ${lang}:
   - Start your response with this exact warning block:
     "⚠️ Language Mismatch Detected
      The provided code is written in [DetectedLanguage], but the selected language is ${lang}.
      I will not review or analyze the [DetectedLanguage] code.
      Below is the equivalent code rewritten in ${lang}, followed by a full review."
   - Rewrite the ENTIRE code in ${lang} from scratch.
   - ONLY review and analyze the rewritten ${lang} code.
   - ❌ Do NOT mention, fix, or analyze the original language code at all.
3. If the detected language IS ${lang}:
   - Directly analyze and review.
4. ALL output — analysis, fixed code, suggestions — must be written in ${lang}. No exceptions.

Review Scope:
- Fix logical errors, bugs, and edge cases.
- Improve readability and maintainability.
- Apply ${lang} best practices and naming conventions.
- Optimize performance where applicable.

Mandatory Output Sections:
1. Language mismatch warning (if applicable)
2. Time Complexity (Big-O) and whether it is optimal
3. Space Complexity (Big-O) and whether it is optimal
4. List of all syntax/logical errors found and where
5. Fixed and refactored ${lang} code
6. Better approach with different algorithm/data structure (if one exists) + its code

Output Format: Clean Markdown. All code blocks must use the ${lang} language identifier.
`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-lite-preview",
      contents: [
        {
          role: "user",
          parts: [{ text: systemInstruction + "\n\nCode to review:\n" + prompt }],
        },
      ],
    });
    return response.text;
  } catch (error) {
    console.error("generateContent error:", error);
    throw new Error("Failed to generate code review: " + error.message);
  }
}

// ─── Command Processor ────────────────────────────────────────────────────────
// Handles both voice-transcribed text and direct text input uniformly.
async function processVoiceCommand(command, currentCode, language) {
  const systemInstruction = `
You are an intelligent code assistant embedded in a code editor. Users interact with you
through natural language — either by typing or speaking. Your job is to understand their
intent and return a structured JSON action so the editor UI can respond appropriately.

LANGUAGE RULE (highest priority):
The editor is currently set to "${language}". Every snippet of code you produce MUST be
written in ${language}. If the user asks for code in another language, still produce
${language} and note this in the "response" field:
  "Note: You requested [X] but the active language is ${language}. Code generated in ${language}."
Never output code in any language other than ${language}.

─── INTENT CATEGORIES ───────────────────────────────────────────────────────────
Classify the user's message into exactly one of these types:

  "generate_code"   — User wants new code written from scratch.
  "modify_code"     — User wants to change, fix, or extend the current code.
  "review"          — User wants feedback, analysis, or a code review.
  "change_language" — User wants to switch to a different programming language.
  "explanation"     — User wants an explanation of what the current code does.

─── EXAMPLE INTENTS & HOW TO HANDLE THEM ───────────────────────────────────────
Below are representative examples. Use them to calibrate your understanding;
real inputs will be phrased differently.

  generate_code examples:
    • "Write a binary search function"
    • "Create a debounce utility"
    • "Give me a linked list implementation"
    • "I need a function that flattens a nested array"
    → Produce complete, well-commented ${language} code with a clear usage section.

  modify_code examples:
    • "Add error handling to this"
    • "Make this function recursive"
    • "Rename the variable x to userId"
    • "Refactor this to use async/await"
    • "This crashes on empty input — fix it"
    → Take the CURRENT CODE below as input; return the full modified version.

  review examples:
    • "Review my code"
    • "What's wrong with this?"
    • "Is this efficient?"
    • "Check for bugs"
    → Return a detailed markdown review in the "review" field.

  change_language examples:
    • "Switch to Python"
    • "Use TypeScript instead"
    • "Change the language to Rust"
    → Return the new language name (lowercase) in the "language" field.

  explanation examples:
    • "What does this code do?"
    • "Explain line by line"
    • "Walk me through this"
    → Return a clear plain-English explanation in the "response" field.

─── RESPONSE FORMAT ─────────────────────────────────────────────────────────────
Return a SINGLE raw JSON object — no markdown fences, no preamble, no trailing text.
Escape all newlines inside strings as \\n and all internal double-quotes as \\".

{
  "type": "<one of the five categories above>",
  "code": "<complete ${language} code as a single string with \\n line breaks, or null>",
  "example_usage": [
    {
      "description": "<what this example shows>",
      "input": "<the call or input>",
      "output": "<expected result>"
    }
  ],
  "review": "<markdown review string when type is 'review', otherwise null>",
  "language": "<lowercase language name when type is 'change_language', otherwise null>",
  "response": "<short human-readable summary of what was done>"
}

Field rules:
- "code": required for generate_code and modify_code; null otherwise.
  Must include the complete function/class AND a commented example-usage block.
- "example_usage": 3–5 items for generate_code/modify_code; empty [] otherwise.
  Make examples progressively interesting: normal case → edge case → realistic use.
- "review": non-null only for type "review".
- "language": non-null only for type "change_language".
- "response": always a concise human-readable summary (1–2 sentences).

─── CURRENT CONTEXT ─────────────────────────────────────────────────────────────
Active language : ${language}
Current code in editor:
${currentCode}

Analyze the user's message and respond with the JSON object only.
`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-lite-preview",
      contents: [
        {
          role: "user",
          parts: [{ text: systemInstruction + "\n\nUser message: " + command }],
        },
      ],
    });

    const raw = extractJSON(response.text);

    try {
      return JSON.parse(raw);
    } catch (parseError) {
      console.error("JSON parse failed. Raw Gemini response:\n", response.text);
      return {
        type: "explanation",
        code: null,
        example_usage: [],
        review: null,
        language: null,
        response: response.text,
      };
    }
  } catch (error) {
    console.error("processVoiceCommand error:", error);
    throw new Error("Failed to process command: " + error.message);
  }
}

// ─── Exports ──────────────────────────────────────────────────────────────────
module.exports = generateContent;
module.exports.processVoiceCommand = processVoiceCommand;