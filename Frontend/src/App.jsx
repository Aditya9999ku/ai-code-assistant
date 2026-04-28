import { useState, useEffect, useRef, useCallback } from "react";
import "prismjs/themes/prism-tomorrow.css";
import Editor from "react-simple-code-editor";
import prism from "prismjs";
import "prismjs/components/prism-python";
import "prismjs/components/prism-java";
import "prismjs/components/prism-c";
import "prismjs/components/prism-cpp";
import Markdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";
import axios from "axios";
import "./App.css";

// ─── JSON Response Renderer ───────────────────────────────────────────────────
function CodeResponsePanel({ data }) {
  const [copied, setCopied] = useState(false);
  const [activeExample, setActiveExample] = useState(null);

  const handleCopy = () => {
    navigator.clipboard.writeText(data.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="code-response">
      <div className="response-section">
        <div className="response-section-header">
          <span className="section-badge code-badge">⚡ Generated Code</span>
          <button className="copy-btn" onClick={handleCopy}>
            {copied ? "✓ Copied" : "Copy"}
          </button>
        </div>
        <pre className="code-block">
          <code>{data.code}</code>
        </pre>
      </div>

      {data.example_usage && data.example_usage.length > 0 && (
        <div className="response-section">
          <div className="response-section-header">
            <span className="section-badge examples-badge">📖 Example Usage</span>
            <span className="example-count">{data.example_usage.length} examples</span>
          </div>
          <div className="examples-list">
            {data.example_usage.map((ex, i) => (
              <div
                key={i}
                className={`example-card ${activeExample === i ? "active" : ""}`}
                onClick={() => setActiveExample(activeExample === i ? null : i)}
              >
                <div className="example-header">
                  <span className="example-num">#{i + 1}</span>
                  <span className="example-desc">{ex.description}</span>
                  <span className="example-chevron">{activeExample === i ? "▲" : "▼"}</span>
                </div>
                {activeExample === i && (
                  <div className="example-body">
                    <div className="io-block">
                      <div className="io-label">Input</div>
                      <pre className="io-code">{ex.input}</pre>
                    </div>
                    <div className="io-block">
                      <div className="io-label output-label">Output</div>
                      <pre className="io-code output-code">{ex.output}</pre>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Parse response helper ────────────────────────────────────────────────────
function parseReviewData(raw) {
  if (!raw) return { type: "empty", content: null };
  if (typeof raw === "object") return { type: "json", content: raw };

  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```\s*$/);
  const jsonStr = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    const parsed = JSON.parse(jsonStr);
    if (parsed && (parsed.code || parsed.example_usage)) {
      return { type: "json", content: parsed };
    }
    return { type: "markdown", content: raw };
  } catch {
    return { type: "markdown", content: raw };
  }
}

// ─── Main App ─────────────────────────────────────────────────────────────────
function App() {
  const [lang, setLang] = useState("javascript");
  const [code, setCode] = useState(
    `// Sample Code\nfunction sum(a, b) {\n  return a + b;\n}\n\nconsole.log(sum(2, 3));`
  );
  const [review, setReview] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const recognitionRef = useRef(null);

  // Refs so the stable voice handler always reads latest values without re-creating
  const codeRef = useRef(code);
  const langRef = useRef(lang);
  useEffect(() => { codeRef.current = code; }, [code]);
  useEffect(() => { langRef.current = lang; }, [lang]);

  // ── Change 1: stop listening as soon as the final transcript fires,
  //    before the async fetch, so the mic is released immediately.
  const handleVoiceCommand = useCallback(async (command) => {
    // Stop recognition the moment we have a confirmed command
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setIsListening(false);
    setInterimTranscript("");

    setIsLoading(true);
    try {
      const response = await axios.post("http://localhost:3000/ai/voice-command", {
        command: command.toLowerCase(),
        currentCode: codeRef.current,
        language: langRef.current,
      });

      const result = response.data;

      if (result.type === "generate_code" || result.type === "modify_code") {
        setCode(result.code);
        setReview(JSON.stringify(result, null, 2));
      } else if (result.type === "full_review" || result.type === "review") {
        setReview(result.fullReviewData || result.review || JSON.stringify(result));
      } else if (result.type === "change_language") {
        setLang(result.language);
      } else if (result.type === "explanation") {
        setReview(result.response);
      } else {
        setReview(JSON.stringify(result, null, 2));
      }
    } catch (error) {
      const msg = error?.response?.data?.message || error?.message || "Unknown error";
      setReview(
        `❌ **Voice command failed**\n\n\`${msg}\`\n\nMake sure your backend is running at \`http://localhost:3000\`.`
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Speech recognition — initialized once because handleVoiceCommand is stable
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = false; // single-shot: stops automatically after a pause
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let finalTranscript = "";
      let interim = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interim += event.results[i][0].transcript;
        }
      }

      setInterimTranscript(interim);

      if (finalTranscript) {
        setTranscript(finalTranscript);
        setInterimTranscript("");
        handleVoiceCommand(finalTranscript);
      }
    };

    recognition.onerror = (e) => {
      console.error("Speech recognition error:", e.error);
      setIsListening(false);
      setInterimTranscript("");
    };

    recognition.onend = () => {
      // Only reset listening state here if handleVoiceCommand hasn't already
      setIsListening(false);
      setInterimTranscript("");
    };

    recognitionRef.current = recognition;
    return () => recognition.stop();
  }, [handleVoiceCommand]);

  const toggleVoice = () => {
    if (!recognitionRef.current) {
      alert("Speech recognition is not supported in your browser.");
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
      setInterimTranscript("");
    } else {
      setTranscript("");
      recognitionRef.current.start();
      setIsListening(true);
    }
  };

  async function reviewCode() {
    setIsLoading(true);
    try {
      const response = await axios.post("http://localhost:3000/ai/get-review", { code, lang });
      setReview(response.data);
    } catch (error) {
      const msg = error?.response?.data?.message || error?.message || "Unknown error";
      setReview(
        `❌ **Review failed**\n\n\`${msg}\`\n\nMake sure your backend is running at \`http://localhost:3000\`.`
      );
    } finally {
      setIsLoading(false);
    }
  }

  const parsed = parseReviewData(review);

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="app-header">
        <div className="header-logo">
          <span className="logo-icon">⟨/⟩</span>
          <span className="logo-text">
            CodeReview<span className="logo-accent">AI</span>
          </span>
        </div>
        <div className="header-controls">
          <select
            className="lang-select"
            value={lang}
            onChange={(e) => setLang(e.target.value)}
          >
            <option value="javascript">JavaScript</option>
            <option value="python">Python</option>
            <option value="java">Java</option>
            <option value="c">C</option>
            <option value="cpp">C++</option>
            <option value="html">HTML</option>
            <option value="css">CSS</option>
          </select>

          <button
            className={`btn-voice ${isListening ? "listening" : ""}`}
            onClick={toggleVoice}
            disabled={isLoading}
          >
            {isListening ? (
              <><span className="pulse-dot" /> Stop</>
            ) : (
              <><span>🎤</span> Voice</>
            )}
          </button>

          <button className="btn-review" onClick={reviewCode} disabled={isLoading}>
            {isLoading ? (
              <><span className="btn-spinner" /> Analyzing…</>
            ) : (
              "Review Code"
            )}
          </button>
        </div>
      </header>

      {/* Panels */}
      <main className="panels">
        {/* Left: Editor */}
        <section className="panel panel-editor">
          <div className="panel-topbar">
            <span className="panel-title">Editor</span>
            <span className="lang-pill">{lang}</span>
          </div>

          <div className="editor-scroll">
            <Editor
              value={code}
              onValueChange={setCode}
              highlight={(c) => {
                const grammar = prism.languages[lang] || prism.languages.javascript;
                return prism.highlight(c, grammar, lang);
              }}
              padding={16}
              style={{
                fontFamily: '"Fira Code", monospace',
                fontSize: 14,
                lineHeight: "1.7",
                minHeight: "100%",
                color: "#e2e8f0",
                outline: "none",
              }}
            />
          </div>

          {/* ── Change 2: voice overlay is now rendered outside the scrollable
               container and uses position:fixed so it never scrolls away.
               It covers only the left panel by matching its bounding box via CSS. */}
          {isListening && (
            <div className="voice-overlay">
              <span className="voice-overlay-label">● LISTENING</span>
              <div className="voice-overlay-anim">
                <span /><span /><span /><span /><span />
              </div>
              <p className="voice-overlay-interim">
                {interimTranscript || "Say your command…"}
              </p>
            </div>
          )}

          {transcript && !isListening && (
            <div className="transcript-bar">
              🎙️ <em>{transcript}</em>
            </div>
          )}
        </section>

        {/* Right: Output */}
        <section className="panel panel-output">
          <div className="panel-topbar">
            <span className="panel-title">Analysis</span>
            {review && !isLoading && (
              <button
                className="clear-btn"
                onClick={() => { setReview(""); setTranscript(""); }}
              >
                Clear
              </button>
            )}
          </div>
          <div className="output-scroll">
            {isLoading ? (
              <div className="loading-state">
                <div className="spinner" />
                <p className="loading-text">Analyzing your code…</p>
              </div>
            ) : !review ? (
              <div className="empty-state">
                <span className="empty-icon">🔍</span>
                <p>
                  Click <strong>Review Code</strong> or use <strong>Voice</strong> to get AI
                  feedback.
                </p>
              </div>
            ) : parsed.type === "json" ? (
              <CodeResponsePanel data={parsed.content} />
            ) : (
              <div className="markdown-output">
                <Markdown rehypePlugins={[rehypeHighlight]}>{parsed.content}</Markdown>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;