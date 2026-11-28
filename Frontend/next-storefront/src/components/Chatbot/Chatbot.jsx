"use client";
import React, { useState, useEffect, useRef, useCallback } from "react";
import { getCurrentCustomer } from "../../lib/medusa-auth";

const MEDUSA_URL = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
const PUB_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";

const hdrs = {
  "Content-Type": "application/json",
  ...(PUB_KEY ? { "x-publishable-api-key": PUB_KEY } : {}),
};

export default function Chatbot() {
  const [isOpen, setIsOpen]           = useState(false);
  const [activeTab, setActiveTab]     = useState("bot");
  const [mobileVp, setMobileVp]       = useState({ isMobile: false, height: 0, offsetTop: 0 });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncViewport = () => {
      const vv = window.visualViewport;
      const isMobile = window.innerWidth < 640;
      setMobileVp({
        isMobile,
        height: vv ? vv.height : window.innerHeight,
        offsetTop: vv ? vv.offsetTop : 0,
      });
    };
    syncViewport();
    window.addEventListener("resize", syncViewport);
    window.visualViewport?.addEventListener("resize", syncViewport);
    window.visualViewport?.addEventListener("scroll", syncViewport);
    return () => {
      window.removeEventListener("resize", syncViewport);
      window.visualViewport?.removeEventListener("resize", syncViewport);
      window.visualViewport?.removeEventListener("scroll", syncViewport);
    };
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (mobileVp.isMobile && isOpen) {
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = "";
      };
    }
  }, [mobileVp.isMobile, isOpen]);

  // Auth
  const [customer, setCustomer]       = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Messages
  const [botMessages, setBotMessages]     = useState([]);
  const [agentMessages, setAgentMessages] = useState([]);

  const [input, setInput]             = useState("");
  const [loading, setLoading]         = useState(false);
  const [handoffDone, setHandoffDone] = useState(false);
  const [agentStatus, setAgentStatus] = useState("idle");
  const [unreadAgent, setUnreadAgent] = useState(0);

  // Agent Support pre-chat enquiry form
  const [agentName, setAgentName]               = useState("");
  const [agentEmail, setAgentEmail]             = useState("");
  const [agentEnquiry, setAgentEnquiry]         = useState("");
  const [agentFormError, setAgentFormError]     = useState("");
  const [agentFormLoading, setAgentFormLoading] = useState(false);
  const [agentFormSubmitted, setAgentFormSubmitted] = useState(false);

  const [sessionId] = useState(() => {
    if (typeof window !== "undefined") {
      const existing = window.sessionStorage.getItem("safina_chat_session");
      if (existing) return existing;
      const created = "user-" + Math.random().toString(36).substring(2, 10);
      window.sessionStorage.setItem("safina_chat_session", created);
      return created;
    }
    return "user-" + Math.random().toString(36).substring(2, 10);
  });

  const botEndRef   = useRef(null);
  const agentEndRef = useRef(null);
  const inputRef    = useRef(null);
  const botScrollRef   = useRef(null);
  const agentScrollRef = useRef(null);

  // ─── Fetch Customer ─────────────────────────────────────────────────
  useEffect(() => {
    if (isOpen && authLoading) {
      getCurrentCustomer()
        .then((c) => {
          setCustomer(c);
          if (c) {
            const fullName = `${c.first_name || ""} ${c.last_name || ""}`.trim();
            if (fullName) setAgentName((prev) => prev || fullName);
            if (c.email) setAgentEmail((prev) => prev || c.email);
          }
          setAuthLoading(false);
        })
        .catch(() => setAuthLoading(false));
    }
  }, [isOpen, authLoading]);

  // ─── Auto-scroll helper ─────────────────────────────────────────────
  const scrollToBottom = useCallback((tab) => {
    requestAnimationFrame(() => {
      if (tab === "bot" && botScrollRef.current) {
        botScrollRef.current.scrollTop = botScrollRef.current.scrollHeight;
      } else if (tab === "agent" && agentScrollRef.current) {
        agentScrollRef.current.scrollTop = agentScrollRef.current.scrollHeight;
      }
    });
  }, []);

  useEffect(() => { if (isOpen) scrollToBottom(activeTab); }, [botMessages, agentMessages, activeTab, isOpen, scrollToBottom]);
  useEffect(() => { if (isOpen) setTimeout(() => inputRef.current?.focus(), 100); }, [activeTab, isOpen]);

  // ─── Polling ────────────────────────────────────────────────────────
  const syncMessages = useCallback(async () => {
    if (!isOpen) return;
    try {
      const res = await fetch(
        `${MEDUSA_URL}/store/chat?session_id=${sessionId}`,
        { headers: PUB_KEY ? { "x-publishable-api-key": PUB_KEY } : {} }
      );
      if (!res.ok) return;
      const { messages } = await res.json();
      if (!messages?.length) return;

      const dbBotReplies = messages.filter(m => m.sender_type === "bot").map(m => ({ role: "assistant", content: m.content }));
      const dbAgentReplies = messages.filter(m => m.sender_type === "human_agent").map(m => ({ role: "assistant", content: m.content, isAgent: true }));

      setBotMessages(prev => {
        const localBotReplies = prev.filter(m => m.role === "assistant");
        if (dbBotReplies.length > localBotReplies.length) {
          const newReplies = dbBotReplies.slice(localBotReplies.length);
          return [...prev, ...newReplies];
        }
        return prev;
      });

      setAgentMessages(prev => {
        const localAgentReplies = prev.filter(m => m.role === "assistant" && m.isAgent);
        if (dbAgentReplies.length > localAgentReplies.length) {
          if (activeTab === "bot") setUnreadAgent(u => u + (dbAgentReplies.length - localAgentReplies.length));
          if (agentStatus !== "connected") setAgentStatus("connected");
          const newReplies = dbAgentReplies.slice(localAgentReplies.length);
          return [...prev, ...newReplies];
        }
        return prev;
      });
    } catch (_) {}
  }, [isOpen, sessionId, activeTab, agentStatus]);

  useEffect(() => {
    if (!isOpen) return;
    const id = setInterval(syncMessages, 2500);
    return () => clearInterval(id);
  }, [isOpen, syncMessages]);

  // ─── Tab Switch ─────────────────────────────────────────────────────
  const switchTab = (tab) => {
    setActiveTab(tab);
    if (tab === "agent") {
      setUnreadAgent(0);
    }
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  // ─── Agent Pre-Chat Enquiry Submit ──────────────────────────────────
  const handleAgentEnquirySubmit = async (e) => {
    e.preventDefault();
    if (agentFormLoading) return;

    const trimmedName = agentName.trim();
    const trimmedEmail = agentEmail.trim();
    const trimmedEnquiry = agentEnquiry.trim();

    if (!trimmedName || !trimmedEmail || !trimmedEnquiry) {
      setAgentFormError("Please fill in your name, email, and message.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setAgentFormError("Please enter a valid email address.");
      return;
    }

    setAgentFormError("");
    setAgentFormLoading(true);
    setAgentStatus("connecting");

    const displayCustomerName = `${trimmedName} (${trimmedEmail})`;

    try {
      const handoffRes = await fetch(`${MEDUSA_URL}/store/chat/handoff`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({
          session_id: sessionId,
          customer_id: customer?.id || null,
          customer_name: displayCustomerName,
        }),
      });
      if (!handoffRes.ok) throw new Error("Unable to connect to support.");

      const msgRes = await fetch(`${MEDUSA_URL}/store/chat`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({
          session_id: sessionId,
          message: `Name: ${trimmedName}\nEmail: ${trimmedEmail}\n\n${trimmedEnquiry}`,
          history: [],
          customer_id: customer?.id || null,
          customer_name: displayCustomerName,
          is_agent: true,
        }),
      });
      if (!msgRes.ok) throw new Error("Unable to send your enquiry.");

      setHandoffDone(true);
      setAgentStatus("connected");
      setAgentFormSubmitted(true);
      setAgentMessages([
        { role: "user", content: trimmedEnquiry },
        {
          role: "system",
          content: `Thank you, ${trimmedName}. Your enquiry has been sent to our support team — an agent will respond here shortly. You can continue the conversation below.`,
        },
      ]);
      setAgentEnquiry("");
      setTimeout(() => inputRef.current?.focus(), 80);
    } catch (err) {
      setAgentStatus("idle");
      setAgentFormError(err?.message || "Could not submit your enquiry. Please try again.");
    } finally {
      setAgentFormLoading(false);
    }
  };

  // ─── Send Message ───────────────────────────────────────────────────
  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const text = input.trim();
    setInput("");
    setLoading(true);

    const payload = {
      session_id: sessionId,
      message: text,
      history: activeTab === "bot" ? botMessages : [],
      customer_id: customer?.id || null,
      customer_name: customer ? `${customer.first_name || ""} ${customer.last_name || ""}`.trim() : "Guest Visitor",
    };

    if (activeTab === "bot") {
      setBotMessages(prev => [...prev, { role: "user", content: text }]);
      try {
        const res = await fetch(`${MEDUSA_URL}/store/chat`, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "API request failed");

        if (data.status !== "agent_active") {
          setBotMessages(prev => [...prev, { role: "assistant", content: data.answer || "I'm here to help! Could you please rephrase that?" }]);
        }
      } catch (err) {
        setBotMessages(prev => [...prev, { role: "system", content: err?.message || "Error connecting to AI Assistant." }]);
      }
    } else {
      setAgentMessages(prev => [...prev, { role: "user", content: text }]);
      try {
        await fetch(`${MEDUSA_URL}/store/chat`, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({ ...payload, is_agent: true }),
        });
      } catch (err) {
        setAgentMessages(prev => [...prev, { role: "system", content: "Error sending message." }]);
      }
    }

    setLoading(false);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const isBot = activeTab === "bot";

  // ─── Render ─────────────────────────────────────────────────────────
  return (
    <>
      {/* Floating button (hidden on mobile when chat is open full-screen) */}
      {!(mobileVp.isMobile && isOpen) && (
        <div style={S.fabWrap}>
          <button onClick={() => setIsOpen(!isOpen)} style={{...S.fab, transform: isOpen ? "scale(0.9)" : "scale(1)"}}>
            {isOpen ? (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            ) : (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            )}
          </button>
          {!isOpen && unreadAgent > 0 && <div style={S.badge}>{unreadAgent}</div>}
        </div>
      )}

      {isOpen && (
        <div
          style={
            mobileVp.isMobile
              ? {
                  ...S.window,
                  top: `${mobileVp.offsetTop}px`,
                  bottom: "auto",
                  left: 0,
                  right: 0,
                  width: "100vw",
                  maxWidth: "100vw",
                  height: `${mobileVp.height}px`,
                  maxHeight: `${mobileVp.height}px`,
                  borderRadius: 0,
                }
              : S.window
          }
        >
          {/* Header */}
          <div style={S.header}>
            <div style={S.headerTop}>
              <div style={S.headerTitle}>
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: "600", letterSpacing: "0.02em" }}>Safina Carpets Assistant</h3>
                <div style={S.statusLine}>
                  <div style={S.statusDot}/>
                  <span>
                    {isBot
                      ? "AI Assistant"
                      : agentStatus === "connected"
                      ? "Live Agent"
                      : agentStatus === "connecting"
                      ? "Connecting..."
                      : "Support Desk"}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close chat"
                style={S.closeBtn}
              >
                ×
              </button>
            </div>
            <div style={S.tabRow}>
              <button onClick={() => switchTab("bot")} style={{ ...S.tabBtn, ...(isBot ? S.activeTab : S.inactiveTab) }}>AI Bot</button>
              <button onClick={() => switchTab("agent")} style={{ ...S.tabBtn, ...(!isBot ? S.activeTab : S.inactiveTab), position: "relative" }}>
                Agent Support
                {unreadAgent > 0 && <span style={S.tabBadge}>{unreadAgent}</span>}
              </button>
            </div>
          </div>

          {/* Body */}
          <>
            {/* Two separate scroll panels — only one visible at a time */}
            <div style={S.panelsWrap}>
              {/* Bot panel */}
              <div ref={botScrollRef} data-lenis-prevent style={{ ...S.panel, display: isBot ? "flex" : "none" }} onWheel={(e) => e.stopPropagation()}>
                {botMessages.length === 0 ? (
                  <div style={S.welcome}>
                    <div style={S.welcomeIcon}>✨</div>
                    <div style={S.welcomeText}>
                      Hi {customer?.first_name || ""}! I&apos;m the Safina Carpets AI Assistant.<br/>How can I help you today?
                    </div>
                  </div>
                ) : (
                  botMessages.map((msg, i) => <Bubble key={`b-${i}`} msg={msg} />)
                )}
                {isBot && loading && <Typing />}
                <div ref={botEndRef} />
              </div>

              {/* Agent panel */}
              <div ref={agentScrollRef} data-lenis-prevent style={{ ...S.panel, display: !isBot ? "flex" : "none" }} onWheel={(e) => e.stopPropagation()}>
                {!agentFormSubmitted ? (
                  <form onSubmit={handleAgentEnquirySubmit} style={S.enquiryCard}>
                    <div style={{ fontSize: "24px", marginBottom: "6px" }}>👨‍💼</div>
                    <h4 style={S.enquiryTitle}>Connect with Agent Support</h4>
                    <p style={S.enquirySubtitle}>
                      Please share your details and enquiry so a Safina Carpets specialist can assist you.
                    </p>

                    <label style={S.enquiryLabel}>
                      Name
                      <input
                        type="text"
                        value={agentName}
                        onChange={(e) => setAgentName(e.target.value)}
                        placeholder="Your full name"
                        disabled={agentFormLoading}
                        style={S.enquiryInput}
                      />
                    </label>

                    <label style={S.enquiryLabel}>
                      Email
                      <input
                        type="email"
                        value={agentEmail}
                        onChange={(e) => setAgentEmail(e.target.value)}
                        placeholder="you@example.com"
                        disabled={agentFormLoading}
                        style={S.enquiryInput}
                      />
                    </label>

                    <label style={S.enquiryLabel}>
                      Message / Enquiry
                      <textarea
                        rows={3}
                        value={agentEnquiry}
                        onChange={(e) => setAgentEnquiry(e.target.value)}
                        placeholder="How can our team help you today?"
                        disabled={agentFormLoading}
                        style={{ ...S.enquiryInput, resize: "none", fontFamily: "inherit" }}
                      />
                    </label>

                    {agentFormError && (
                      <div style={S.enquiryError}>{agentFormError}</div>
                    )}

                    <button
                      type="submit"
                      disabled={agentFormLoading}
                      style={{ ...S.enquirySubmitBtn, opacity: agentFormLoading ? 0.7 : 1 }}
                    >
                      {agentFormLoading ? "Submitting..." : "Submit Enquiry & Start Chat"}
                    </button>
                  </form>
                ) : (
                  agentMessages.map((msg, i) => <Bubble key={`a-${i}`} msg={msg} />)
                )}
                {!isBot && loading && <Typing />}
                <div ref={agentEndRef} />
              </div>
            </div>

            {/* Input */}
            {(isBot || agentFormSubmitted) && (
              <div style={S.inputBox}>
                <input
                  ref={inputRef}
                  style={S.input}
                  placeholder={isBot ? "Ask the AI Assistant..." : "Message agent..."}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={onKeyDown}
                  disabled={loading}
                />
                <button
                  style={{...S.sendBtn, opacity: loading || !input.trim() ? 0.6 : 1}}
                  onClick={sendMessage}
                  disabled={loading || !input.trim()}
                >
                  Send
                </button>
              </div>
            )}
          </>
        </div>
      )}

      <style>{`
        @keyframes chatPopIn {
          from { opacity: 0; transform: translateY(10px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes pulse {
          0% { transform: scale(0.95); opacity: 0.5; }
          50% { transform: scale(1.1); opacity: 1; }
          100% { transform: scale(0.95); opacity: 0.5; }
        }
        @keyframes bounce {
          0%, 80%, 100% { transform: translateY(0); }
          40% { transform: translateY(-4px); }
        }
        /* Force scrollbar to work inside chatbot panels */
        .safina-chat-scroll {
          overflow-y: auto !important;
          scrollbar-width: thin !important;
          -ms-overflow-style: auto !important;
        }
        .safina-chat-scroll::-webkit-scrollbar {
          display: block !important;
          width: 4px !important;
        }
        .safina-chat-scroll::-webkit-scrollbar-thumb {
          background: rgba(0,0,0,0.15);
          border-radius: 4px;
        }
        .safina-chat-scroll::-webkit-scrollbar-track {
          background: transparent;
        }
      `}</style>
    </>
  );
}

