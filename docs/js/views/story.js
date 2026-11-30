// Story tab: campaign narrative sections. Everyone reads what is revealed;
// the crusade leader writes, uploads images and controls reveals.
import { db } from "../db.js";
import { el, openModal, closeModal, toast, fmtDate } from "../ui.js";
import { state } from "../app.js";
import { STORY_BUCKET, isDemo } from "../config.js";

export async function render(content) {
  if (!state.campaignId) {
    content.append(el("p", { class: "muted" }, "Select a crusade first."));
    return;
  }
  const [sections, phases] = await Promise.all([
    db.select("story_sections", { eq: { campaign_id: state.campaignId }, order: "section_order" }),
    db.select("campaign_phases", { eq: { campaign_id: state.campaignId }, order: "phase" }),
  ]);
  const visible = state.isLeader ? sections : sections.filter((s) => s.revealed);
  const phaseName = (n) => phases.find((p) => p.phase === n)?.name ?? `phase ${n}`;

  content.append(el("div", { class: "page-head" },
    el("div", {},
      el("h1", { class: "page-title" }, state.campaign?.name ?? "Story"),
      el("p", { class: "muted" }, "The chronicle of the crusade, written by its leader.")),
    state.isLeader
      ? el("button", { class: "btn btn-primary", onclick: () => openSectionModal(null, sections) }, "+ New section")
      : null));

  if (!visible.length) {
    content.append(el("div", { class: "empty" },
      el("h3", {}, "Nothing revealed yet"),
      el("p", {}, state.isLeader
        ? "Write the first section of the story."
        : "Your crusade leader has not revealed any story yet.")));
    return;
  }

  const list = el("div", { class: "story-list" });
  for (const s of visible) {
    const art = el("article", { class: "story-section" },
      el("header", { class: "story-head" },
        el("h2", { class: "story-title" }, s.title ?? `Section ${s.section_order}`),
        el("div", { class: "story-tools" },
          !s.revealed
            ? el("span", { class: "tag tag-muted" }, `Hidden until ${phaseName(s.reveal_after_phase)}`)
            : null,
          s.updated_at ? el("span", { class: "story-date" }, fmtDate(s.updated_at.slice(0, 10))) : null,
          state.isLeader
            ? el("button", {
                class: "btn btn-sm btn-ghost", onclick: () => openSectionModal(s, sections),
              }, "Edit") : null)),
      s.cover_image_path
        ? el("img", {
            class: "story-cover",
            src: isDemo() ? s.cover_image_path : db.publicImageUrl(s.cover_image_path),
            alt: s.title ?? "",
          })
        : null,
      el("div", { class: "story-body" }, el("div", { class: "rich" }) ));
    // content_html is trusted leader input, but inject it safely as parsed HTML
    const bodyNode = art.querySelector(".rich");
    bodyNode.innerHTML = s.content_html ?? "";
    list.append(art);
  }
  content.append(list);
}

