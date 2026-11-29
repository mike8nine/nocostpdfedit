// The list of tool pages and landing pages: structure only. All text lives in i18n/site.<language>.json.
//
// kind "editor": landing page that opens the file in the full editor (handoff = editor tool that is picked on open).
// kind "tool":   page that does the job itself (assets/tools.js). "preset" sets form values when the tool loads.
// landing: true = extra page for one search phrase. It reuses a tool, is not in the main grid, and links to "parent".
export const TOOLS = [
  {slug: "edit-pdf", group: "Edit and sign", icon: "edit", kind: "editor", handoff: ""},
  {slug: "sign-pdf", group: "Edit and sign", icon: "sign", kind: "editor", handoff: "draw"},
  {slug: "redact-pdf", group: "Edit and sign", icon: "redact", kind: "editor", handoff: "redact"},
  {slug: "merge-pdf", group: "Pages", icon: "merge", kind: "tool", tool: "merge", multiple: true, accept: "pdf"},
  {slug: "split-pdf", group: "Pages", icon: "split", kind: "tool", tool: "split", accept: "pdf"},
  {slug: "organize-pdf", group: "Pages", icon: "organize", kind: "tool", tool: "organize", accept: "pdf"},
  {slug: "compress-pdf", group: "Convert and shrink", icon: "compress", kind: "tool", tool: "compress", accept: "pdf"},
  {slug: "pdf-to-jpg", group: "Convert and shrink", icon: "image", kind: "tool", tool: "pdf-to-jpg", accept: "pdf"},
  {slug: "jpg-to-pdf", group: "Convert and shrink", icon: "file-plus", kind: "tool", tool: "jpg-to-pdf", multiple: true, accept: "image"},
  {slug: "ocr-pdf", group: "Convert and shrink", icon: "scan", kind: "tool", tool: "ocr", accept: "pdf"},
  {slug: "watermark-pdf", group: "Finish", icon: "watermark", kind: "tool", tool: "watermark", accept: "pdf"},
  {slug: "page-numbers", group: "Finish", icon: "numbers", kind: "tool", tool: "page-numbers", accept: "pdf"},
  {slug: "protect-pdf", group: "Finish", icon: "lock", kind: "tool", tool: "protect", accept: "pdf"},
  {slug: "unlock-pdf", group: "Finish", icon: "unlock", kind: "tool", tool: "unlock", accept: "pdf"},
  {slug: "pdf-editor-without-upload", landing: true, parent: "edit-pdf", group: "Edit and sign", icon: "lock", kind: "editor", handoff: ""},
  {slug: "add-text-to-pdf", landing: true, parent: "edit-pdf", group: "Edit and sign", icon: "text", kind: "editor", handoff: "text"},
  {slug: "delete-pdf-pages", landing: true, parent: "organize-pdf", group: "Pages", icon: "trash", kind: "tool", tool: "organize", accept: "pdf"},
  {slug: "rotate-pdf", landing: true, parent: "organize-pdf", group: "Pages", icon: "rotate", kind: "tool", tool: "organize", accept: "pdf"},
  {slug: "extract-pdf-pages", landing: true, parent: "split-pdf", group: "Pages", icon: "split", kind: "tool", tool: "split", accept: "pdf", preset: {mode: "pick"}},
  {slug: "merge-pdf-without-watermark", landing: true, parent: "merge-pdf", group: "Pages", icon: "merge", kind: "tool", tool: "merge", multiple: true, accept: "pdf"},
  {slug: "compress-pdf-for-email", landing: true, parent: "compress-pdf", group: "Convert and shrink", icon: "compress", kind: "tool", tool: "compress", accept: "pdf"},
  {slug: "png-to-pdf", landing: true, parent: "jpg-to-pdf", group: "Convert and shrink", icon: "file-plus", kind: "tool", tool: "jpg-to-pdf", multiple: true, accept: "image"},
  {slug: "pdf-to-png", landing: true, parent: "pdf-to-jpg", group: "Convert and shrink", icon: "image", kind: "tool", tool: "pdf-to-jpg", accept: "pdf", preset: {type: "png"}},
  // Pages for one kind of private document (doc: true puts them in the "Private papers" block on the home page).
  {slug: "redact-bank-statement", landing: true, doc: true, parent: "redact-pdf", group: "Edit and sign", icon: "redact", kind: "editor", handoff: "redact"},
  {slug: "merge-bank-statements", landing: true, doc: true, parent: "merge-pdf", group: "Pages", icon: "merge", kind: "tool", tool: "merge", multiple: true, accept: "pdf"},
  {slug: "edit-invoice-pdf", landing: true, doc: true, parent: "edit-pdf", group: "Edit and sign", icon: "text", kind: "editor", handoff: "text"},
  {slug: "sign-contract-pdf", landing: true, doc: true, parent: "sign-pdf", group: "Edit and sign", icon: "sign", kind: "editor", handoff: "draw"},
  {slug: "redact-payslip", landing: true, doc: true, parent: "redact-pdf", group: "Edit and sign", icon: "redact", kind: "editor", handoff: "redact"},
  {slug: "watermark-id-copy", landing: true, doc: true, parent: "watermark-pdf", group: "Finish", icon: "watermark", kind: "tool", tool: "watermark", accept: "pdf", preset: {tile: true}},
  {slug: "redact-medical-records", landing: true, doc: true, parent: "redact-pdf", group: "Edit and sign", icon: "redact", kind: "editor", handoff: "redact"},
];

export const GUIDES = [{ slug: "are-online-pdf-tools-safe" }, { slug: "private-pdf-editor-for-sensitive-documents" }];

// Languages. English is served at the site root. The others are served under /<code>/.
export const LANGS = ["en", "es", "de", "fr", "pl", "cs", "ru", "zh", "pt", "it"];
