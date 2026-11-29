export type EditorSelection = {
  value: string;
  selectionStart: number;
  selectionEnd: number;
};

export type EditorStats = {
  words: number;
  chars: number;
  lines: number;
};

function lineBounds(value: string, start: number, end: number): { blockStart: number; blockEnd: number } {
  const blockStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const searchFrom = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const nextNewline = value.indexOf("\n", searchFrom);
  const blockEnd = nextNewline === -1 ? value.length : nextNewline;
  return { blockStart, blockEnd };
}

export function wrapSelection(
  state: EditorSelection,
  before: string,
  after: string,
  placeholder: string,
): EditorSelection {
  const { value, selectionStart, selectionEnd } = state;
  const selected = value.slice(selectionStart, selectionEnd);

  if (selectionStart !== selectionEnd) {
    if (
      selectionStart >= before.length &&
      value.slice(selectionStart - before.length, selectionStart) === before &&
      value.slice(selectionEnd, selectionEnd + after.length) === after
    ) {
      const nextValue =
        value.slice(0, selectionStart - before.length) +
        selected +
        value.slice(selectionEnd + after.length);
      return {
        value: nextValue,
        selectionStart: selectionStart - before.length,
        selectionEnd: selectionEnd - before.length,
      };
    }

    if (
      selected.length >= before.length + after.length &&
      selected.startsWith(before) &&
      selected.endsWith(after)
    ) {
      const inner = selected.slice(before.length, selected.length - after.length);
      const nextValue = value.slice(0, selectionStart) + inner + value.slice(selectionEnd);
      return {
        value: nextValue,
        selectionStart,
        selectionEnd: selectionStart + inner.length,
      };
    }

    const nextValue = value.slice(0, selectionStart) + before + selected + after + value.slice(selectionEnd);
    return {
      value: nextValue,
      selectionStart: selectionStart + before.length,
      selectionEnd: selectionEnd + before.length,
    };
  }

  const inserted = before + placeholder + after;
  const nextValue = value.slice(0, selectionStart) + inserted + value.slice(selectionEnd);
  return {
    value: nextValue,
    selectionStart: selectionStart + before.length,
    selectionEnd: selectionStart + before.length + placeholder.length,
  };
}

