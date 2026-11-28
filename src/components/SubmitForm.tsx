"use client";

import { useActionState, useState } from "react";
import MarkdownEditor from "@/components/MarkdownEditor";
import { submitAction } from "@/lib/actions";
import type { Category } from "@/lib/categories";

type State = { error?: string };

const TEMPLATES = [
  {
    label: "校园随拍",
    category: "photo",
    body: "拍下这一刻的地方和时间：\n\n简单说说这张照片背后的小故事……",
  },
  {
    label: "社团/活动速报",
    category: "campus",
    body: "## 活动看点\n\n一句话介绍这次活动发生了什么：\n\n## 现场记录\n\n写下让你印象最深的细节或同学评价……",
  },
  {
    label: "点歌/话题征集",
    category: "culture",
    body: "想和大家聊的话题 / 本期征集主题：\n\n欢迎在评论区留下你的想法或点歌～",
  },
];

export default function SubmitForm({
  categories,
  defaultAuthor,
}: {
  categories: Category[];
  defaultAuthor: string;
}) {
  const [state, formAction, pending] = useActionState<State, FormData>(submitAction, {});
  const [category, setCategory] = useState("campus");
  const [content, setContent] = useState("");

  const applyTemplate = (template: (typeof TEMPLATES)[number]) => {
    const isUntouched = !content.trim() || TEMPLATES.some((t) => t.body === content.trim());
    if (!isUntouched && !window.confirm("当前正文已有内容，确定用模板替换吗？")) {
      return;
    }
    setCategory(template.category);
    setContent(template.body);
  };

  return (
    <form action={formAction} className="form">
      {state.error ? <p className="alert alert-error">{state.error}</p> : null}
      <div className="template-bar" aria-label="快速模板">
        <span className="template-label">快速起步：</span>
        {TEMPLATES.map((template) => (
          <button
            key={template.label}
            type="button"
            className="template-btn"
            onClick={() => applyTemplate(template)}
          >
            {template.label}
          </button>
        ))}
      </div>
      <div className="field">
        <label htmlFor="submit-title">标题</label>
        <input
          id="submit-title"
          className="input"
          type="text"
          name="title"
          maxLength={80}
          placeholder="例如：晚自习后的操场"
          required
        />
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="submit-category">栏目</label>
          <select
            id="submit-category"
            className="select"
            name="category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {categories.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="submit-author">署名</label>
          <input
            id="submit-author"
            className="input"
            type="text"
            name="author"
            maxLength={24}
            defaultValue={defaultAuthor}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="submit-slug">URL 标识（可选）</label>
        <input
          id="submit-slug"
          className="input"
          type="text"
          name="slug"
          placeholder="拼音或英文，例如 wan-zixi-hou"
        />
        <span className="hint">留空也可以，编辑部发布时会自动生成。</span>
      </div>
      <div className="field">
        <label htmlFor="submit-excerpt">摘要（可选）</label>
        <textarea id="submit-excerpt" className="textarea textarea-sm" name="excerpt" maxLength={200} />
        <span className="hint">一句话简介，留空会自动截取正文开头。</span>
      </div>
      <div className="field">
        <label htmlFor="submit-cover">题图（可选，不超过 4MB）</label>
        <input id="submit-cover" className="input-file" type="file" name="cover" accept="image/*" />
      </div>
      <div className="field">
        <label htmlFor="submit-content">正文</label>
        <MarkdownEditor
          id="submit-content"
          name="content"
          value={content}
          onChange={setContent}
          required
        />
        <span className="hint">至少 10 字，支持 Markdown 语法；投稿会先交给编辑部审核，通过后才会发布。</span>
      </div>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "提交中…" : "提交投稿"}
      </button>
    </form>
  );
}
