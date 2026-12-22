import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { apiClient } from "../api/client";
import { useAuthStore } from "../stores/authStore";
import { useToastStore } from "../stores/toastStore";
import { useChannels, type Channel } from "../api/useChannels";
import { withWorkedExample } from "../components/promptMetadata";
import PrecheckBar from "../components/PrecheckBar";
import { channelLabel } from "../lib/channels";
import {
  Terminal, Sparkles, Tag, Code2, Save, Send, Bug, Palette, Cpu,
} from "lucide-react";

function estimateTokens(text: string): number {
  if (!text.trim()) return 0;
  const chineseChars = (text.match(/[一-鿿㐀-䶿豈-﫿]/g) || []).length;
  const asciiText = text.replace(/[一-鿿㐀-䶿豈-﫿]/g, " ");
  const asciiWords = asciiText.split(/\s+/).filter(Boolean).length;
  return Math.round(chineseChars * 2 + asciiWords * 1.3);
}

const DRAFT_KEY = "nexus_vibe_drafts";

/**
 * The tag field is a free-text list of names, while the API stores ids. Parsing
 * lives here so whitespace, empty items and duplicate names collapse before any
 * lookup happens; case is handled at match time against the directory.
 */
function parseTagNames(raw: string): string[] {
  return raw.split(",").map((name) => name.trim()).filter(Boolean);
}

const fieldClass =
  "w-full rounded-md border border-vibe-border bg-vibe-bg px-3 py-2 text-sm text-vibe-text placeholder-vibe-faint transition-colors focus:border-vibe-accent/50 focus:outline-none focus:ring-1 focus:ring-vibe-accent/50";
const smallFieldClass =
  "w-full rounded-md border border-vibe-border bg-vibe-bg px-3 py-2 text-xs text-vibe-text placeholder-vibe-faint transition-colors focus:border-vibe-accent/50 focus:outline-none focus:ring-1 focus:ring-vibe-accent/50";
const labelClass = "block text-xs text-vibe-muted";

