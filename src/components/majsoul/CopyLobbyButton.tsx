"use client";

import { useState } from "react";

export default function CopyLobbyButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // 忽略剪贴板权限错误
    }
  };

  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm ms-copy-btn"
      onClick={handleCopy}
      disabled={!code}
    >
      {copied ? "已复制赛事码 ✓" : "复制赛事码"}
    </button>
  );
}
