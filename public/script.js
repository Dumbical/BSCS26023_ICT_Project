const chatFeed = document.getElementById("chat");
const welcomeScreen = document.getElementById("welcome-screen");
const chatForm = document.getElementById("chat-form");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");
const newChatBtn = document.getElementById("new-chat-btn");
const sessionBadge = document.getElementById("session-badge");
const themeToggleBtn = document.getElementById("theme-toggle-btn");
const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const openSidebarBtn = document.getElementById("open-sidebar-btn");
const closeSidebarBtn = document.getElementById("close-sidebar-btn");

let sessionId = crypto.randomUUID();
let isRequestInFlight = false;

function updateSessionBadge() {
  sessionBadge.textContent = sessionId.slice(0, 8);
}

function getCurrentTimeLabel() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function autoResizeInput() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 150) + "px";
}

function toggleSidebar(open) {
  sidebar.classList.toggle("is-open", open);
  sidebarBackdrop.classList.toggle("is-open", open);
}

function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("dl-tutor-theme", theme);
}

function appendInlineFormattedText(parent, text) {
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }

    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      const code = document.createElement("code");
      code.textContent = token.slice(1, -1);
      parent.appendChild(code);
    } else if (token.startsWith("**") && token.endsWith("**")) {
      const strong = document.createElement("strong");
      strong.textContent = token.slice(2, -2);
      parent.appendChild(strong);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      const em = document.createElement("em");
      em.textContent = token.slice(1, -1);
      parent.appendChild(em);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function renderFormattedText(container, rawText) {
  container.textContent = "";
  const text = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!text) return;

  // Split around fenced code blocks first so paragraphs inside code aren't altered
  const segments = text.split(/(```[\s\S]*?```)/g);

  for (const segment of segments) {
    if (!segment.trim()) continue;

    if (segment.startsWith("```") && segment.endsWith("```")) {
      const inner = segment.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, "");
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = inner.trimEnd();
      pre.appendChild(code);
      container.appendChild(pre);
      continue;
    }

    const blocks = segment.trim().split(/\n{2,}/);
    for (const block of blocks) {
      const lines = block.split("\n").map((line) => line.trimEnd());
      const nonEmpty = lines.filter((line) => line.trim().length > 0);
      if (nonEmpty.length === 0) continue;

      const isBulletList = nonEmpty.every((line) => /^[-*]\s+/.test(line.trim()));
      const isOrderedList = nonEmpty.every((line) => /^\d+\.\s+/.test(line.trim()));

      if (isBulletList || isOrderedList) {
        const list = document.createElement(isBulletList ? "ul" : "ol");
        for (const line of nonEmpty) {
          const li = document.createElement("li");
          const cleaned = line.trim().replace(isBulletList ? /^[-*]\s+/ : /^\d+\.\s+/, "");
          appendInlineFormattedText(li, cleaned);
          list.appendChild(li);
        }
        container.appendChild(list);
        continue;
      }

      if (nonEmpty.length === 1 && /^#{1,3}\s+/.test(nonEmpty[0].trim())) {
        const headingText = nonEmpty[0].trim().replace(/^#{1,3}\s+/, "");
        const heading = document.createElement("h3");
        appendInlineFormattedText(heading, headingText);
        container.appendChild(heading);
        continue;
      }

      const p = document.createElement("p");
      nonEmpty.forEach((line, idx) => {
        if (idx > 0) p.appendChild(document.createElement("br"));
        appendInlineFormattedText(p, line);
      });
      container.appendChild(p);
    }
  }
}

function createCopyButton(getText) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "copy-btn";
  btn.textContent = "Copy response";

  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(getText());
      btn.textContent = "Copied!";
      setTimeout(() => {
        btn.textContent = "Copy response";
      }, 1600);
    } catch {
      btn.textContent = "Copy failed";
    }
  });

  return btn;
}

function createTypingIndicator() {
  const wrap = document.createElement("div");
  wrap.className = "typing-indicator";

  const dots = document.createElement("div");
  dots.className = "typing-dots";
  dots.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 3; i++) {
    dots.appendChild(document.createElement("span"));
  }

  const label = document.createElement("span");
  label.textContent = "Searching notes & thinking...";

  wrap.appendChild(dots);
  wrap.appendChild(label);
  return wrap;
}