export function adjustHeading(state: EditorSelection, direction: "up" | "down"): EditorSelection {
  const { value, selectionStart, selectionEnd } = state;
  const { blockStart, blockEnd } = lineBounds(value, selectionStart, selectionEnd);
  const lines = value.slice(blockStart, blockEnd).split("\n");

  const updatedLines = lines.map((line) => {
    const match = line.match(/^(#{1,6})\s+(.*)$/);
    if (direction === "up") {
      if (!match) return `## ${line}`;
      const level = match[1].length;
      const nextLevel = Math.max(1, level - 1);
      return `${"#".repeat(nextLevel)} ${match[2]}`;
    }
    if (!match) return `### ${line}`;
    const level = match[1].length;
    if (level >= 4) return match[2];
    return `${"#".repeat(level + 1)} ${match[2]}`;
  });

  const replacement = updatedLines.join("\n");
  const nextValue = value.slice(0, blockStart) + replacement + value.slice(blockEnd);
  if (selectionStart === selectionEnd && lines.length === 1) {
    const delta = replacement.length - lines[0].length;
    const nextPos = Math.max(blockStart, selectionStart + delta);
    return { value: nextValue, selectionStart: nextPos, selectionEnd: nextPos };
  }
  return {
    value: nextValue,
    selectionStart: blockStart,
    selectionEnd: blockStart + replacement.length,
  };
}

export function toggleLinePrefix(state: EditorSelection, prefix: string | "ordered"): EditorSelection {
  const { value, selectionStart, selectionEnd } = state;
  const { blockStart, blockEnd } = lineBounds(value, selectionStart, selectionEnd);
  const lines = value.slice(blockStart, blockEnd).split("\n");

  let updatedLines: string[];
  if (prefix === "ordered") {
    const allOrdered = lines.every((line) => /^\d+\.\s/.test(line));
    updatedLines = allOrdered
      ? lines.map((line) => line.replace(/^\d+\.\s/, ""))
      : lines.map((line, index) => `${index + 1}. ${line.replace(/^\d+\.\s/, "")}`);
  } else if (prefix === "- [ ] ") {
    const allTasks = lines.every((line) => /^- \[[ xX]\] /.test(line));
    updatedLines = allTasks
      ? lines.map((line) => line.replace(/^- \[[ xX]\] /, ""))
      : lines.map((line) => (/^- \[[ xX]\] /.test(line) ? line : `- [ ] ${line}`));
  } else {
    const allPrefixed = lines.every((line) => line.startsWith(prefix));
    updatedLines = allPrefixed
      ? lines.map((line) => line.slice(prefix.length))
      : lines.map((line) => (line.startsWith(prefix) ? line : `${prefix}${line}`));
  }

  const replacement = updatedLines.join("\n");
  const nextValue = value.slice(0, blockStart) + replacement + value.slice(blockEnd);
  if (selectionStart === selectionEnd && lines.length === 1) {
    const delta = replacement.length - lines[0].length;
    const nextPos = Math.max(blockStart, selectionStart + delta);
    return { value: nextValue, selectionStart: nextPos, selectionEnd: nextPos };
  }
  return {
    value: nextValue,
    selectionStart: blockStart,
    selectionEnd: blockStart + replacement.length,
  };
}

export function insertBlock(
  state: EditorSelection,
  blockText: string,
  selectOffset?: number,
  selectLength = 0,
): EditorSelection {
  const { value, selectionStart, selectionEnd } = state;
  const needLeadingNewline = selectionStart > 0 && value[selectionStart - 1] !== "\n";
  const needTrailingNewline = selectionEnd < value.length && value[selectionEnd] !== "\n";

  const leading = needLeadingNewline ? "\n" : "";
  const trailing = needTrailingNewline ? "\n" : "";
  const nextValue = value.slice(0, selectionStart) + leading + blockText + trailing + value.slice(selectionEnd);
  const blockStart = selectionStart + leading.length;
  const start = selectOffset === undefined ? blockStart + blockText.length : blockStart + selectOffset;
  return {
    value: nextValue,
    selectionStart: start,
    selectionEnd: start + selectLength,
  };
}

export function handleSmartEnter(state: EditorSelection): EditorSelection | null {
  const { value, selectionStart, selectionEnd } = state;
  if (selectionStart !== selectionEnd) return null;

  const lineStart = value.lastIndexOf("\n", Math.max(0, selectionStart - 1)) + 1;
  const lineBeforeCursor = value.slice(lineStart, selectionStart);
  const lineEndIndex = value.indexOf("\n", selectionStart);
  const lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;
  const fullLine = value.slice(lineStart, lineEnd);

  const match = lineBeforeCursor.match(/^(\s*)(- \[[ xX]\] |- |\* |> |(\d+)\. )(.*)$/);
  if (!match) return null;

  const [, indent, token, orderedNum, contentBeforeCursor] = match;
  if (contentBeforeCursor.length === 0 && fullLine.trim() === token.trim()) {
    const nextValue = value.slice(0, lineStart) + indent + value.slice(lineEnd);
    const pos = lineStart + indent.length;
    return { value: nextValue, selectionStart: pos, selectionEnd: pos };
  }

  let nextToken = token;
  if (orderedNum) {
    nextToken = `${Number(orderedNum) + 1}. `;
  } else if (token.startsWith("- [")) {
    nextToken = "- [ ] ";
  }

  const insertion = `\n${indent}${nextToken}`;
  const nextValue = value.slice(0, selectionStart) + insertion + value.slice(selectionEnd);
  const pos = selectionStart + insertion.length;
  return { value: nextValue, selectionStart: pos, selectionEnd: pos };
}

export function handleIndent(state: EditorSelection, outdent: boolean): EditorSelection {
  const { value, selectionStart, selectionEnd } = state;
  const { blockStart, blockEnd } = lineBounds(value, selectionStart, selectionEnd);
  const lines = value.slice(blockStart, blockEnd).split("\n");

  let firstDelta = 0;
  let totalDelta = 0;
  const updatedLines = lines.map((line, index) => {
    let nextLine = line;
    if (outdent) {
      if (line.startsWith("  ")) nextLine = line.slice(2);
      else if (line.startsWith("\t") || line.startsWith(" ")) nextLine = line.slice(1);
    } else {
      nextLine = `  ${line}`;
    }
    const delta = nextLine.length - line.length;
    if (index === 0) firstDelta = delta;
    totalDelta += delta;
    return nextLine;
  });

  const replacement = updatedLines.join("\n");
  const nextValue = value.slice(0, blockStart) + replacement + value.slice(blockEnd);

  if (selectionStart === selectionEnd) {
    const pos = Math.max(blockStart, selectionStart + firstDelta);
    return { value: nextValue, selectionStart: pos, selectionEnd: pos };
  }
  return {
    value: nextValue,
    selectionStart: Math.max(blockStart, selectionStart + firstDelta),
    selectionEnd: Math.max(blockStart, selectionEnd + totalDelta),
  };
}

export function getEditorStats(text: string): EditorStats {
  const cjk = text.match(/[\u3400-\u9fff\uf900-\ufaff]/g)?.length ?? 0;
  const latin =
    text.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, " ").match(/[A-Za-z0-9]+/g)?.length ?? 0;
  return {
    words: cjk + latin,
    chars: text.length,
    lines: text === "" ? 1 : text.split("\n").length,
  };
}