/* ─── Sub-components ─────────────────────────────────────────────────── */

function Bubble({ msg }) {
  if (msg.role === "system") {
    return <div style={{ textAlign: "center", fontSize: "12px", color: "#888", margin: "8px 0" }}>{msg.content}</div>;
  }
  const isUser = msg.role === "user";
  return (
    <div style={{ display: "flex", justifyContent: isUser ? "flex-end" : "flex-start", marginBottom: "12px" }}>
      <div style={{
        padding: "12px 16px",
        maxWidth: "80%",
        whiteSpace: "pre-wrap",
        fontSize: "13.5px",
        lineHeight: "1.5",
        wordWrap: "break-word",
        borderRadius: "18px",
        boxShadow: isUser ? "0 2px 8px rgba(134, 10, 12, 0.18)" : "0 1px 3px rgba(0,0,0,0.05)",
        backgroundColor: isUser ? "#860A0C" : "white",
        color: isUser ? "white" : "#262626",
        border: isUser ? "none" : "1px solid rgba(0,0,0,0.07)",
        borderBottomRightRadius: isUser ? "4px" : "18px",
        borderBottomLeftRadius: isUser ? "18px" : "4px",
      }}>
        {msg.isAgent && <div style={{fontSize:"10px", color:"#860A0C", marginBottom:"4px", fontWeight:"600", letterSpacing:"0.06em"}}>LIVE AGENT</div>}
        {msg.content}
      </div>
    </div>
  );
}

