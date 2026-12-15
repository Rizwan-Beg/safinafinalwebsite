"use client";
import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getCurrentCustomer } from "../../lib/medusa-auth";
import MarkdownMessage from "./MarkdownMessage";

const MEDUSA_URL = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
const PUB_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";

const hdrs = {
  "Content-Type": "application/json",
  ...(PUB_KEY ? { "x-publishable-api-key": PUB_KEY } : {}),
};

async function compressImageToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read selected image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const maxDim = 1024;
        const scale = Math.max(img.width, img.height) > maxDim ? maxDim / Math.max(img.width, img.height) : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.84));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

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
  const [pendingImage, setPendingImage] = useState(null);
  const [roomContext, setRoomContext] = useState(null);
  const [activePrefs, setActivePrefs] = useState({});
  const [suggestedFollowups, setSuggestedFollowups] = useState([
    "Traditional rugs for a living room",
    "Show rugs under ₹50,000",
    "Which rug makes a room look bigger?",
  ]);
  const [handoffDone, setHandoffDone] = useState(false);
  const [agentStatus, setAgentStatus] = useState("idle");
  const [unreadAgent, setUnreadAgent] = useState(0);

  const pathname = usePathname();
  const selectedProductId = React.useMemo(() => {
    const m = pathname?.match(/^\/purchase\/([^/?#]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  }, [pathname]);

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
      const rand =
        typeof window.crypto?.randomUUID === "function"
          ? window.crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 12)}`;
      const created = `user-${rand}`;
      window.sessionStorage.setItem("safina_chat_session", created);
      return created;
    }
    return `user-${Math.random().toString(36).substring(2, 12)}`;
  });

  // Restore structured bot messages & room context across page navigation/reloads
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(`safina_chat_ui_${sessionId}`);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (Array.isArray(saved.botMessages) && saved.botMessages.length > 0) {
        setBotMessages(saved.botMessages);
      }
      if (saved.roomContext) setRoomContext(saved.roomContext);
      if (saved.activePrefs) setActivePrefs(saved.activePrefs);
      if (Array.isArray(saved.suggestedFollowups) && saved.suggestedFollowups.length > 0) {
        setSuggestedFollowups(saved.suggestedFollowups);
      }
    } catch {
      // Ignore storage parse errors
    }
  }, [sessionId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const compactMsgs = botMessages.slice(-20).map((m) => ({ ...m, imagePreview: undefined }));
      window.sessionStorage.setItem(
        `safina_chat_ui_${sessionId}`,
        JSON.stringify({
          botMessages: compactMsgs,
          roomContext,
          activePrefs,
          suggestedFollowups,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [sessionId, botMessages, roomContext, activePrefs, suggestedFollowups]);

  const botEndRef   = useRef(null);
  const agentEndRef = useRef(null);
  const inputRef    = useRef(null);
  const fileInputRef = useRef(null);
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
        if (prev.length === 0 && dbBotReplies.length > 0) {
          return dbBotReplies;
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

  // ─── Image Upload & Memory Controls ─────────────────────────────────
  const handleImagePick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const b64 = await compressImageToBase64(file);
      setPendingImage({ name: file.name, dataUrl: b64 });
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem("safina_vizdeck_pending_room", b64);
        } catch {
          // Ignore storage quota errors
        }
      }
      setTimeout(() => inputRef.current?.focus(), 60);
    } catch (err) {
      setBotMessages((prev) => [
        ...prev,
        { role: "system", content: err?.message || "Could not process selected image." },
      ]);
    }
  };

  const handleClearMemory = async () => {
    try {
      await fetch(`${MEDUSA_URL}/store/chat?session_id=${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
        headers: PUB_KEY ? { "x-publishable-api-key": PUB_KEY } : {},
      });
    } catch {
      // Ignore network errors on reset
    }
    setRoomContext(null);
    setActivePrefs({});
    setPendingImage(null);
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(`safina_chat_ui_${sessionId}`);
      window.sessionStorage.removeItem("safina_vizdeck_pending_room");
    }
    setBotMessages([
      { role: "system", content: "Session preferences & room context cleared." },
    ]);
    setSuggestedFollowups([
      "Traditional rugs for a living room",
      "Find a rug for a beige sofa and marble floor",
      "Show premium wool rugs under ₹50,000",
    ]);
  };

  // ─── Send Message ───────────────────────────────────────────────────
  const sendMessage = async (overrideText = null, feedbackPayload = null) => {
    const rawText = typeof overrideText === "string" ? overrideText : input;
    const hasImg = Boolean(pendingImage?.dataUrl) && !overrideText;
    if ((!rawText.trim() && !hasImg && !feedbackPayload) || loading) return;

    const text = rawText.trim() || (hasImg ? "Which Safina rug would make this room look most harmonious and luxurious?" : "Show other options");
    if (typeof overrideText !== "string") setInput("");
    const imageToSend = hasImg ? pendingImage.dataUrl : null;
    if (hasImg) setPendingImage(null);
    setLoading(true);

    const payload = {
      session_id: sessionId,
      message: text,
      history: activeTab === "bot" ? botMessages.map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.content || "" })) : [],
      customer_id: customer?.id || null,
      customer_name: customer ? `${customer.first_name || ""} ${customer.last_name || ""}`.trim() : "Guest Visitor",
      ...(imageToSend ? { image_base64: imageToSend } : {}),
      ...(selectedProductId ? { selected_product_id: selectedProductId } : {}),
      ...(feedbackPayload ? { feedback: feedbackPayload } : {}),
    };

    if (activeTab === "bot") {
      setBotMessages(prev => [...prev, { role: "user", content: text, imagePreview: imageToSend }]);
      try {
        const res = await fetch(`${MEDUSA_URL}/store/chat`, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "API request failed");

        if (data.room_analysis_summary) setRoomContext(data.room_analysis_summary);
        if (data.active_preferences) setActivePrefs(data.active_preferences);
        if (Array.isArray(data.suggested_followups) && data.suggested_followups.length > 0) {
          setSuggestedFollowups(data.suggested_followups);
        }

        if (data.status !== "agent_active") {
          const messageText =
            data.message || data.answer || "I'm here to help! Could you please rephrase that?";
          const productList = Array.isArray(data.products)
            ? data.products
            : data.recommended_products || [];
          const actionList = Array.isArray(data.actions)
            ? data.actions
            : data.handoff_action?.actions || [];

          setBotMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              content: messageText,
              products: productList,
              recommended_products: productList,
              actions: actionList,
              metadata: data.metadata || null,
              comparison: data.comparison || null,
              room_analysis_summary: data.room_analysis_summary || null,
              handoff_action:
                data.handoff_action || (actionList.length > 0 ? { actions: actionList } : null),
            },
          ]);
        }
      } catch (err) {
        setBotMessages(prev => [...prev, { role: "system", content: err?.message || "Error connecting to AI Assistant." }]);
      }
    } else {
      setAgentMessages(prev => [...prev, { role: "user", content: text }]);
      try {
        const res = await fetch(`${MEDUSA_URL}/store/chat`, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({ ...payload, is_agent: true }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Could not deliver message to support.");
        }
      } catch (err) {
        setAgentMessages(prev => [...prev, { role: "system", content: err?.message || "Error sending message." }]);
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
                {(roomContext || selectedProductId || activePrefs?.budget_max_inr || activePrefs?.preferred_styles?.length > 0) && (
                  <div style={S.contextStrip}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", alignItems: "center", flex: 1 }}>
                      {roomContext && (
                        <span style={S.contextBadge}>
                          📷 {roomContext.mode === "rug" ? "Rug photo active" : `${roomContext.room_type || "Room"} (${roomContext.recommended_size || "custom"})`}
                        </span>
                      )}
                      {selectedProductId && (
                        <span style={S.contextBadge}>Viewing piece</span>
                      )}
                      {(activePrefs?.budget || activePrefs?.budget_max_inr) && (
                        <span style={S.contextBadge}>≤ ₹{Number(activePrefs.budget || activePrefs.budget_max_inr).toLocaleString("en-IN")}</span>
                      )}
                    </div>
                    <button type="button" onClick={handleClearMemory} style={S.clearMemBtn} title="Clear session memory">
                      Reset
                    </button>
                  </div>
                )}

                {botMessages.length === 0 ? (
                  <div style={S.welcome}>
                    <div style={S.welcomeIcon}>✨</div>
                    <div style={S.welcomeText}>
                      Hi {customer?.first_name || ""}! I&apos;m Safina Carpets&apos; AI Rug Consultant.<br/>
                      Upload a room photo or describe your space for personalised recommendations.
                    </div>
                  </div>
                ) : (
                  botMessages.map((msg, i) => (
                    <Bubble
                      key={`b-${i}`}
                      msg={msg}
                      hasRoomContext={Boolean(roomContext)}
                      onRejectProduct={(prod) =>
                        sendMessage(
                          `Show alternatives instead of ${prod.title}`,
                          { reject_product_id: prod.id }
                        )
                      }
                      onCompare={() => sendMessage("Compare the top two rugs")}
                      onSwitchToAgent={() => switchTab("agent")}
                    />
                  ))
                )}
                {isBot && loading && <Typing />}
                {isBot && !loading && suggestedFollowups.length > 0 && (
                  <div style={S.followupRow}>
                    {suggestedFollowups.slice(0, 3).map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => sendMessage(q)}
                        style={S.followupChip}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}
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
              <div style={{ backgroundColor: "white", borderTop: "1px solid #ececec", flexShrink: 0 }}>
                {isBot && pendingImage && (
                  <div style={S.pendingImgBar}>
                    <img src={pendingImage.dataUrl} alt="Upload preview" style={S.pendingImgThumb} />
                    <span style={{ fontSize: "11.5px", color: "#374151", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {pendingImage.name} ready to analyze
                    </span>
                    <button type="button" onClick={() => setPendingImage(null)} style={S.removeImgBtn}>×</button>
                  </div>
                )}
                <div style={{ ...S.inputBox, borderTop: "none" }}>
                  {isBot && (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleImagePick}
                        style={{ display: "none" }}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={loading}
                        title="Upload room or rug photo"
                        aria-label="Upload room or rug photo"
                        style={S.uploadBtn}
                      >
                        📷
                      </button>
                    </>
                  )}
                  <input
                    ref={inputRef}
                    style={S.input}
                    placeholder={isBot ? "Ask or upload a room photo..." : "Message agent..."}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={onKeyDown}
                    disabled={loading}
                  />
                  <button
                    style={{...S.sendBtn, opacity: loading || (!input.trim() && !pendingImage) ? 0.6 : 1}}
                    onClick={() => sendMessage()}
                    disabled={loading || (!input.trim() && !pendingImage)}
                  >
                    Send
                  </button>
                </div>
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

function Bubble({ msg, hasRoomContext, onRejectProduct, onCompare, onSwitchToAgent }) {
  const [expandedScoreId, setExpandedScoreId] = useState(null);
  if (msg.role === "system") {
    return <div style={{ textAlign: "center", fontSize: "12px", color: "#888", margin: "8px 0" }}>{msg.content}</div>;
  }
  const isUser = msg.role === "user";
  const recs = Array.isArray(msg.products) ? msg.products : msg.recommended_products || [];
  const comp = msg.comparison;
  const actionItems =
    Array.isArray(msg.actions) && msg.actions.length > 0
      ? msg.actions
      : msg.handoff_action?.actions || [];
  const hasMarkdownTable = typeof msg.content === "string" && /\|\s*[-:]{2,}/.test(msg.content);

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: isUser ? "flex-end" : "flex-start", marginBottom: "12px", gap: "8px" }}>
      <div style={{
        padding: "12px 16px",
        maxWidth: isUser ? "82%" : "92%",
        whiteSpace: isUser ? "pre-wrap" : "normal",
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
        {msg.imagePreview && (
          <img
            src={msg.imagePreview}
            alt="Uploaded space"
            style={{ width: "100%", maxHeight: "140px", objectFit: "cover", borderRadius: "10px", marginBottom: "8px" }}
          />
        )}
        {isUser ? msg.content : <MarkdownMessage content={msg.content} isUser={false} />}
      </div>

      {!isUser && recs.length > 0 && (
        <div style={{ width: "94%", display: "flex", flexDirection: "column", gap: "8px" }}>
          {recs[0]?.fallback_note && (
            <div style={{ fontSize: "10.5px", color: "#860A0C", backgroundColor: "#fdf2f2", padding: "5px 8px", borderRadius: "8px" }}>
              {recs[0].fallback_note}
            </div>
          )}
          {recs.map((p) => {
            const isExpanded = expandedScoreId === p.id;
            const thumbSrc = p.thumbnail || "https://placehold.co/160x200/f7f7f7/7a0c13?text=Safina";
            const stockText = typeof p.inventory_quantity === "number"
              ? (p.inventory_quantity > 0 ? `${p.inventory_quantity} in stock` : "Sold out")
              : (p.in_stock === false ? "Sold out" : "In stock");
            return (
              <div key={p.id} style={S.prodCard}>
                <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                  <img
                    src={thumbSrc}
                    alt={p.title}
                    onError={(e) => {
                      e.currentTarget.src = "https://placehold.co/160x200/f7f7f7/7a0c13?text=Safina";
                    }}
                    style={S.prodThumb}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "6px" }}>
                      <div style={S.prodTitle}>{p.title}</div>
                      {typeof p.match_score === "number" && (
                        <span style={S.matchBadge}>{p.match_score}% match</span>
                      )}
                    </div>
                    <div style={S.prodMeta}>
                      {p.price_display || (p.price_inr > 0 ? `₹${Number(p.price_inr).toLocaleString("en-IN")}` : "Price on request")} · {p.size} · {p.material}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "3px" }}>
                      <span style={{ fontSize: "10px", color: "#15803d", backgroundColor: "#f0fdf4", padding: "1px 6px", borderRadius: "999px" }}>
                        {stockText}
                      </span>
                      {p.is_size_alternative && p.size_match_note && (
                        <span style={{ fontSize: "10px", color: "#92400e", backgroundColor: "#fffbeb", padding: "1px 6px", borderRadius: "999px" }}>
                          {p.size_match_note}
                        </span>
                      )}
                    </div>
                    {p.why_it_fits && (
                      <div style={S.prodReason}>{p.why_it_fits}</div>
                    )}
                  </div>
                </div>

                {isExpanded && p.score_breakdown && (
                  <div style={S.breakdownBox}>
                    {Object.entries(p.score_breakdown).map(([k, v]) => (
                      <span key={k} style={S.breakdownItem}>{k}: {v}%</span>
                    ))}
                  </div>
                )}

                <div style={S.prodActions}>
                  <Link
                    href={typeof p.url === "string" && p.url.startsWith("/") && !p.url.startsWith("//") ? p.url : `/purchase/${encodeURIComponent(p.id)}`}
                    style={S.prodPrimaryBtn}
                  >
                    View Rug
                  </Link>
                  <Link
                    href={
                      p.thumbnail
                        ? `/visualizer?rugUrl=${encodeURIComponent(p.thumbnail)}&productId=${encodeURIComponent(p.id)}&rugName=${encodeURIComponent(p.title)}${hasRoomContext ? "&useChatRoom=1" : ""}`
                        : "/visualizer"
                    }
                    style={S.prodSecBtn}
                  >
                    Visualizer
                  </Link>
                  <button
                    type="button"
                    onClick={() => setExpandedScoreId(isExpanded ? null : p.id)}
                    style={S.prodSecBtn}
                  >
                    {isExpanded ? "Hide Fit" : "Why Fit?"}
                  </button>
                  {onRejectProduct && (
                    <button
                      type="button"
                      onClick={() => onRejectProduct(p)}
                      style={S.prodRejectBtn}
                    >
                      Not this
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {recs.length >= 2 && onCompare && (
            <button type="button" onClick={onCompare} style={S.compareBtn}>
              Compare Top 2 Options Side-by-Side
            </button>
          )}
        </div>
      )}

      {!isUser && !hasMarkdownTable && comp?.items?.length >= 2 && (
        <div style={S.compCard}>
          <div style={{ fontSize: "11px", fontWeight: "700", color: "#860A0C", textTransform: "uppercase", letterSpacing: "0.06em" }}>
            Comparison Summary
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
            {comp.items.slice(0, 2).map((item) => (
              <div key={item.id} style={S.compCol}>
                <div style={{ fontWeight: "600", fontSize: "12px", color: "#1f2937" }}>{item.title}</div>
                <div style={{ fontSize: "11.5px", color: "#860A0C", fontWeight: "600", marginTop: "2px" }}>
                  ₹{Number(item.price_inr || 0).toLocaleString("en-IN")}
                </div>
                <div style={{ fontSize: "11px", color: "#4b5563", marginTop: "2px" }}>{item.size} · {item.material}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!isUser && actionItems.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
          {actionItems.map((act, idx) =>
            act.type === "agent_tab" ? (
              <button key={idx} type="button" onClick={onSwitchToAgent} style={S.prodPrimaryBtn}>
                {act.label}
              </button>
            ) : (
              <Link
                key={idx}
                href={typeof act.href === "string" && act.href.startsWith("/") && !act.href.startsWith("//") ? act.href : "/catalog"}
                style={S.prodPrimaryBtn}
              >
                {act.label}
              </Link>
            )
          )}
        </div>
      )}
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
    color: "white", border: "none", outline: "none", cursor: "pointer",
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
    backgroundColor: "#f8f9fa", borderRadius: "20px",
    boxShadow: "0 18px 48px rgba(0,0,0,0.22)", border: "none", outline: "none",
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
    fontWeight: "600", cursor: "pointer",
  },
  uploadBtn: {
    background: "#f5f6f8",
    border: "1px solid #e4e4e7",
    borderRadius: "50%",
    width: "38px",
    height: "38px",
    marginRight: "8px",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "16px",
    flexShrink: 0,
  },
  pendingImgBar: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "6px 14px",
    backgroundColor: "#fdf7f7",
    borderBottom: "1px solid #f2e2e2",
  },
  pendingImgThumb: {
    width: "32px",
    height: "32px",
    borderRadius: "6px",
    objectFit: "cover",
  },
  removeImgBtn: {
    background: "transparent",
    border: "none",
    fontSize: "16px",
    cursor: "pointer",
    color: "#6b7280",
  },
  contextStrip: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "8px",
    marginBottom: "10px",
    padding: "6px 10px",
    backgroundColor: "#fff",
    border: "1px solid rgba(134,10,12,0.12)",
    borderRadius: "10px",
  },
  contextBadge: {
    fontSize: "10.5px",
    backgroundColor: "#fdf2f2",
    color: "#860A0C",
    padding: "2px 7px",
    borderRadius: "999px",
    fontWeight: "600",
  },
  clearMemBtn: {
    background: "transparent",
    border: "none",
    color: "#6b7280",
    fontSize: "10.5px",
    textDecoration: "underline",
    cursor: "pointer",
    flexShrink: 0,
  },
  followupRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: "6px",
    marginTop: "6px",
    marginBottom: "4px",
  },
  followupChip: {
    backgroundColor: "white",
    border: "1px solid rgba(134,10,12,0.22)",
    color: "#860A0C",
    borderRadius: "999px",
    padding: "5px 10px",
    fontSize: "11px",
    cursor: "pointer",
    textAlign: "left",
  },
  prodCard: {
    backgroundColor: "white",
    border: "1px solid rgba(0,0,0,0.08)",
    borderRadius: "14px",
    padding: "10px",
    boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
  },
  prodThumb: {
    width: "52px",
    height: "64px",
    borderRadius: "8px",
    objectFit: "cover",
    flexShrink: 0,
    backgroundColor: "#f3f4f6",
  },
  prodTitle: {
    fontSize: "12.5px",
    fontWeight: "600",
    color: "#1f2937",
    lineHeight: "1.3",
  },
  matchBadge: {
    fontSize: "10px",
    fontWeight: "700",
    backgroundColor: "#fdf2f2",
    color: "#860A0C",
    padding: "2px 6px",
    borderRadius: "999px",
    flexShrink: 0,
  },
  prodMeta: {
    fontSize: "11px",
    color: "#4b5563",
    marginTop: "2px",
  },
  prodReason: {
    fontSize: "11px",
    color: "#6b7280",
    marginTop: "3px",
    lineHeight: "1.35",
  },
  breakdownBox: {
    display: "flex",
    flexWrap: "wrap",
    gap: "5px",
    marginTop: "7px",
    padding: "6px 8px",
    backgroundColor: "#f9fafb",
    borderRadius: "8px",
  },
  breakdownItem: {
    fontSize: "10px",
    color: "#374151",
    textTransform: "capitalize",
    backgroundColor: "white",
    padding: "2px 6px",
    borderRadius: "6px",
    border: "1px solid #e5e7eb",
  },
  prodActions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "6px",
    marginTop: "8px",
  },
  prodPrimaryBtn: {
    backgroundColor: "#860A0C",
    color: "white",
    border: "none",
    borderRadius: "8px",
    padding: "5px 10px",
    fontSize: "11px",
    fontWeight: "600",
    textDecoration: "none",
    cursor: "pointer",
  },
  prodSecBtn: {
    backgroundColor: "#f3f4f6",
    color: "#1f2937",
    border: "1px solid #e5e7eb",
    borderRadius: "8px",
    padding: "5px 8px",
    fontSize: "11px",
    textDecoration: "none",
    cursor: "pointer",
  },
  prodRejectBtn: {
    backgroundColor: "transparent",
    color: "#9ca3af",
    border: "1px solid #e5e7eb",
    borderRadius: "8px",
    padding: "5px 8px",
    fontSize: "11px",
    cursor: "pointer",
  },
  compareBtn: {
    backgroundColor: "#fff",
    color: "#860A0C",
    border: "1px dashed rgba(134,10,12,0.35)",
    borderRadius: "10px",
    padding: "6px 10px",
    fontSize: "11px",
    fontWeight: "600",
    cursor: "pointer",
  },
  compCard: {
    width: "94%",
    backgroundColor: "white",
    border: "1px solid rgba(134,10,12,0.16)",
    borderRadius: "14px",
    padding: "10px",
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  compCol: {
    backgroundColor: "#f9fafb",
    borderRadius: "8px",
    padding: "8px",
  },
};
