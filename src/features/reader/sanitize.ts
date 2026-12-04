import { parseHTML } from "linkedom";

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "h1",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "a",
  "strong",
  "b",
  "em",
  "i",
  "hr",
  "img",
  "figure",
  "figcaption",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "div",
  "section",
  "article",
  "span",
]);

const DROP_WITH_CONTENT_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "iframe",
  "object",
  "embed",
  "svg",
  "canvas",
  "form",
  "button",
  "input",
  "select",
  "textarea",
  "nav",
  "aside",
  "footer",
  "header",
]);

function resolveSafeUrl(raw: string | null, baseUrl?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const resolved = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (resolved.protocol === "http:" || resolved.protocol === "https:") {
      return resolved.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeReaderHtml(rawHtml: string, baseUrl?: string): string {
  const { document } = parseHTML(
    `<!DOCTYPE html><html><body><div id="__kiji_root">${rawHtml}</div></body></html>`,
  );
  const root = document.getElementById("__kiji_root");
  if (!root) return "";

  const walk = (node: Node): void => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === 1) {
        const el = child as Element;
        const tag = el.tagName.toLowerCase();

        if (DROP_WITH_CONTENT_TAGS.has(tag)) {
          el.remove();
          continue;
        }

        if (!ALLOWED_TAGS.has(tag)) {
          walk(el);
          // Unwrap disallowed container tags while keeping text/allowed children
          while (el.firstChild) {
            node.insertBefore(el.firstChild, el);
          }
          el.remove();
          continue;
        }

        // Strip all attributes except safe whitelist
        const attrNames = Array.from(el.attributes).map((a) => a.name);
        for (const name of attrNames) {
          const lower = name.toLowerCase();
          if (tag === "a" && lower === "href") {
            const safe = resolveSafeUrl(el.getAttribute(name), baseUrl);
            if (safe) {
              el.setAttribute("href", safe);
              el.setAttribute("target", "_blank");
              el.setAttribute("rel", "noreferrer noopener");
            } else {
              el.removeAttribute(name);
            }
          } else if (tag === "img" && (lower === "src" || lower === "alt")) {
            if (lower === "src") {
              const safe = resolveSafeUrl(el.getAttribute(name), baseUrl);
              if (safe) {
                el.setAttribute("src", safe);
                el.setAttribute("loading", "lazy");
              } else {
                el.removeAttribute(name);
              }
            }
          } else if (tag === "code" && lower === "class") {
            const cls = el.getAttribute(name) ?? "";
            const langMatch = cls.match(/language-[a-z0-9_+-]+/i);
            if (langMatch) {
              el.setAttribute("class", langMatch[0]);
            } else {
              el.removeAttribute(name);
            }
          } else if (
            lower !== "target" &&
            lower !== "rel" &&
            lower !== "loading"
          ) {
            el.removeAttribute(name);
          }
        }

        // Remove images with no valid src
        if (tag === "img" && !el.getAttribute("src")) {
          el.remove();
          continue;
        }

        walk(el);
      } else if (child.nodeType === 8) {
        // Remove HTML comments
        child.remove();
      }
    }
  };

  walk(root);
  return root.innerHTML.trim();
}
