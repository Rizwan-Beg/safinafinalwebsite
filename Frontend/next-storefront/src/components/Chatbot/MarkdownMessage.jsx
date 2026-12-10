"use client";
import React from "react";
import Link from "next/link";

function sanitizeHref(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:" || parsed.protocol === "mailto:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

const INLINE_TOKEN_SOURCE =
  "(\\*\\*[^*\\n]+?\\*\\*|__[^_\\n]+?__|`[^`\\n]+?`|\\[[^\\]\\n]+\\]\\([^\\s)]+\\)|\\*[^*\\n]+?\\*|_[^_\\n]+?_)";

function renderInline(text, isUser, keyPrefix, depth = 0) {
  if (!text) return null;
  if (depth > 4) return text;

  const regex = new RegExp(INLINE_TOKEN_SOURCE, "g");
  const nodes = [];
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const k = `${keyPrefix}-${idx++}`;

    if ((token.startsWith("**") && token.endsWith("**")) || (token.startsWith("__") && token.endsWith("__"))) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong key={k} style={{ fontWeight: 700 }}>
          {renderInline(inner, isUser, `${k}-b`, depth + 1)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={k}
          style={{
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            fontSize: "12px",
            padding: "1px 5px",
            borderRadius: "4px",
            backgroundColor: isUser ? "rgba(255,255,255,0.18)" : "#f3f4f6",
            color: isUser ? "#fff" : "#860A0C",
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]\n]+)\]\(([^\s)]+)\)$/.exec(token);
      if (linkMatch) {
        const label = linkMatch[1];
        const safeHref = sanitizeHref(linkMatch[2]);
        if (safeHref) {
          const linkStyle = {
            color: isUser ? "#fff" : "#860A0C",
            textDecoration: "underline",
            fontWeight: 500,
          };
          if (safeHref.startsWith("/")) {
            nodes.push(
              <Link key={k} href={safeHref} style={linkStyle}>
                {renderInline(label, isUser, `${k}-l`, depth + 1)}
              </Link>
            );
          } else {
            nodes.push(
              <a key={k} href={safeHref} target="_blank" rel="noopener noreferrer" style={linkStyle}>
                {renderInline(label, isUser, `${k}-l`, depth + 1)}
              </a>
            );
          }
        } else {
          nodes.push(label);
        }
      } else {
        nodes.push(token);
      }
    } else if ((token.startsWith("*") && token.endsWith("*")) || (token.startsWith("_") && token.endsWith("_"))) {
      const inner = token.slice(1, -1);
      nodes.push(
        <em key={k} style={{ fontStyle: "italic" }}>
          {renderInline(inner, isUser, `${k}-i`, depth + 1)}
        </em>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function splitTableCells(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((c) => c.trim());
}

function isTableSeparatorRow(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableCells(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function isTableCandidateRow(line) {
  const trimmed = line.trim();
  return trimmed.includes("|") && splitTableCells(trimmed).length >= 2;
}

const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const UL_ITEM_RE = /^\s*(?:[-*•])\s+(.+)$/;
const OL_ITEM_RE = /^\s*(\d+)[.)]\s+(.+)$/;
const HR_RE = /^\s*(?:-{3,}|\*{3,})\s*$/;

export default function MarkdownMessage({ content, isUser = false }) {
  const normalized = String(content || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return null;

  const lines = normalized.split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (HR_RE.test(line)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    const headingMatch = HEADING_RE.exec(line.trim());
    if (headingMatch) {
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    if (i + 1 < lines.length && isTableCandidateRow(line) && isTableSeparatorRow(lines[i + 1])) {
      const headers = splitTableCells(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(splitTableCells(lines[i]));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    if (UL_ITEM_RE.test(line)) {
      const items = [];
      while (i < lines.length) {
        const m = UL_ITEM_RE.exec(lines[i]);
        if (!m) break;
        items.push(m[1]);
        i += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    if (OL_ITEM_RE.test(line)) {
      const items = [];
      while (i < lines.length) {
        const m = OL_ITEM_RE.exec(lines[i]);
        if (!m) break;
        items.push(m[2]);
        i += 1;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    const paraLines = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (
        !cur.trim() ||
        HEADING_RE.test(cur.trim()) ||
        HR_RE.test(cur) ||
        UL_ITEM_RE.test(cur) ||
        OL_ITEM_RE.test(cur) ||
        (i + 1 < lines.length && isTableCandidateRow(cur) && isTableSeparatorRow(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur.trimEnd());
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "p", lines: paraLines });
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      {blocks.map((block, bIdx) => {
        if (block.type === "hr") {
          return (
            <hr
              key={bIdx}
              style={{
                border: "none",
                borderTop: isUser ? "1px solid rgba(255,255,255,0.25)" : "1px solid #e5e7eb",
                margin: "2px 0",
              }}
            />
          );
        }

        if (block.type === "heading") {
          const sizes = { 1: "15.5px", 2: "14.5px", 3: "13.5px", 4: "13px" };
          const HeadingTag = `h${Math.min(4, Math.max(1, block.level))}`;
          return (
            <HeadingTag
              key={bIdx}
              style={{
                margin: bIdx === 0 ? "0 0 2px" : "6px 0 2px",
                fontSize: sizes[block.level] || "13.5px",
                fontWeight: 700,
                lineHeight: 1.35,
                color: isUser ? "#fff" : block.level <= 2 ? "#860A0C" : "#1f2937",
              }}
            >
              {renderInline(block.text, isUser, `h-${bIdx}`)}
            </HeadingTag>
          );
        }

        if (block.type === "ul") {
          return (
            <ul
              key={bIdx}
              style={{
                margin: "0",
                paddingLeft: "18px",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                listStyleType: "disc",
              }}
            >
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} style={{ lineHeight: 1.48 }}>
                  {renderInline(item, isUser, `ul-${bIdx}-${itemIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === "ol") {
          return (
            <ol
              key={bIdx}
              style={{
                margin: "0",
                paddingLeft: "20px",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                listStyleType: "decimal",
              }}
            >
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} style={{ lineHeight: 1.48 }}>
                  {renderInline(item, isUser, `ol-${bIdx}-${itemIdx}`)}
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === "table") {
          const borderColor = isUser ? "rgba(255,255,255,0.22)" : "#e5e7eb";
          return (
            <div
              key={bIdx}
              style={{
                overflowX: "auto",
                borderRadius: "8px",
                border: `1px solid ${borderColor}`,
                margin: "2px 0",
              }}
            >
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "12px",
                  textAlign: "left",
                }}
              >
                <thead>
                  <tr style={{ backgroundColor: isUser ? "rgba(255,255,255,0.12)" : "#f9fafb" }}>
                    {block.headers.map((h, hIdx) => (
                      <th
                        key={hIdx}
                        style={{
                          padding: "6px 8px",
                          fontWeight: 700,
                          color: isUser ? "#fff" : "#860A0C",
                          borderBottom: `1px solid ${borderColor}`,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {renderInline(h, isUser, `th-${bIdx}-${hIdx}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      style={{
                        backgroundColor:
                          rIdx % 2 === 1
                            ? isUser
                              ? "rgba(255,255,255,0.06)"
                              : "#fafafa"
                            : "transparent",
                      }}
                    >
                      {block.headers.map((_, cIdx) => (
                        <td
                          key={cIdx}
                          style={{
                            padding: "6px 8px",
                            borderBottom: rIdx === block.rows.length - 1 ? "none" : `1px solid ${borderColor}`,
                            verticalAlign: "top",
                            lineHeight: 1.4,
                          }}
                        >
                          {renderInline(row[cIdx] || "", isUser, `td-${bIdx}-${rIdx}-${cIdx}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return (
          <p key={bIdx} style={{ margin: 0, lineHeight: 1.52 }}>
            {block.lines.map((pLine, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInline(pLine, isUser, `p-${bIdx}-${lIdx}`)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
