"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  adjustHeading,
  getEditorStats,
  handleIndent,
  handleSmartEnter,
  insertBlock,
  toggleLinePrefix,
  wrapSelection,
  type EditorSelection,
} from "@/lib/markdown-toolbar";

type ViewMode = "edit" | "split" | "preview";

const PLACEHOLDER =
  "支持 Markdown：\n## 小标题\n\n正文段落……\n\n> 引用\n\n- 列表\n\n![图片说明](图片链接)";

const CHEATSHEET = [
  { syntax: "# / ## / ###", label: "一/二/三级标题" },
  { syntax: "**粗体** *斜体* ~~删除~~", label: "文字样式" },
  { syntax: "[文字](https://...)", label: "链接" },
  { syntax: "![描述](图片地址)", label: "图片" },
  { syntax: "> 引用内容", label: "引用" },
  { syntax: "- 列表 / 1. 编号 / - [ ] 任务", label: "列表" },
  { syntax: "```语言\\n代码\\n```", label: "代码块" },
  { syntax: "| 列1 | 列2 |", label: "表格" },
];

export default function MarkdownEditor({
  id,
  name,
  required,
  defaultValue = "",
  value: controlledValue,
  onChange,
  rows = 18,
  maxLength,
  placeholder = PLACEHOLDER,
  compact = false,
}: {
  id: string;
  name: string;
  required?: boolean;
  defaultValue?: string;
  value?: string;
  onChange?: (next: string) => void;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
  compact?: boolean;
}) {
  const [innerValue, setInnerValue] = useState(defaultValue);
  const value = controlledValue !== undefined ? controlledValue : innerValue;

  const [html, setHtml] = useState("");
  const [rendering, setRendering] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [fullscreen, setFullscreen] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [syncScroll, setSyncScroll] = useState(true);
  const [activeLine, setActiveLine] = useState(1);
  const [lineHeights, setLineHeights] = useState<number[]>([]);
  const [undoCount, setUndoCount] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const undoStackRef = useRef<EditorSelection[]>([]);
  const syncLockRef = useRef<"editor" | "preview" | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const latestRenderRef = useRef(0);

  const lines = useMemo(() => (value ? value.split("\n") : [""]), [value]);
  const stats = useMemo(() => getEditorStats(value), [value]);

  const commitValue = useCallback(
    (next: string) => {
      if (controlledValue === undefined) setInnerValue(next);
      onChange?.(next);
    },
    [controlledValue, onChange],
  );

  const applySelectionState = useCallback(
    (next: EditorSelection, recordUndo = true) => {
      const el = textareaRef.current;
      if (recordUndo) {
        const current: EditorSelection = {
          value,
          selectionStart: el?.selectionStart ?? value.length,
          selectionEnd: el?.selectionEnd ?? value.length,
        };
        const stack = undoStackRef.current;
        stack.push(current);
        if (stack.length > 50) stack.shift();
        setUndoCount(stack.length);
      }

      const clippedValue =
        typeof maxLength === "number" ? next.value.slice(0, maxLength) : next.value;
      commitValue(clippedValue);

      const start = Math.min(next.selectionStart, clippedValue.length);
      const end = Math.min(next.selectionEnd, clippedValue.length);
      requestAnimationFrame(() => {
        const target = textareaRef.current;
        if (!target) return;
        target.focus();
        target.setSelectionRange(start, end);
        const line = clippedValue.slice(0, start).split("\n").length;
        setActiveLine(line);
      });
    },
    [commitValue, maxLength, value],
  );

  const runTransform = useCallback(
    (transform: (current: EditorSelection) => EditorSelection | null) => {
      const el = textareaRef.current;
      const current: EditorSelection = {
        value,
        selectionStart: el?.selectionStart ?? value.length,
        selectionEnd: el?.selectionEnd ?? value.length,
      };
      const next = transform(current);
      if (next) applySelectionState(next, true);
    },
    [applySelectionState, value],
  );

  const handleUndo = useCallback(() => {
    const prev = undoStackRef.current.pop();
    setUndoCount(undoStackRef.current.length);
    if (!prev) return;
    applySelectionState(prev, false);
  }, [applySelectionState]);

  const updateActiveLineFromCursor = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    const pos = el.selectionStart ?? 0;
    setActiveLine(el.value.slice(0, pos).split("\n").length);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 760px)");
    const syncMobileMode = (matches: boolean) => {
      if (matches) {
        setViewMode((prev) => (prev === "split" ? "edit" : prev));
      }
    };
    syncMobileMode(mq.matches);
    const onChange = (event: MediaQueryListEvent) => syncMobileMode(event.matches);
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  // 渲染 Markdown 预览（防抖）
  useEffect(() => {
    const request = latestRenderRef.current + 1;
    latestRenderRef.current = request;
    if (!value.trim()) {
      setHtml("");
      setRendering(false);
      return;
    }
    setRendering(true);
    let alive = true;
    const timer = window.setTimeout(async () => {
      try {
        const { renderMarkdown } = await import("@/lib/markdown");
        const output = await renderMarkdown(value);
        if (alive && latestRenderRef.current === request) {
          setHtml(output);
          setRendering(false);
        }
      } catch {
        if (alive && latestRenderRef.current === request) setRendering(false);
      }
    }, 120);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [value]);

  // 测量每行折行后的实际高度，保证行号与源码严格对齐
  const measureLineHeights = useCallback(() => {
    const textarea = textareaRef.current;
    const mirror = mirrorRef.current;
    if (!textarea || !mirror) return;
    const clientWidth = textarea.clientWidth;
    if (clientWidth <= 0) return;
    mirror.style.width = `${clientWidth}px`;
    const children = mirror.children;
    const measured: number[] = [];
    for (let i = 0; i < children.length; i += 1) {
      measured.push((children[i] as HTMLElement).getBoundingClientRect().height);
    }
    setLineHeights(measured);
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(measureLineHeights);
    return () => cancelAnimationFrame(raf);
  }, [lines, viewMode, fullscreen, measureLineHeights]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measureLineHeights());
    observer.observe(textarea);
    return () => observer.disconnect();
  }, [measureLineHeights, viewMode]);

  // 全屏时锁定背景滚动并支持 Esc 退出
  useEffect(() => {
    if (!fullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [fullscreen]);

  const releaseSyncLockSoon = useCallback(() => {
    if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      syncLockRef.current = null;
    }, 40);
  }, []);

  const onEditorScroll = useCallback(() => {
    const editor = textareaRef.current;
    const gutter = gutterRef.current;
    if (!editor) return;
    if (gutter) gutter.scrollTop = editor.scrollTop;

    if (!syncScroll || viewMode !== "split" || syncLockRef.current === "preview") return;
    const preview = previewRef.current;
    if (!preview) return;
    const editorScrollable = editor.scrollHeight - editor.clientHeight;
    const previewScrollable = preview.scrollHeight - preview.clientHeight;
    if (editorScrollable <= 0 || previewScrollable <= 0) return;

    syncLockRef.current = "editor";
    preview.scrollTop = (editor.scrollTop / editorScrollable) * previewScrollable;
    releaseSyncLockSoon();
  }, [releaseSyncLockSoon, syncScroll, viewMode]);

  const onPreviewScroll = useCallback(() => {
    if (!syncScroll || viewMode !== "split" || syncLockRef.current === "editor") return;
    const editor = textareaRef.current;
    const preview = previewRef.current;
    if (!editor || !preview) return;
    const editorScrollable = editor.scrollHeight - editor.clientHeight;
    const previewScrollable = preview.scrollHeight - preview.clientHeight;
    if (editorScrollable <= 0 || previewScrollable <= 0) return;

    syncLockRef.current = "preview";
    editor.scrollTop = (preview.scrollTop / previewScrollable) * editorScrollable;
    if (gutterRef.current) gutterRef.current.scrollTop = editor.scrollTop;
    releaseSyncLockSoon();
  }, [releaseSyncLockSoon, syncScroll, viewMode]);

  const scrollToTop = useCallback(() => {
    if (textareaRef.current) textareaRef.current.scrollTo({ top: 0, behavior: "smooth" });
    if (gutterRef.current) gutterRef.current.scrollTo({ top: 0, behavior: "smooth" });
    if (previewRef.current) previewRef.current.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleTextareaKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && key === "b") {
        event.preventDefault();
        runTransform((s) => wrapSelection(s, "**", "**", "粗体文字"));
        return;
      }
      if (mod && key === "i") {
        event.preventDefault();
        runTransform((s) => wrapSelection(s, "*", "*", "斜体文字"));
        return;
      }
      if (mod && key === "k") {
        event.preventDefault();
        runTransform((s) => wrapSelection(s, "[", "](https://)", "链接文字"));
        return;
      }
      if (event.key === "Tab") {
        event.preventDefault();
        runTransform((s) => handleIndent(s, event.shiftKey));
        return;
      }
      if (event.key === "Enter" && !event.shiftKey && !mod && !event.altKey) {
        const el = textareaRef.current;
        if (!el) return;
        const smart = handleSmartEnter({
          value,
          selectionStart: el.selectionStart ?? value.length,
          selectionEnd: el.selectionEnd ?? value.length,
        });
        if (smart) {
          event.preventDefault();
          applySelectionState(smart, true);
        }
      }
    },
    [applySelectionState, runTransform, value],
  );

  const rootClassName = [
    "md-editor",
    compact ? "md-editor-compact" : "",
    fullscreen ? "md-editor-fullscreen" : "",
    `md-editor-mode-${viewMode}`,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rootClassName}>
      <div className="md-toolbar" role="toolbar" aria-label="Markdown 格式工具栏">
        <div className="md-toolbar-group md-toolbar-format">
          <div className="md-tool-cluster">
            <button
              type="button"
              className="md-tool-btn md-tool-text"
              title="提升标题级别 (H↑)"
              aria-label="提升标题级别"
              onClick={() => runTransform((s) => adjustHeading(s, "up"))}
            >
              H↑
            </button>
            <button
              type="button"
              className="md-tool-btn md-tool-text"
              title="降低标题级别 (H↓)"
              aria-label="降低标题级别"
              onClick={() => runTransform((s) => adjustHeading(s, "down"))}
            >
              H↓
            </button>
            <button
              type="button"
              className="md-tool-btn"
              title="插入分割线"
              aria-label="插入分割线"
              onClick={() => runTransform((s) => insertBlock(s, "---\n"))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M2 8h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div className="md-tool-cluster">
            <button
              type="button"
              className="md-tool-btn md-tool-text"
              title="粗体 (Ctrl+B)"
              aria-label="粗体"
              onClick={() => runTransform((s) => wrapSelection(s, "**", "**", "粗体文字"))}
            >
              <strong>B</strong>
            </button>
            <button
              type="button"
              className="md-tool-btn md-tool-text"
              title="斜体 (Ctrl+I)"
              aria-label="斜体"
              onClick={() => runTransform((s) => wrapSelection(s, "*", "*", "斜体文字"))}
            >
              <em>I</em>
            </button>
            <button
              type="button"
              className="md-tool-btn md-tool-text"
              title="删除线"
              aria-label="删除线"
              onClick={() => runTransform((s) => wrapSelection(s, "~~", "~~", "删除文字"))}
            >
              <s>S</s>
            </button>
            <button
              type="button"
              className="md-tool-btn"
              title="行内代码"
              aria-label="行内代码"
              onClick={() => runTransform((s) => wrapSelection(s, "`", "`", "code"))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M5.8 4.5L2.3 8l3.5 3.5M10.2 4.5L13.7 8l-3.5 3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>

          <div className="md-tool-cluster">
            <button
              type="button"
              className="md-tool-btn"
              title="插入链接 (Ctrl+K)"
              aria-label="插入链接"
              onClick={() => runTransform((s) => wrapSelection(s, "[", "](https://)", "链接文字"))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M6.8 9.2a3.2 3.2 0 0 0 4.5 0l2-2a3.2 3.2 0 0 0-4.5-4.5L7.6 3.9M9.2 6.8a3.2 3.2 0 0 0-4.5 0l-2 2a3.2 3.2 0 0 0 4.5 4.5l1.2-1.2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="md-tool-btn"
              title="插入图片"
              aria-label="插入图片"
              onClick={() => runTransform((s) => wrapSelection(s, "![", "](https://)", "图片描述"))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <rect
                  x="2"
                  y="3"
                  width="12"
                  height="10"
                  rx="1.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <circle cx="5.5" cy="6.2" r="1" fill="currentColor" />
                <path
                  d="M3 11.5l3.2-3.2 2.4 2.2 2.1-1.9 2.3 2.9"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="md-tool-btn"
              title="插入代码块"
              aria-label="插入代码块"
              onClick={() => runTransform((s) => insertBlock(s, "```\n代码内容\n```", 4, 4))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <rect
                  x="1.8"
                  y="2.5"
                  width="12.4"
                  height="11"
                  rx="1.6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.35"
                />
                <path
                  d="M5.6 6.2L3.9 8l1.7 1.8M10.4 6.2L12.1 8l-1.7 1.8M8.7 5.5l-1.4 5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="md-tool-btn"
              title="插入表格"
              aria-label="插入表格"
              onClick={() =>
                runTransform((s) =>
                  insertBlock(s, "| 列 1 | 列 2 |\n| --- | --- |\n| 内容 | 内容 |", 2, 3),
                )
              }
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <rect
                  x="2"
                  y="3"
                  width="12"
                  height="10"
                  rx="1.2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <path d="M2 6.5h12M2 9.8h12M8 6.5V13" stroke="currentColor" strokeWidth="1.2" />
              </svg>
            </button>
          </div>

          <div className="md-tool-cluster">
            <button
              type="button"
              className="md-tool-btn"
              title="引用"
              aria-label="引用"
              onClick={() => runTransform((s) => toggleLinePrefix(s, "> "))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M4.2 6.5H6.8V11H3.5V7.8c0-2 1-3.3 2.8-3.8l.4 1.1c-1 .4-1.5 1-1.6 1.4zm6 0h2.6V11H9.5V7.8c0-2 1-3.3 2.8-3.8l.4 1.1c-1 .4-1.5 1-1.6 1.4z"
                  fill="currentColor"
                />
              </svg>
            </button>
            <button
              type="button"
              className="md-tool-btn"
              title="无序列表"
              aria-label="无序列表"
              onClick={() => runTransform((s) => toggleLinePrefix(s, "- "))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="3.2" cy="4.5" r="1" fill="currentColor" />
                <circle cx="3.2" cy="8" r="1" fill="currentColor" />
                <circle cx="3.2" cy="11.5" r="1" fill="currentColor" />
                <path
                  d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="md-tool-btn"
              title="有序列表"
              aria-label="有序列表"
              onClick={() => runTransform((s) => toggleLinePrefix(s, "ordered"))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M2.5 3.8h1v2.4M2.4 7.6c.4-.3 1.2-.3 1.2.4 0 .5-.7.9-1.2 1.4h1.3M2.4 11.2c.5-.2 1.2-.1 1.2.4 0 .3-.4.5-.7.5.4.1.7.3.7.7 0 .5-.7.7-1.2.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.15"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M6.2 4.5h7.3M6.2 8h7.3M6.2 11.5h7.3"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="md-tool-btn"
              title="任务列表"
              aria-label="任务列表"
              onClick={() => runTransform((s) => toggleLinePrefix(s, "- [ ] "))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <rect
                  x="2.2"
                  y="3.2"
                  width="3.6"
                  height="3.6"
                  rx="0.7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                />
                <path
                  d="M2.7 11l1.1 1.1 2-2.2M7.5 5h6M7.5 11h6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        </div>

        <div className="md-toolbar-group md-toolbar-right">
          <div className="md-toolbar-modes" role="group" aria-label="视图切换">
            <button
              type="button"
              className={viewMode === "edit" ? "md-tool-btn is-active" : "md-tool-btn"}
              title="仅编辑"
              aria-label="仅编辑"
              aria-pressed={viewMode === "edit"}
              onClick={() => setViewMode("edit")}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <rect
                  x="2"
                  y="2.5"
                  width="12"
                  height="11"
                  rx="1.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <path d="M4.5 6h4.5M4.5 8.5h7M4.5 11h5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
            </button>
            <button
              type="button"
              className={viewMode === "split" ? "md-tool-btn is-active" : "md-tool-btn"}
              title="双栏对比"
              aria-label="双栏对比"
              aria-pressed={viewMode === "split"}
              onClick={() => setViewMode("split")}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <rect
                  x="2"
                  y="2.5"
                  width="12"
                  height="11"
                  rx="1.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <path d="M8 2.5v11" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </button>
            <button
              type="button"
              className={viewMode === "preview" ? "md-tool-btn is-active" : "md-tool-btn"}
              title="仅预览"
              aria-label="仅预览"
              aria-pressed={viewMode === "preview"}
              onClick={() => setViewMode("preview")}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M1.8 8s2.3-4 6.2-4 6.2 4 6.2 4-2.3 4-6.2 4-6.2-4-6.2-4z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <circle cx="8" cy="8" r="1.7" fill="currentColor" />
              </svg>
            </button>
          </div>

          <span className="md-tool-sep md-toolbar-right-sep" aria-hidden="true" />

          <div className="md-toolbar-utils">
            <button
              type="button"
              className={fullscreen ? "md-tool-btn is-active" : "md-tool-btn"}
              title={fullscreen ? "退出全屏 (Esc)" : "全屏编辑"}
              aria-label={fullscreen ? "退出全屏" : "全屏编辑"}
              aria-pressed={fullscreen}
              onClick={() => setFullscreen((prev) => !prev)}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M2.5 5.5V2.5h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className={showHelp ? "md-tool-btn is-active" : "md-tool-btn"}
              title="Markdown 语法提示"
              aria-label="Markdown 语法提示"
              aria-expanded={showHelp}
              onClick={() => setShowHelp((prev) => !prev)}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="8" cy="8" r="5.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
                <path
                  d="M6.5 6.3a1.6 1.6 0 1 1 2.4 1.4c-.6.3-.9.7-.9 1.4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <circle cx="8" cy="11.4" r="0.8" fill="currentColor" />
              </svg>
            </button>
            <button
              type="button"
              className="md-tool-btn"
              title="撤销上一步格式操作"
              aria-label="撤销"
              disabled={undoCount === 0}
              onClick={handleUndo}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M5 5.5H2.5V3M2.8 5.5A5.5 5.5 0 1 1 3.5 11"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {showHelp ? (
        <div className="md-help" role="region" aria-label="Markdown 常用语法">
          {CHEATSHEET.map((item) => (
            <span className="md-help-item" key={item.label}>
              <code>{item.syntax}</code>
              <span>{item.label}</span>
            </span>
          ))}
        </div>
      ) : null}

      <div className="md-workspace">
        <div className="md-edit-pane" hidden={viewMode === "preview"}>
          <div className="md-gutter" ref={gutterRef} aria-hidden="true">
            {lines.map((_, index) => {
              const lineNo = index + 1;
              const height = lineHeights[index];
              return (
                <div
                  key={lineNo}
                  className={lineNo === activeLine ? "md-gutter-line is-active" : "md-gutter-line"}
                  style={height ? { height: `${height}px` } : undefined}
                >
                  {lineNo}
                </div>
              );
            })}
          </div>
          <div className="md-textarea-wrap">
            <div className="md-mirror" ref={mirrorRef} aria-hidden="true">
              {lines.map((line, index) => (
                <div className="md-mirror-line" key={index}>
                  {line || "\u200b"}
                </div>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              id={id}
              name={name}
              className="md-textarea"
              rows={rows}
              maxLength={maxLength}
              required={required}
              value={value}
              onChange={(event) => {
                commitValue(event.target.value);
                updateActiveLineFromCursor();
              }}
              onScroll={onEditorScroll}
              onKeyDown={handleTextareaKeyDown}
              onKeyUp={updateActiveLineFromCursor}
              onClick={updateActiveLineFromCursor}
              onSelect={updateActiveLineFromCursor}
              placeholder={placeholder}
              spellCheck={false}
            />
          </div>
        </div>

        <div
          className="md-preview-pane"
          ref={previewRef}
          onScroll={onPreviewScroll}
          hidden={viewMode === "edit"}
        >
          {rendering ? <span className="md-preview-badge">渲染中…</span> : null}
          {html ? (
            <div className="prose md-editor-preview" dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <div className="md-editor-preview">
              <p className="md-editor-empty">尚无内容</p>
            </div>
          )}
        </div>
      </div>

      <div className="md-statusbar">
        <span className="md-status-count">
          字数统计：{stats.words} 字 · {stats.chars}
          {maxLength ? ` / ${maxLength}` : ""} 字符 · {stats.lines} 行
        </span>
        <div className="md-status-actions">
          {viewMode === "split" ? (
            <button
              type="button"
              className="md-status-btn"
              onClick={() => setSyncScroll((prev) => !prev)}
            >
              {syncScroll ? "禁用滚动同步" : "开启滚动同步"}
            </button>
          ) : null}
          <button type="button" className="md-status-btn" onClick={scrollToTop}>
            回到顶部
          </button>
        </div>
      </div>
    </div>
  );
}
