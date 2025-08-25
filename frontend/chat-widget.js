/* -------------------------------------------------
   Configuration – adjust only the three constants.
   ------------------------------------------------- */
const PROXY_URL = "http://localhost:3001/api/chat"; // proxy endpoint
const PROXY_SHARED_SECRET = "darwin";               // must match backend .env
const DEFAULT_TEMPERATURE = 0.7;                    // optional – you can expose a UI control later

/* -------------------------------------------------
   UI helpers
   ------------------------------------------------- */
const toggleBtn   = document.getElementById("chat-toggle");
const modal       = document.getElementById("chat-modal");
const closeBtn    = document.getElementById("chat-close");
const sendBtn     = document.getElementById("chat-send");
const inputBox    = document.getElementById("chat-input");
const chatBody    = document.getElementById("chat-body");

/* Show / hide the modal */
function openChat()  { modal.classList.remove("hidden"); }
function closeChat() { modal.classList.add("hidden"); }

toggleBtn.addEventListener("click", openChat);
closeBtn.addEventListener("click", closeChat);

/* -------------------------------------------------
   Conversation buffer – keeps the whole history in the browser
   ------------------------------------------------- */
const conversation = [];   // each entry: { role: "user" | "assistant", content: "…" }

/* -------------------------------------------------
   Core chat logic – uses fetch streaming (OpenAI SSE format)
   ------------------------------------------------- */
async function sendMessage(userText) {
  // 1️⃣ UI: add user bubble
  addMessage(userText, "user");
  conversation.push({ role: "user", content: userText }); // <-- store it

  // Disable UI while we wait for the response
  inputBox.value = "";
  sendBtn.disabled = true;
  inputBox.disabled = true;

  // 2️⃣ Build payload – send the **entire** conversation so far
  const payload = {
    model: null,                     // let proxy fill DEFAULT_MODEL
    messages: [...conversation],    // <-- send everything
    temperature: DEFAULT_TEMPERATURE,
    stream: true
  };

  try {
    const response = await fetch(PROXY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Proxy-Secret": PROXY_SHARED_SECRET
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Proxy error ${response.status}: ${err}`);
    }

    // 3️⃣ Stream handling – OpenAI format: lines starting with "data: ..."
    const reader   = response.body.getReader();
    const decoder  = new TextDecoder();
    let assistantText = "";
    let leftover = "";               // buffer for an incomplete line

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      // Prepend any leftover fragment from the previous chunk
      const chunk = leftover + decoder.decode(value, { stream: true });
      const lines = chunk.split("\n");

      // The last element may be a partial line – keep it for the next iteration
      leftover = lines.pop();

      for (let line of lines) {
        line = line.trim();
        if (!line) continue;
        if (line.startsWith("data:")) {
          const json = line.substring(5).trim();
          if (json === "[DONE]") break;

          // Guard against malformed JSON (should rarely happen)
          let parsed;
          try {
            parsed = JSON.parse(json);
          } catch (e) {
            console.warn("[widget] ignored malformed JSON chunk:", json);
            continue;
          }

          const delta = parsed.choices?.[0]?.delta?.content ?? "";
          if (delta) {
            assistantText += delta;
            // Update the last assistant bubble (or create one)
            const last = chatBody.querySelector(".msg.assistant:last-child");
            if (last) {
              last.textContent = assistantText;
            } else {
              addMessage(assistantText, "assistant");
            }
            // Auto‑scroll
            chatBody.scrollTop = chatBody.scrollHeight;
          }
        }
      }
    }

    // If the stream ended with a partial line that actually contained data,
    // try to parse it one last time (defensive, usually not needed)
    if (leftover && leftover.trim().startsWith("data:")) {
      const json = leftover.substring(5).trim();
      if (json && json !== "[DONE]") {
        try {
          const parsed = JSON.parse(json);
          const delta = parsed.choices?.[0]?.delta?.content ?? "";
          if (delta) assistantText += delta;
        } catch (_) {}
      }
    }

    // Store the assistant reply so the next request has the full history
    if (assistantText) {
      conversation.push({ role: "assistant", content: assistantText });
    }

    // Ensure a final bubble exists (in case the model returned nothing)
    if (!chatBody.querySelector(".msg.assistant:last-child")) {
      addMessage(assistantText || "…", "assistant");
    }
  } catch (e) {
    console.error(e);
    addMessage(`❌ ${e.message}`, "assistant");
  } finally {
    // Re‑enable UI
    sendBtn.disabled = false;
    inputBox.disabled = false;
    inputBox.focus();
  }
}

/* UI helper to add a bubble */
function addMessage(text, role) {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.textContent = text;
  chatBody.appendChild(div);
  chatBody.scrollTop = chatBody.scrollHeight;
}

/* Send on button click or Enter key */
sendBtn.addEventListener("click", () => {
  const txt = inputBox.value.trim();
  if (txt) sendMessage(txt);
});
inputBox.addEventListener("keypress", e => {
  if (e.key === "Enter") {
    e.preventDefault();
    sendBtn.click();
  }
});