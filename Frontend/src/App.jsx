import { useState, useEffect, useRef } from "react";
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

function App() {
  const [lang, setLang] = useState("javascript");
  const [code, setCode] = useState(`// Sample Code
function sum() {
  return 1 + 1
}`);

  const [review, setReview] = useState(``);
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const recognitionRef = useRef(null);

  useEffect(() => {
    prism.highlightAll();
    
    // Initialize Speech Recognition
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;
      
      recognitionRef.current.onresult = (event) => {
        let finalTranscript = "";
        let interimTranscript = "";
        
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            finalTranscript += result[0].transcript;
          } else {
            interimTranscript += result[0].transcript;
          }
        }
        
        if (finalTranscript) {
          setTranscript(finalTranscript);
          handleVoiceCommand(finalTranscript);
        }
      };
      
      recognitionRef.current.onerror = (event) => {
        console.error("Speech recognition error:", event.error);
        setIsListening(false);
      };
      
      recognitionRef.current.onend = () => {
        setIsListening(false);
      };
    }
    
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, [lang, review]);

  const toggleVoice = () => {
    if (!recognitionRef.current) {
      alert("Speech recognition is not supported in your browser.");
      return;
    }
    
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      recognitionRef.current.start();
      setIsListening(true);
    }
  };

  async function handleVoiceCommand(command) {
    setIsLoading(true);
    // Send voice command to backend for NLP processing
    try {
      const response = await axios.post("http://localhost:3000/ai/voice-command", {
        command: command.toLowerCase(),
        currentCode: code,
        language: lang
      });
      
      const result = response.data;
      
      // Handle different command types
      if (result.type === "generate_code") {
        setCode(result.code);
      } else if (result.type === "modify_code") {
        setCode(result.code);
      } else if (result.type === "full_review") {
        // Show full review with time complexity, space complexity, etc.
        setReview(result.fullReviewData);
      } else if (result.type === "review" && result.fullReviewData) {
        setReview(result.fullReviewData);
      } else if (result.type === "review") {
        setReview(result.review);
      } else if (result.type === "change_language") {
        setLang(result.language);
      } else if (result.type === "explanation") {
        setReview(result.response);
      }
    } catch (error) {
      console.error("Error processing voice command:", error);
      setReview("Error: Failed to process voice command. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  async function reviewCode() {
    setIsLoading(true);
    try {
      const response = await axios.post("http://localhost:3000/ai/get-review", {
        code,
        lang,
      });
      setReview(response.data);
    } catch (error) {
      console.error("Error reviewing code:", error);
      setReview("Error: Failed to get review. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <>
      <main>
        <div className="left">
          <div className="code-container">
            <Editor
              value={code}
              onValueChange={setCode}
              highlight={(code) => {
                const grammar =
                  prism.languages[lang] || prism.languages.javascript;
                return prism.highlight(code, grammar, lang);
              }}
              padding={12}
              style={{
                fontFamily: '"Fira Code", "Fira Mono", monospace',
                fontSize: 15,
                lineHeight: "1.5",
                minHeight: "100%",
                width: "100%",
                outline: "none",
                color: "#e5e7eb",
                overflow: "auto",
                whiteSpace: "pre",
              }}
            />
          </div>
          <div className="button-box">
            <div className="language">
              <select value={lang} onChange={(e) => setLang(e.target.value)}>
                <option value="javascript">JavaScript</option>
                <option value="python">Python</option>
                <option value="java">Java</option>
                <option value="c">C</option>
                <option value="cpp">C++</option>
                <option value="html">HTML</option>
                <option value="css">CSS</option>
              </select>
            </div>
            <div onClick={toggleVoice} className={`voice-btn ${isListening ? 'listening' : ''}`}>
              {isListening ? "🎙️ Stop" : "🎤 Voice"}
            </div>
            <div onClick={reviewCode} className="review">
              Review
            </div>
          </div>
        </div>
        <div className="right markdown-body">
          {isLoading ? (
            <div className="loading-container">
              <div className="loader"></div>
              <p>Analyzing your code...</p>
            </div>
          ) : (
            <Markdown rehypePlugins={[rehypeHighlight]}>{review}</Markdown>
          )}
        </div>
      </main>
    </>
  );
}

export default App;