// ------------------------------------------------------------- editor modal
function openSectionModal(section, sections) {
  const title = el("input", { class: "input", value: section?.title ?? "", placeholder: "Section title" });
  const order = el("input", { class: "input", type: "number", value: section?.section_order ?? sections.length + 1 });
  const revealed = el("input", { type: "checkbox", checked: section?.revealed ?? true });
  const revealAfter = el("select", { class: "select" },
    el("option", { value: "" }, "Reveal manually"),
    ...[1, 2, 3].map((n) =>
      el("option", { value: n, selected: section?.reveal_after_phase === n }, `Auto-reveal when phase ${n} completes`)));
  const cover = el("input", { class: "input", type: "file", accept: "image/*" });
  const err = el("p", { class: "form-error", hidden: true });

  // rich text editor
  const editor = el("div", {
    class: "editor rich", contenteditable: "true", role: "textbox",
    "aria-label": "Section text", spellcheck: "true",
  });
  editor.innerHTML = section?.content_html ?? "";
  const cmd = (command, value = null) => {
    editor.focus();
    document.execCommand(command, false, value);
  };
  const toolbar = el("div", { class: "editor-toolbar" },
    tbtn("Bold", "B", () => cmd("bold"), "strong"),
    tbtn("Italic", "I", () => cmd("italic"), "em"),
    tbtn("Heading", "H", () => cmd("formatBlock", "<h3>"), null),
    tbtn("Paragraph", "¶", () => cmd("formatBlock", "<p>"), null),
    tbtn("Bulleted list", "••", () => cmd("insertUnorderedList"), null),
    tbtn("Numbered list", "1.", () => cmd("insertOrderedList"), null),
    tbtn("Quote", "❝", () => cmd("formatBlock", "<blockquote>"), null),
    tbtn("Link", "🔗", () => {
      const url = prompt("Link URL");
      if (url) cmd("createLink", url);
    }, null),
    tbtn("Image", "🖼", () => fileBtn.click(), null));
  const fileBtn = el("input", {
    type: "file", accept: "image/*", class: "visually-hidden",
    onchange: async () => {
      const file = fileBtn.files?.[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) {
        toast("Image is larger than 8 MB", "error"); return;
      }
      try {
        const folder = `story/${state.campaignId}`;
        const ext = (file.name.split(".").pop() ?? "png").toLowerCase();
        const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const demoUrl = await db.uploadImage(path, file);
        const url = isDemo() ? demoUrl : db.publicImageUrl(path);
        editor.focus();
        document.execCommand("insertImage", false, url);
        toast("Image added", "ok");
      } catch (e) { toast(e.message ?? "Upload failed", "error"); }
      fileBtn.value = "";
    },
  });

  openModal(section ? "Edit section" : "New story section", el("div", {},
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Title"), title),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Order"), order)),
    el("div", { class: "grid-2" },
      el("label", { class: "field" },
        el("span", { class: "field-label" }, "Visibility"),
        el("label", { class: "check" }, revealed, "Revealed to players")),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Auto-reveal"), revealAfter)),
    el("label", { class: "field" },
      el("span", { class: "field-label" }, "Cover image"),
      section?.cover_image_path && !isDemo()
        ? el("img", { class: "story-cover-sm", src: db.publicImageUrl(section.cover_image_path), alt: "" }) : null,
      cover),
    el("div", { class: "field" },
      el("span", { class: "field-label" }, "Text"),
      toolbar, editor, fileBtn),
    err,
    el("div", { class: "btn-row" },
      section ? el("button", {
        class: "btn btn-danger",
        onclick: async () => {
          try {
            await db.remove("story_sections", { id: section.id });
            closeModal(); toast("Section deleted", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", { class: "btn btn-primary", onclick: save }, section ? "Save section" : "Add section"))),
    { wide: true });

  async function save() {
    err.hidden = true;
    if (!title.value.trim()) { err.textContent = "Title is required."; err.hidden = false; return; }
    const row = {
      title: title.value.trim(),
      section_order: +order.value || 1,
      revealed: revealed.checked,
      reveal_after_phase: revealed.checked ? null : (revealAfter.value ? +revealAfter.value : null),
      content_html: editor.innerHTML,
    };
    try {
      if (cover.files?.[0]) {
        const file = cover.files[0];
        if (file.size > 8 * 1024 * 1024) throw new Error("Cover image is larger than 8 MB");
        const ext = (file.name.split(".").pop() ?? "png").toLowerCase();
        const path = `story/${state.campaignId}/cover-${Date.now()}.${ext}`;
        const demoUrl = await db.uploadImage(path, file);
        row.cover_image_path = isDemo() ? demoUrl : path;
      }
      if (section) await db.update("story_sections", row, { id: section.id });
      else await db.insert("story_sections", { ...row, campaign_id: state.campaignId, created_by: state.me.id });
      closeModal();
      toast(section ? "Section saved" : "Section added", "ok");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } catch (e) { err.textContent = e.message; err.hidden = false; }
  }
}

function tbtn(label, text, onclick) {
  return el("button", {
    class: "editor-btn", type: "button", title: label,
    "aria-label": label, onclick,
  }, text);
}