export default function CreatePostPage() {
  const { t } = useTranslation("editor");
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const draftId = searchParams.get("draft");
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === "ADMIN";
  const addToast = useToastStore((s) => s.addToast);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [content, setContent] = useState("");
  const [tags, setTags] = useState("");
  const [error, setError] = useState("");
  const { data: channels, isLoading: channelsLoading } = useChannels();
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<"editor" | "preview">("editor");

  // Post type state
  const [postType, setPostType] = useState<"post" | "prompt">("post");
  const [promptRole, setPromptRole] = useState("");
  const [recommendedModel, setRecommendedModel] = useState("");
  const [temperature, setTemperature] = useState(0.7);
  const [variablesStr, setVariablesStr] = useState("");
  // Optional worked example (item 5): two keys inside the same promptMetadata
  // JSON, so the column and the API stay unchanged.
  const [exampleInput, setExampleInput] = useState("");
  const [exampleOutput, setExampleOutput] = useState("");
  const [template, setTemplate] = useState<string>(searchParams.get("template") || "");
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [versionCount, setVersionCount] = useState(0);

  // Unsaved-changes guard: content is dirty once it drifts from the last
  // restored/templated baseline; beforeunload warns on reload/close.
  const baseline = useRef({ title: "", content: "" });
  const dirty = title !== baseline.current.title || content !== baseline.current.content;
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // Apply template scaffold once channels are available
  useEffect(() => {
    if (draftId || !channels || !template) return;
    const templates = ["debug", "prompt", "showcase", "agents"].map((id) => ({
      id,
      channelSlug: { debug: "debug", prompt: "prompts", showcase: "showcase", agents: "agents" }[id]!,
      postType: (id === "prompt" ? "prompt" : "post") as "post" | "prompt",
    }));
    const tpl = templates.find((t) => t.id === template);
    if (!tpl) return;
    const ch = channels.find((c: Channel) => c.slug === tpl.channelSlug);
    if (ch) setCategoryId(ch.id);
    setPostType(tpl.postType);
    const scaffold = t("templates." + template + ".scaffold");
    setContent(scaffold);
    setTitle("");
    setPromptRole(template === "prompt" ? "Expert coding assistant" : "");
    setRecommendedModel("");
    setTemperature(0.7);
    setVariablesStr("");
    setExampleInput("");
    setExampleOutput("");
    setActiveTab("editor");
    baseline.current = { title: "", content: scaffold };
  }, [template, channels, draftId, t]);

  const selectTemplate = (id: string) => {
    setTemplate(id);
    navigate("/post/new?template=" + id, { replace: true });
  };

  const handlePostTypeChange = (type: "post" | "prompt") => {
    const selected = channels?.find((ch: Channel) => ch.id === categoryId);
    if (type === "post" && selected?.slug === "prompts") {
      setCategoryId(generalChannels[0]?.id ?? selected.id);
    } else if (type === "prompt" && selected?.slug !== "prompts") {
      const prompts = channels?.find((ch: Channel) => ch.slug === "prompts");
      if (prompts && (isAdmin || prompts.slug !== "announcements")) {
        setCategoryId(prompts.id);
      }
    }
    setPostType(type);
  };

  const displayChannels = useMemo(() => {
    if (!channels) return [];
    return isAdmin ? channels : channels.filter((ch: Channel) => ch.slug !== "announcements");
  }, [channels, isAdmin]);

  const generalChannels = useMemo(
    () => displayChannels.filter((ch: Channel) => ch.slug !== "prompts"),
    [displayChannels]
  );

  const tokens = useMemo(() => estimateTokens(content), [content]);

  useEffect(() => {
    if (!draftId) return;
    try {
      const drafts = JSON.parse(localStorage.getItem(DRAFT_KEY) || "[]");
      const draft = drafts.find((d: any) => String(d.id) === draftId);
      if (!draft) return;
      setTitle(draft.title || "");
      setCategoryId(draft.categoryId ?? null);
      setContent(draft.content || "");
      setTags(draft.tags || "");
      setPostType(draft.postType || "post");
      setPromptRole(draft.promptRole || "");
      setRecommendedModel(draft.recommendedModel || "");
      setTemperature(draft.temperature ?? 0.7);
      setVariablesStr(draft.variablesStr || "");
      setExampleInput(draft.exampleInput || "");
      setExampleOutput(draft.exampleOutput || "");
      setDraftSavedAt(draft.updatedAt || null);
      setVersionCount(draft.versionCount ?? 0);
      baseline.current = { title: draft.title || "", content: draft.content || "" };
    } catch {
      // ignore malformed local drafts
    }
  }, [draftId]);

  const insertCodeBlock = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.slice(start, end);
    const before = content.slice(0, start);
    const after = content.slice(end);
    let insertion: string, cursorOffset: number;
    if (selected) {
      insertion = "```\n" + selected + "\n```";
      cursorOffset = start + insertion.length;
    } else {
      insertion = "```\n\n```";
      cursorOffset = start + 4;
    }
    setContent(before + insertion + after);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(cursorOffset, cursorOffset);
    });
  }, [content]);

  const handleAiPolish = () => {
    setContent((prev) => (prev.trim() ? prev + "\n\n" + t("promptScaffold") : t("promptScaffold")));
  };

  const handleSaveDraft = () => {
    const drafts = JSON.parse(localStorage.getItem(DRAFT_KEY) || "[]");
    const savedAt = new Date().toISOString();
    const payload = {
      id: draftId ? Number(draftId) : Date.now(),
      title,
      categoryId,
      content,
      tags,
      postType,
      promptRole,
      recommendedModel,
      temperature,
      variablesStr,
      exampleInput,
      exampleOutput,
      versionCount,
      updatedAt: savedAt,
    };
    const index = drafts.findIndex((d: any) => String(d.id) === String(payload.id));
    if (index >= 0) {
      drafts[index] = payload;
    } else {
      drafts.push(payload);
    }
    localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts));
    setDraftSavedAt(savedAt);
    addToast(t("draftSaved"), "success");
    navigate("/post/new?draft=" + payload.id, { replace: true });
  };

  useEffect(() => {
    if (displayChannels.length > 0) {
      const selectedIsAnnouncements =
        channels?.find((ch: Channel) => ch.id === categoryId)?.slug === "announcements";
      if (categoryId === null || (!isAdmin && selectedIsAnnouncements)) {
        setCategoryId(generalChannels[0]?.id ?? displayChannels[0].id);
      }
    }
  }, [displayChannels, generalChannels, channels, categoryId, isAdmin]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setError(t("errors.titleAndContent"));
      return;
    }
    if (title.trim().length > 150) {
      setError(t("errors.titleTooLong"));
      return;
    }
    if (!isAuthenticated) { navigate("/login"); return; }
    setSubmitting(true);
    setError("");
    try {
      // Resolve the typed names against the tag directory. Names that match no
      // existing tag are reported by name instead of being dropped: publishing
      // without the tags the author asked for is the silent failure this fixes.
      const tagIds: number[] = [];
      const tagNames = parseTagNames(tags);
      if (tagNames.length > 0) {
        const tagRes = await apiClient.get("/tags");
        const available: Array<{ id: number; name: string }> = tagRes.data.data || [];
        const idByName = new Map(
          available.map((tag) => [tag.name.trim().toLowerCase(), tag.id]),
        );
        const unmatched: string[] = [];
        for (const name of tagNames) {
          const id = idByName.get(name.toLowerCase());
          if (id === undefined) {
            if (!unmatched.includes(name)) unmatched.push(name);
          } else if (!tagIds.includes(id)) {
            tagIds.push(id);
          }
        }
        if (unmatched.length > 0) {
          setError(t("errors.unmatchedTags", { tags: unmatched.join(", ") }));
          return;
        }
      }
      const body: any = { title: title.trim(), categoryId, content };
      if (tagIds.length > 0) body.tags = tagIds;
      if (postType === "prompt") {
        body.postType = "prompt";
        const variables = variablesStr.split(",").map((v) => v.trim()).filter(Boolean);
        body.promptMetadata = JSON.stringify(
          withWorkedExample(
            { role: promptRole.trim(), recommendedModel: recommendedModel.trim(), temperature, variables },
            exampleInput,
            exampleOutput,
          ),
        );
      }
      const res = await apiClient.post("/posts", body);
      if (draftId) {
        const drafts = JSON.parse(localStorage.getItem(DRAFT_KEY) || "[]");
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify(drafts.filter((d: any) => String(d.id) !== draftId))
        );
      }
      if (res.data.data.status === 2) {
        // The post was held for moderation, not published — success-colored
        // relief for a warning event read as "it went through fine".
        addToast(t("heldForReview"), "info");
        // A held post is invisible in the feed, so send its author to the flow
        // view where it is shown at the safety gate instead of dumping them on
        // the home page with no way to find it.
        navigate(isAdmin ? "/admin/audit" : "/flow?post=" + res.data.data.postId, { replace: true });
      } else {
        addToast(t("published"), "success");
        navigate("/post/" + res.data.data.postId);
      }
    } catch (err: any) {
      setError(t("errorPrefix") + " " + (err.response?.data?.message || t("errors.failedToPublish")));
      addToast(t("errors.failedToPublish"), "error");
    } finally {
      setSubmitting(false);
    }
  };

  // Errors persist until the next submit clears them — an auto-dismissing
  // validation message disappears before the user can read and act on it.

  const TEMPLATES: Array<{ id: string; icon: typeof Bug }> = [
    { id: "debug", icon: Bug },
    { id: "prompt", icon: Terminal },
    { id: "showcase", icon: Palette },
    { id: "agents", icon: Cpu },
  ];
  const templateOrder = t("editor:templateOrder", { returnObjects: true });
  const orderedTemplates: Array<{ id: string; icon: typeof Bug }> = Array.isArray(templateOrder)
    ? templateOrder
        .map((id) => TEMPLATES.find((tpl) => tpl.id === id))
        .filter((tpl): tpl is { id: string; icon: typeof Bug } => tpl !== undefined)
    : TEMPLATES;

  const tagNames = parseTagNames(tags);
  const draftTime = draftSavedAt
    ? new Date(draftSavedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })
    : null;
  const charCount = content.trim().length;

  // Prompt-template controls stay mounted (and functional) so the existing
  // promptMetadata contract, including worked-example fields, is never removed
  // by the visual alignment. They live below the visible first screen.
  const promptFields = (
    <div
      data-testid="prompt-config-fields"
      className="space-y-2 rounded-lg border border-vibe-border bg-vibe-surface px-4 py-3"
    >
      <h2 className="text-xs font-semibold text-vibe-text">{t('promptConfig.heading')}</h2>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <label className={labelClass}>{t('promptConfig.role')}</label>
          <textarea
            value={promptRole}
            onChange={(e) => setPromptRole(e.target.value)}
            placeholder={t('promptConfig.rolePlaceholder')}
            rows={2}
            className={smallFieldClass + ' resize-none'}
          />
        </div>
        <div className="space-y-1">
          <label className={labelClass}>{t('promptConfig.variables')}</label>
          <input
            type="text"
            value={variablesStr}
            onChange={(e) => setVariablesStr(e.target.value)}
            placeholder={t('promptConfig.variablesPlaceholder')}
            className={smallFieldClass}
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <label className={labelClass}>{t('promptConfig.exampleInput')}</label>
          <textarea
            value={exampleInput}
            onChange={(e) => setExampleInput(e.target.value)}
            placeholder={t('promptConfig.exampleInputPlaceholder')}
            rows={2}
            className={smallFieldClass + ' resize-none'}
          />
        </div>
        <div className="space-y-1">
          <label className={labelClass}>{t('promptConfig.exampleOutput')}</label>
          <textarea
            value={exampleOutput}
            onChange={(e) => setExampleOutput(e.target.value)}
            placeholder={t('promptConfig.exampleOutputPlaceholder')}
            rows={2}
            className={smallFieldClass + ' resize-none'}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handlePostTypeChange('post')}
          aria-pressed={postType === 'post'}
          className="rounded-full border border-vibe-border bg-vibe-card px-3 py-1 text-xs text-vibe-muted"
        >
          {t('postType.post')}
        </button>
        <button
          type="button"
          onClick={() => handlePostTypeChange('prompt')}
          aria-pressed={postType === 'prompt'}
          className="rounded-full border border-vibe-border bg-vibe-card px-3 py-1 text-xs text-vibe-muted"
        >
          {t('postType.prompt')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-3 sm:px-6 lg:px-8">
      {!isAuthenticated && (
        <div
          data-testid="guest-publish-banner"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-vibe-accent/30 bg-vibe-accent/10 px-3 py-2 text-xs text-vibe-accent"
        >
          <span>{t("guestBanner")}</span>
          <span className="flex items-center gap-2">
            <Link
              to="/login"
              className="rounded-md bg-vibe-accent px-2.5 py-1 text-xs font-medium text-vibe-on-accent"
            >
              {t("guestLogin")}
            </Link>
            <Link
              to="/register"
              className="rounded-md border border-vibe-accent/40 bg-vibe-bg px-2.5 py-1 text-xs font-medium text-vibe-accent"
            >
              {t("guestRegister")}
            </Link>
          </span>
        </div>
      )}
      <form onSubmit={handleSubmit} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <div className="min-w-0 space-y-3">
          {/* Composer card */}
          <div className="rounded-lg border border-vibe-border bg-vibe-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border px-4 py-2.5">
              <h1 className="text-base font-semibold text-vibe-text">{t("studioTitle")}</h1>
              <span className="text-xs text-vibe-muted">{t("templateWizardHint")}</span>
            </div>

            <div className="space-y-2.5 px-4 py-3">
              {/* Template selector */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {orderedTemplates.map((tpl) => {
                  const active = template === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => selectTemplate(tpl.id)}
                      aria-pressed={active}
                      className={
                        "rounded-md border px-3 py-2 text-center text-xs font-medium transition-colors " +
                        (active
                          ? "border-vibe-accent bg-vibe-accent text-vibe-on-accent"
                          : "border-vibe-border bg-vibe-card text-vibe-text hover:border-vibe-accent/40")
                      }
                    >
                      {t("templates." + tpl.id + ".label")}
                    </button>
                  );
                })}
              </div>

              {/* Title */}
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={150}
                placeholder={t("titlePlaceholder")}
                aria-label={t("titleAria")}
                data-testid="publish-title"
                className={fieldClass}
              />

              {/* Channel + tag tokens */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-vibe-muted">{t("channelLabel")}</span>
                <select
                  value={categoryId ?? ""}
                  onChange={(e) => setCategoryId(Number(e.target.value))}
                  aria-label={t("channelAria")}
                  data-testid="publish-channel"
                  className="rounded-md border border-vibe-border bg-vibe-bg px-3 py-1.5 text-xs text-vibe-text focus:border-vibe-accent/50 focus:outline-none focus:ring-1 focus:ring-vibe-accent/50"
                  disabled={channelsLoading}
                >
                  {channelsLoading ? (
                    <option value="" className="bg-vibe-bg">{t("loadingChannels")}</option>
                  ) : (
                    displayChannels.map((ch: Channel) => (
                      <option key={ch.id} value={ch.id} className="bg-vibe-bg">
                        {channelLabel(ch.slug) || ch.name}
                        {ch.slug === "announcements" ? " (" + t("adminChannelSuffix") + ")" : ""}
                      </option>
                    ))
                  )}
                </select>
                <span className="text-xs text-vibe-muted">{t("tagsLabel")}</span>
                {tagNames.map((name) => (
                  <span
                    key={name}
                    className="inline-flex items-center gap-1 rounded-full bg-vibe-accent/10 px-2 py-0.5 text-xs font-medium text-vibe-accent"
                  >
                    #{name}
                    <button
                      type="button"
                      aria-label={t("removeTagAria", { name })}
                      onClick={() => setTags(tagNames.filter((item) => item !== name).join(", "))}
                      className="text-vibe-accent/70 hover:text-vibe-accent"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder={t("tagsPlaceholder")}
                  aria-label={t("tagsAria")}
                  data-testid="publish-tags"
                  className="w-28 min-w-0 flex-1 border-0 bg-transparent text-xs text-vibe-text placeholder-vibe-faint focus:outline-none"
                />
              </div>


              {/* Prompt configuration row */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-vibe-text">{t("promptConfig.heading")}</span>
                <select
                  value={recommendedModel}
                  onChange={(e) => setRecommendedModel(e.target.value)}
                  aria-label={t("promptConfig.modelLed")}
                  className="rounded-md border border-vibe-border bg-vibe-bg px-2.5 py-1.5 text-xs text-vibe-text"
                >
                  <option value="" className="bg-vibe-bg">{t("promptConfig.modelLed")} code-review-agent</option>
                  <option value="gpt-4o" className="bg-vibe-bg">gpt-4o</option>
                  <option value="gpt-4o-mini" className="bg-vibe-bg">gpt-4o-mini</option>
                  <option value="claude-3.5-sonnet" className="bg-vibe-bg">claude-3.5-sonnet</option>
                  <option value="claude-3.5-haiku" className="bg-vibe-bg">claude-3.5-haiku</option>
                  <option value="claude-4-opus" className="bg-vibe-bg">claude-4-opus</option>
                  <option value="gemini-2.0-flash" className="bg-vibe-bg">gemini-2.0-flash</option>
                  <option value="deepseek-v3" className="bg-vibe-bg">deepseek-v3</option>
                </select>
                <label className="inline-flex items-center gap-1.5 rounded-md border border-vibe-border bg-vibe-bg px-2.5 py-1.5 text-xs text-vibe-text">
                  <span className="text-vibe-muted">{t("promptConfig.temperature")}</span>
                  <input
                    type="number"
                    min="0"
                    max="1"
                    step="0.1"
                    value={temperature}
                    onChange={(e) => setTemperature(Number(e.target.value))}
                    className="w-10 border-0 bg-transparent text-right font-mono text-xs tabular-nums text-vibe-text focus:outline-none"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 rounded-md border border-vibe-border bg-vibe-bg px-2.5 py-1.5 text-xs text-vibe-text">
                  <span>{t("promptConfig.context")}</span>
                  <input
                    type="text"
                    value={variablesStr}
                    onChange={(e) => setVariablesStr(e.target.value)}
                    placeholder="8k"
                    className="w-10 border-0 bg-transparent font-mono text-xs text-vibe-text placeholder-vibe-faint focus:outline-none"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleAiPolish}
                  className="inline-flex items-center gap-1 text-xs text-vibe-muted transition-colors hover:text-vibe-accent"
                >
                  {t("promptConfig.advanced")} <Sparkles className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>

              {/* Editor tabs + autosave status */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center rounded-md border border-vibe-border bg-vibe-card p-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab("editor")}
                    aria-pressed={activeTab === "editor"}
                    className={
                      "rounded px-3 py-1 text-xs transition-colors " +
                      (activeTab === "editor"
                        ? "bg-vibe-bg font-medium text-vibe-text shadow-sm"
                        : "text-vibe-muted hover:text-vibe-text")
                    }
                  >
                    {t("editorTabs.editor")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("preview")}
                    aria-pressed={activeTab === "preview"}
                    className={
                      "rounded px-3 py-1 text-xs transition-colors " +
                      (activeTab === "preview"
                        ? "bg-vibe-bg font-medium text-vibe-text shadow-sm"
                        : "text-vibe-muted hover:text-vibe-text")
                    }
                  >
                    {t("editorTabs.preview")}
                  </button>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-vibe-muted">
                  <span
                    aria-hidden="true"
                    className={
                      "h-1.5 w-1.5 rounded-full " +
                      (draftTime ? "bg-vibe-success" : "bg-vibe-faint")
                    }
                  />
                  {draftTime
                    ? t("draftAutosave", { time: draftTime, chars: charCount })
                    : t("tokensLabel", { n: tokens })}
                </span>
              </div>

              {/* Editor body */}
              {activeTab === "editor" ? (
                <div className="relative">
                  <textarea
                    ref={textareaRef}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder={t("contentPlaceholder")}
                    data-testid="publish-content"
                    className="h-44 w-full resize-none rounded-md border border-vibe-border bg-vibe-bg p-3.5 font-mono text-sm leading-relaxed text-vibe-text placeholder-vibe-faint focus:border-vibe-accent/50 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={insertCodeBlock}
                    className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2.5 py-1.5 text-xs text-vibe-muted transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent"
                    title={t("insertCodeTitle")}
                  >
                    <Code2 className="h-3 w-3" />
                    {t("codeButton")}
                  </button>
                </div>
              ) : (
                <div className="h-44 overflow-y-auto rounded-md border border-vibe-border bg-vibe-bg p-3.5 prose prose-sm max-w-none dark:prose-invert">
                  {content ? (
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
                  ) : (
                    <p className="text-xs italic text-vibe-faint">{t("previewPlaceholder")}</p>
                  )}
                </div>
              )}

              {/* Change note + version hint */}
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="publish-change-note" className="shrink-0 text-xs font-medium text-vibe-text">
                  {t("changeNoteLabel")}
                </label>
                <input
                  id="publish-change-note"
                  type="text"
                  placeholder={t("changeNotePlaceholder")}
                  className="min-w-0 flex-1 rounded-md border border-vibe-border bg-vibe-bg px-3 py-1.5 text-xs text-vibe-text placeholder-vibe-faint focus:border-vibe-accent/50 focus:outline-none"
                />
                <span className="rounded-full bg-vibe-card px-2 py-0.5 text-[11px] text-vibe-muted">
                  {t("willPublishVersion", { version: versionCount + 1 })}
                </span>
              </div>
            </div>
          </div>

          {/* Publish pre-check + funds gate */}
          <PrecheckBar title={title} content={content} postType={postType} />

          {/* Prompt template fields — preserved from the baseline contract, below the first screen */}
          {promptFields}

          {/* Footer action row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-xs text-vibe-muted">
              {error && (
                <span role="alert" className="text-vibe-danger">{error}</span>
              )}
              {!error && t("precheck.queueNote")}
            </span>
            <div className="flex items-center gap-2">
              {isAdmin && (
                <span className="text-xs text-vibe-accent">{t("adminNotice")}</span>
              )}
              <button
                type="button"
                onClick={handleSaveDraft}
                className="inline-flex items-center gap-1.5 rounded-md border border-vibe-border bg-vibe-card px-3 py-1.5 text-xs text-vibe-text transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent"
              >
                <Save className="h-3.5 w-3.5" />
                {t("saveDraft")}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-md bg-vibe-accent px-4 py-1.5 text-xs font-medium text-vibe-on-accent transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? t("publishing") : t("publish")}
              </button>
            </div>
          </div>
        </div>

        {/* Right rail: personal draft/creation/feed counts + account + maintenance */}
        <aside className="space-y-3" aria-label={t("publishRailAria")}>
          <section className="rounded-lg border border-vibe-border bg-vibe-surface">
            <h2 className="border-b border-vibe-border px-3 py-2 text-xs font-semibold text-vibe-text">
              {t("rail.my")}
            </h2>
            <ul className="divide-y divide-vibe-border px-3 text-xs text-vibe-text">
              <li className="flex items-center justify-between py-2">
                <span className="inline-flex items-center gap-2">
                  <Terminal className="h-3.5 w-3.5 text-vibe-muted" aria-hidden="true" />
                  {t("rail.drafts")}
                </span>
                <span className="rounded-full bg-vibe-accent/10 px-2 py-0.5 font-mono text-[11px] tabular-nums text-vibe-accent">
                  {useDraftCount()}
                </span>
              </li>
              <li className="flex items-center justify-between py-2">
                <span className="inline-flex items-center gap-2">
                  <Code2 className="h-3.5 w-3.5 text-vibe-muted" aria-hidden="true" />
                  {t("rail.creations")}
                </span>
                <span className="rounded-full bg-vibe-accent/10 px-2 py-0.5 font-mono text-[11px] tabular-nums text-vibe-accent">
                  {t("rail.notRecorded")}
                </span>
              </li>
              <li className="flex items-center justify-between py-2">
                <span className="inline-flex items-center gap-2">
                  <Send className="h-3.5 w-3.5 text-vibe-muted" aria-hidden="true" />
                  {t("rail.flow")}
                </span>
                <span className="rounded-full bg-vibe-accent/10 px-2 py-0.5 font-mono text-[11px] tabular-nums text-vibe-accent">
                  {t("rail.notRecorded")}
                </span>
              </li>
              <li className="flex items-center justify-between py-2">
                <span className="inline-flex items-center gap-2">
                  <Tag className="h-3.5 w-3.5 text-vibe-muted" aria-hidden="true" />
                  {t("rail.messages")}
                </span>
                <span className="rounded-full bg-vibe-accent/10 px-2 py-0.5 font-mono text-[11px] tabular-nums text-vibe-accent">
                  {t("rail.notRecorded")}
                </span>
              </li>
            </ul>
          </section>

          <section className="rounded-lg border border-vibe-border bg-vibe-surface">
            <h2 className="border-b border-vibe-border px-3 py-2 text-xs font-semibold text-vibe-text">
              {t("rail.account")}
            </h2>
            <div className="space-y-1 px-3 py-2 text-xs text-vibe-muted">
              <p>⚙ {t("rail.settings")}</p>
              <p>◉ {t("rail.profile")}</p>
            </div>
          </section>

          <section className="rounded-lg border border-vibe-border bg-vibe-surface">
            <div className="flex items-center justify-between border-b border-vibe-border px-3 py-2">
              <h2 className="text-xs font-semibold text-vibe-text">{t("rail.maintenance")}</h2>
              <span className="text-[11px] text-vibe-faint">{t("rail.adminVisible")}</span>
            </div>
            <div className="space-y-1 px-3 py-2 text-xs text-vibe-muted">
              <p>{t("rail.auditQueue")}</p>
              <p>{t("rail.dashboard")}</p>
              <p>{t("rail.agentLogs")}</p>
            </div>
          </section>

          <section className="rounded-lg border border-vibe-border bg-vibe-surface px-3 py-2.5">
            <h2 className="text-xs font-semibold text-vibe-text">{t("rail.localDraftTitle")}</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-vibe-muted">
              {t("rail.localDraftBody")}
            </p>
          </section>
        </aside>
      </form>
    </div>
  );
}

/** Reads the device-local draft count so the rail number is truthful. */
function useDraftCount(): number {
  const [count, setCount] = useState(() => {
    try {
      const drafts = JSON.parse(localStorage.getItem(DRAFT_KEY) || "[]");
      return Array.isArray(drafts) ? drafts.length : 0;
    } catch {
      return 0;
    }
  });
  useEffect(() => {
    const sync = () => {
      try {
        const drafts = JSON.parse(localStorage.getItem(DRAFT_KEY) || "[]");
        setCount(Array.isArray(drafts) ? drafts.length : 0);
      } catch {
        setCount(0);
      }
    };
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);
  return count;
}