function addMessage(text, who, options = {}) {
  welcomeScreen.classList.add("is-hidden");

  const row = document.createElement("div");
  row.className = "msg-row " + who;

  const avatar = document.createElement("div");
  avatar.className = "msg-avatar";
  avatar.textContent = who === "user" ? "You" : "AI";

  const bubbleWrap = document.createElement("div");
  bubbleWrap.className = "msg-bubble-wrap";

  const meta = document.createElement("div");
  meta.className = "msg-meta";

  const sender = document.createElement("span");
  sender.className = "msg-sender";
  sender.textContent = who === "user" ? "You" : "Deep Learning Tutor";

  const time = document.createElement("span");
  time.textContent = getCurrentTimeLabel();

  meta.appendChild(sender);
  meta.appendChild(time);

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";

  const content = document.createElement("div");
  content.className = "msg-content";

  let rawText = text;
  if (options.isLoading) {
    content.appendChild(createTypingIndicator());
  } else {
    renderFormattedText(content, text);
  }

  bubble.appendChild(content);
  bubbleWrap.appendChild(meta);
  bubbleWrap.appendChild(bubble);

  let copyBtn = null;
  if (who === "bot" && !options.isLoading) {
    copyBtn = createCopyButton(() => rawText);
    bubbleWrap.appendChild(copyBtn);
  }

  row.appendChild(avatar);
  row.appendChild(bubbleWrap);
  chatFeed.appendChild(row);
  chatFeed.scrollTop = chatFeed.scrollHeight;

  return {
    updateReply(newText, isError = false) {
      rawText = newText;
      row.classList.toggle("is-error", isError);
      renderFormattedText(content, newText);
      if (who === "bot" && !isError && !copyBtn) {
        copyBtn = createCopyButton(() => rawText);
        bubbleWrap.appendChild(copyBtn);
      }
      chatFeed.scrollTop = chatFeed.scrollHeight;
    }
  };
}

async function sendMessage(overrideText) {
  if (isRequestInFlight) return;

  const message = (overrideText !== undefined ? overrideText : input.value).trim();
  if (!message) return;

  isRequestInFlight = true;
  sendBtn.disabled = true;

  addMessage(message, "user");
  if (overrideText === undefined) {
    input.value = "";
    autoResizeInput();
  }

  const botMessage = addMessage("", "bot", { isLoading: true });

  try {
    const response = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: message, session_id: sessionId })
    });
    if (!response.ok) throw new Error("Server error " + response.status);
    const data = await response.json();
    botMessage.updateReply(data.answer, false);
  } catch (error) {
    botMessage.updateReply("Error: " + error.message, true);
  } finally {
    isRequestInFlight = false;
    sendBtn.disabled = false;
    input.focus();
  }
}

function startNewSession() {
  sessionId = crypto.randomUUID();
  updateSessionBadge();

  const messages = chatFeed.querySelectorAll(".msg-row");
  messages.forEach((node) => node.remove());
  welcomeScreen.classList.remove("is-hidden");
  toggleSidebar(false);
  input.focus();
}

// Event Listeners
chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  sendMessage();
});

input.addEventListener("input", autoResizeInput);

input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

newChatBtn.addEventListener("click", startNewSession);

themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") || "dark";
  setTheme(current === "dark" ? "light" : "dark");
});

openSidebarBtn.addEventListener("click", () => toggleSidebar(true));
closeSidebarBtn.addEventListener("click", () => toggleSidebar(false));
sidebarBackdrop.addEventListener("click", () => toggleSidebar(false));

document.querySelectorAll("[data-prompt]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const promptText = btn.getAttribute("data-prompt");
    toggleSidebar(false);
    sendMessage(promptText);
  });
});

// Initialize
const savedTheme = localStorage.getItem("dl-tutor-theme");
if (savedTheme === "light" || savedTheme === "dark") {
  setTheme(savedTheme);
}
updateSessionBadge();
input.focus();