function Typing() {
  return (
    <div style={{ display: "flex", alignItems: "center", padding: "12px 16px" }}>
      <div style={{ display: "flex", gap: "4px" }}>
        <div style={{ ...dotStyle, animationDelay: "0ms" }} />
        <div style={{ ...dotStyle, animationDelay: "150ms" }} />
        <div style={{ ...dotStyle, animationDelay: "300ms" }} />
      </div>
    </div>
  );
}

const dotStyle = {
  width: "6px", height: "6px", backgroundColor: "#860A0C", borderRadius: "50%",
  animation: "bounce 1.4s infinite ease-in-out both",
};

/* ─── Styles ─────────────────────────────────────────────────────────── */
const S = {
  fabWrap: {
    position: "fixed", bottom: "16px", right: "16px", zIndex: 1040,
  },
  fab: {
    width: "52px", height: "52px", borderRadius: "50%",
    background: "linear-gradient(135deg, #860A0C 0%, #5c070b 100%)",
    color: "white", border: "1px solid rgba(255,255,255,0.18)", cursor: "pointer",
    display: "flex", alignItems: "center", justifyContent: "center",
    boxShadow: "0 8px 24px rgba(134, 10, 12, 0.38)",
    transition: "transform 0.2s ease, box-shadow 0.2s ease",
  },
  badge: {
    position: "absolute", top: "-4px", right: "-4px",
    backgroundColor: "#FF3B30", color: "white", borderRadius: "50%",
    padding: "4px 8px", fontSize: "12px", fontWeight: "bold",
    boxShadow: "0 2px 5px rgba(0,0,0,0.2)",
  },
  window: {
    position: "fixed", bottom: "78px", right: "12px",
    width: "380px", maxWidth: "calc(100vw - 24px)", height: "540px", maxHeight: "calc(100dvh - 148px)",
    backgroundColor: "white", borderRadius: "20px",
    boxShadow: "0 18px 48px rgba(0,0,0,0.22)", border: "1px solid rgba(0,0,0,0.08)",
    display: "flex", flexDirection: "column", overflow: "hidden",
    zIndex: 1050,
    animation: "chatPopIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  },
  header: {
    background: "linear-gradient(135deg, #860A0C 0%, #580814 55%, #3b0818 100%)",
    color: "white", padding: "0", flexShrink: 0,
  },
  headerTop: {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "18px 20px 12px 20px",
  },
  closeBtn: {
    background: "rgba(255,255,255,0.12)",
    border: "none",
    color: "white",
    width: "28px",
    height: "28px",
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "18px",
    lineHeight: 1,
    cursor: "pointer",
  },
  headerTitle: { display: "flex", flexDirection: "column" },
  statusLine: {
    display: "flex", alignItems: "center", gap: "6px",
    fontSize: "12px", marginTop: "4px", opacity: 0.9,
  },
  statusDot: {
    width: "8px", height: "8px", borderRadius: "50%",
    backgroundColor: "#4caf50", animation: "pulse 2s infinite",
  },
  tabRow: {
    display: "flex", borderTop: "1px solid rgba(255,255,255,0.1)",
    backgroundColor: "rgba(0,0,0,0.1)",
  },
  tabBtn: {
    flex: 1, padding: "12px 0", border: "none", background: "transparent",
    color: "white", fontSize: "13px", fontWeight: "500", cursor: "pointer",
    transition: "background 0.2s",
  },
  activeTab: { backgroundColor: "rgba(255,255,255,0.15)", borderBottom: "3px solid white" },
  inactiveTab: { opacity: 0.7, borderBottom: "3px solid transparent" },
  tabBadge: {
    position: "absolute", top: "8px", right: "12px",
    backgroundColor: "#FF3B30", color: "white", borderRadius: "10px",
    padding: "2px 6px", fontSize: "10px", fontWeight: "bold",
  },

  /* ── KEY FIX: panelsWrap fills remaining space, panels scroll independently ── */
  panelsWrap: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#F3F5F6",
  },
  panel: {
    position: "absolute",
    inset: 0,              /* fill entire panelsWrap */
    overflowY: "auto",
    overscrollBehavior: "contain",
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    /* Re-enable scrollbar that globals.css kills */
    scrollbarWidth: "thin",
    msOverflowStyle: "auto",
    WebkitOverflowScrolling: "touch",
  },

  welcome: {
    display: "flex", flexDirection: "column", alignItems: "center",
    textAlign: "center", padding: "20px", color: "#666", marginTop: "20px",
  },
  welcomeIcon: { fontSize: "32px", marginBottom: "12px" },
  welcomeText: { fontSize: "14px", lineHeight: "1.4" },

  loginPrompt: {
    flex: 1, display: "flex", flexDirection: "column",
    alignItems: "center", justifyContent: "center",
    padding: "30px", textAlign: "center", backgroundColor: "#F3F5F6",
  },
  enquiryCard: {
    backgroundColor: "white",
    border: "1px solid rgba(0,0,0,0.08)",
    borderRadius: "16px",
    padding: "18px",
    boxShadow: "0 4px 16px rgba(0,0,0,0.04)",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  },
  enquiryTitle: {
    margin: 0,
    fontSize: "15px",
    fontWeight: "600",
    color: "#1f2937",
  },
  enquirySubtitle: {
    margin: "0 0 4px 0",
    fontSize: "12.5px",
    lineHeight: "1.45",
    color: "#6b7280",
  },
  enquiryLabel: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    fontSize: "11.5px",
    fontWeight: "600",
    color: "#374151",
  },
  enquiryInput: {
    width: "100%",
    boxSizing: "border-box",
    padding: "9px 12px",
    border: "1px solid #e4e4e7",
    borderRadius: "10px",
    outline: "none",
    fontSize: "16px",
    backgroundColor: "#f8f9fa",
    color: "#1f2937",
  },
  enquiryError: {
    fontSize: "12px",
    color: "#b91c1c",
    backgroundColor: "#fef2f2",
    border: "1px solid #fecaca",
    borderRadius: "8px",
    padding: "7px 10px",
  },
  enquirySubmitBtn: {
    background: "linear-gradient(135deg, #860A0C 0%, #580814 100%)",
    color: "white",
    border: "none",
    padding: "11px 16px",
    borderRadius: "12px",
    fontSize: "13.5px",
    fontWeight: "500",
    cursor: "pointer",
    marginTop: "4px",
    boxShadow: "0 3px 10px rgba(134, 10, 12, 0.22)",
  },

  inputBox: {
    display: "flex", alignItems: "center", borderTop: "1px solid #ececec",
    padding: "10px 14px calc(10px + env(safe-area-inset-bottom)) 14px", backgroundColor: "white", flexShrink: 0,
  },
  input: {
    flex: 1, padding: "11px 16px", border: "1px solid #e4e4e7",
    borderRadius: "22px", outline: "none", fontSize: "16px",
    backgroundColor: "#f5f6f8", color: "#1f2937", transition: "border 0.2s, background-color 0.2s",
  },
  sendBtn: {
    background: "linear-gradient(135deg, #860A0C 0%, #580814 100%)",
    color: "white", border: "none", padding: "11px 20px",
    borderRadius: "22px", marginLeft: "8px", fontSize: "13.5px",
    fontWeight: "500", cursor: "pointer", transition: "all 0.2s ease",
    boxShadow: "0 3px 10px rgba(134, 10, 12, 0.22)",
  },
};
