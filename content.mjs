// All page text for the tools and landing pages. build.mjs turns this into HTML.
// Titles stay under 60 characters and descriptions under 155 (search engines cut longer ones).
// Text sources: seo/keyword-research.md (titles, H1, questions). Answers must stay true to what the tools do.
// In "faq" and "more" text, [words](/page) makes a link.
//
// kind "editor": landing page that opens the file in the full editor (handoff = tool that is picked on open).
// kind "tool":   page that does the job itself (assets/tools.js). "preset" sets form values when the tool loads.
// landing: true = extra page for one search phrase. It reuses a tool, is not in the main grid, and links to "parent".

export const TOOLS = [
  /* ------------------------------------------------------------ Edit and sign */
  { slug: "edit-pdf", group: "Edit and sign", icon: "edit", name: "Edit PDF", kind: "editor", handoff: "",
    short: "Add text, pictures, shapes and notes.",
    title: "Edit PDF Free in Your Browser - No Upload, No Watermark",
    desc: "Add text, highlights, drawings and pictures to a PDF. Free, no sign-up, no watermark. The file opens in your browser and is never uploaded.",
    h1: "Edit a PDF free in your browser, without uploading it",
    lead: "Type on the page, highlight lines, draw, place pictures and move pages around. The file opens on this device and stays here.",
    how: "How to edit a PDF",
    steps: ["Choose your PDF. It opens in the editor.", "Pick a tool, then click or drag on the page.", "Select Save. The edited PDF goes to your Downloads folder."],
    more: [
      ["Why no upload matters when you edit", "The PDFs that people need to change are often private: contracts, payslips, forms with an address or an ID number. Here the file is read from your disk into the browser tab and changed in your computer's memory. It is not sent to a server, so there is no copy of it anywhere else."],
      ["What the editor can and cannot do", "You can add text, highlight, underline, strike out, draw, add boxes and ellipses, add notes, place pictures, black out content, and reorder, rotate or delete pages. You cannot change the words that are already in the PDF. To replace a word, cover it and type the new word on top."],
    ],
    faq: [
      ["How can I edit a PDF without Adobe Acrobat?", "Open the PDF here. The editor runs in Chrome, Edge, Firefox and Safari, so you install nothing. Add your changes and select Save."],
      ["Can I change the text that is already in the PDF?", "Not yet. You can cover old text with a redaction box, then type new text on top with the Text tool. You can add as much new text as you want."],
      ["Does the editor put a watermark on my file?", "No. Your file gets only the changes that you make."],
      ["How do I type on a PDF?", "Pick the Text tool, click where the words must go, and type. You can set the font, the size and the colour. See also [Add text to a PDF](/add-text-to-pdf)."],
      ["Is it safe to edit a PDF online?", "It depends on where the file goes. Most sites upload it to their servers. This site does not: the work happens in your browser. Read more in [Are online PDF tools safe?](/are-online-pdf-tools-safe)"],
    ] },
  { slug: "sign-pdf", group: "Edit and sign", icon: "sign", name: "Sign PDF", kind: "editor", handoff: "draw",
    short: "Draw your signature on the page.",
    title: "Sign PDF Free Without Uploading - No Account Needed",
    desc: "Draw your signature or add a photo of it, then place it on the PDF. Free, no account, no watermark. The file never leaves your device.",
    h1: "Sign a PDF without uploading it",
    lead: "Draw your signature with a mouse, a pen or your finger and put it where it belongs. A signed contract is private, so the file stays on this device.",
    how: "How to sign a PDF",
    steps: ["Choose the PDF that you must sign.", "The Draw tool is ready. Sign on the line. Use Undo if you want a second try.", "Select Save and send the signed file."],
    more: [
      ["Why sign without an upload", "A document that needs your signature usually holds your name, your address and the terms of a deal. Your signature is also something you do not want copied. Here the page and your signature stay in your browser tab."],
      ["Tips for a clean signature", "Zoom in before you sign: the line gets smoother. On a phone, turn the phone sideways for more room. Set the line width to 2 or 3 for a pen-like look. Use the Text tool to add the date and your printed name."],
    ],
    faq: [
      ["How do I sign a PDF without printing it?", "Open the PDF here, draw your signature on the signature line and select Save. You do not need a printer or a scanner."],
      ["Is a drawn signature legally valid?", "For many everyday papers, a drawn signature shows that you agree. Some papers need a certified digital signature. Rules differ by country and by type of document, so ask the person who receives the document if you are not sure."],
      ["Is it safe to sign a PDF online?", "On this site the file is not uploaded. It is opened, signed and saved inside your browser."],
      ["Can I use a photo of my signature?", "Yes. Pick the Image tool and choose the photo. A PNG with a clear background looks best."],
      ["Can I sign a PDF on my phone?", "Yes. The editor has a phone layout. Pick Draw in the bar at the bottom and sign with your finger."],
    ] },
  { slug: "redact-pdf", group: "Edit and sign", icon: "redact", name: "Redact PDF", kind: "editor", handoff: "redact",
    short: "Black out private details for good.",
    title: "Redact PDF Free - Permanently Remove Text, No Upload",
    desc: "Black out names, numbers and other private text in a PDF. The content is removed, not only covered. Free, no sign-up, nothing is uploaded.",
    h1: "Redact a PDF for free: the hidden part is really gone",
    lead: "Drag a black box over names, numbers or anything private. When you save, the content under the box is removed from the file, not only covered.",
    how: "How to redact a PDF",
    steps: ["Choose your PDF.", "The Redact tool is ready. Drag over each part that must go.", "Select Save. Pages with a black box are saved as pictures, so nothing can be copied from under the box."],
    more: [
      ["A black box alone is not a redaction", "If you draw a black rectangle in an office program or use a black highlighter, the words are still in the file. Anyone can select them, copy them or search for them. A real redaction takes the content out of the file."],
      ["How this tool removes the content", "Each page that has a redaction box is rebuilt as a picture with the box painted in. The text layer of that page is gone, so there is nothing under the box to recover. Pages with no box stay as they are and keep their text."],
    ],
    faq: [
      ["Can redacted text be recovered from a PDF?", "Not from a file saved here. The page under a redaction box is saved as a picture, so the text is no longer in the file."],
      ["Why is a black rectangle or a black highlight not a real redaction?", "It only sits on top of the text. The text is still in the file, and anyone can copy it out or find it with search."],
      ["How do I redact a PDF without Adobe Acrobat?", "Open the PDF here, drag the Redact tool over the private parts and select Save. It is free and you install nothing."],
      ["How do I check that my redaction worked?", "Open the saved file. Try to select the text under the black box, and search for a word that was there. You will find nothing."],
      ["Can I undo a redaction?", "Yes, until you save. The saved file cannot be reversed, so keep your original if you may need it."],
    ] },

  /* ------------------------------------------------------------ Pages */
  { slug: "merge-pdf", group: "Pages", icon: "merge", name: "Merge PDF", kind: "tool", tool: "merge", multiple: true, accept: "pdf",
    short: "Join many PDFs into one file.",
    title: "Merge PDF Free - No Watermark, No Sign-Up, No Upload",
    desc: "Combine PDF files into one in your browser. No watermark, no account, no file limit set by us. Your files are never uploaded.",
    h1: "Merge PDF files into one, free and without uploading",
    lead: "Add your files, put them in order and join them. Every page stays exactly as it was.",
    pick: "Choose PDF files", dropText: "or drop them here",
    how: "How to merge PDFs",
    steps: ["Choose two or more PDF files.", "Drag the rows until the order is right.", "Select Merge PDFs, then Download."],
    more: [
      ["Why merge without an upload", "People often join private papers: a signed contract with its appendix, bank statements, an application with ID scans. Here the files are joined in your computer's memory. None of them is sent anywhere."],
      ["Limits", "We set no limit on the number of files or on their size. The limit is the free memory of your device. Files that are locked with a password cannot be merged: remove the password first."],
    ],
    faq: [
      ["How do I combine PDF files without Adobe Acrobat?", "Add the files here, set the order and select Merge PDFs. It works in any current browser."],
      ["Is there a limit on size or number of files?", "We set no limit. The work happens in your computer's memory, so very large files need a device with enough free memory."],
      ["Does merging add a watermark or lower the quality?", "No. Pages are copied as they are. Nothing is compressed again and nothing is added."],
      ["How do I change the order of the files before I merge them?", "Drag a row up or down, or use the arrow buttons on the row."],
      ["Can I merge only some pages of a file?", "First use [Split PDF](/split-pdf) to pull out the pages you want. Then merge the result."],
    ] },
  { slug: "split-pdf", group: "Pages", icon: "split", name: "Split PDF", kind: "tool", tool: "split", accept: "pdf",
    short: "Pull out pages or cut a file into parts.",
    title: "Split PDF Free - Extract Pages Without Uploading",
    desc: "Pull pages out of a PDF, save every page as its own file, or cut it into parts. Free, no sign-up. The file stays on your device.",
    h1: "Split a PDF or extract pages, free and without uploading",
    lead: "Take the pages you need into a new file, give every page its own file, or cut a long document into equal parts.",
    pick: "Choose a PDF", dropText: "or drop it here",
    how: "How to split a PDF",
    steps: ["Choose your PDF.", "Say how to split it. For chosen pages, write them like 1-3, 5.", "Select Split PDF, then Download."],
    more: [
      ["Three ways to split", "“Pull out pages” makes one new PDF from the pages you name. “One file per page” gives every page its own PDF. “Cut into equal parts” starts a new PDF after a fixed number of pages, which helps when a mail service or a web form has a size limit."],
      ["Your original is safe", "The tool reads your file and writes new ones. The file on your disk does not change."],
    ],
    faq: [
      ["How do I save one page of a PDF as a separate file?", "Pick “Pull out pages”, write the page number, and select Split PDF. You get a PDF with only that page."],
      ["How do I split a PDF into single pages?", "Pick “One file per page”. You get all the pages in one ZIP file."],
      ["How do I write a page range?", "Use commas between pages and a dash for a range. Example: 1-3, 5, 8-10 gives pages 1, 2, 3, 5, 8, 9 and 10."],
      ["Why do I get a ZIP file?", "When the result is more than one PDF, we put them in one ZIP file so that you download once. Windows and macOS open ZIP files with a double-click."],
      ["Is my original file changed?", "No. You always get new files."],
    ] },
  { slug: "organize-pdf", group: "Pages", icon: "organize", name: "Organize pages", kind: "tool", tool: "organize", accept: "pdf",
    short: "Reorder, turn and delete pages.",
    title: "Reorder, Rotate and Delete PDF Pages Free - No Upload",
    desc: "Drag PDF pages into a new order, rotate sideways pages and delete the ones you do not need. Free, no sign-up, and nothing is uploaded.",
    h1: "Reorder, rotate and delete PDF pages for free",
    lead: "See every page as a small picture. Drag pages into a new order, turn the ones that are sideways and remove the ones you do not need.",
    pick: "Choose a PDF", dropText: "or drop it here",
    how: "How to organize pages",
    steps: ["Choose your PDF. Its pages show as small pictures.", "Drag to reorder. Use the buttons under a page to turn or remove it.", "Select Save PDF, then Download."],
    more: [
      ["Good for scans", "A scanner often gives pages in the wrong order, sideways or with empty backs. Here you fix all three in one pass and save a clean file."],
      ["Nothing is lost until you save", "A removed page only turns pale. Select its bin button again to bring it back. Your original file on disk does not change."],
    ],
    faq: [
      ["How do I delete a page from a PDF without Adobe Acrobat?", "Open the PDF here and select the bin button under the page. Then select Save PDF. See also [Delete PDF pages](/delete-pdf-pages)."],
      ["How do I rotate a PDF and save it that way?", "Use the turn button under a page, or Turn all left and Turn all right. The saved file keeps the new direction. See also [Rotate PDF](/rotate-pdf)."],
      ["How do I rearrange the pages in a PDF?", "Drag a page to its new place, or use the arrow buttons under the page."],
      ["How do I turn every page at once?", "Use Turn all left or Turn all right above the pages."],
      ["I removed a page by mistake. Can I get it back?", "Yes. Select the bin button on that page again. A removed page only leaves the file when you save."],
    ] },

  /* ------------------------------------------------------------ Convert and shrink */
  { slug: "compress-pdf", group: "Convert and shrink", icon: "compress", name: "Compress PDF", kind: "tool", tool: "compress", accept: "pdf",
    short: "Make a PDF smaller for email.",
    title: "Compress PDF Free Without Uploading - Shrink for Email",
    desc: "Make a PDF smaller so that it fits in an email or an upload form. See the new size before you download. Free, no sign-up, no upload.",
    h1: "Compress a PDF for free, without uploading it",
    lead: "Shrink scans and picture-heavy files so that they fit in an email. You see the saving before you download.",
    pick: "Choose a PDF", dropText: "or drop it here",
    how: "How to compress a PDF",
    steps: ["Choose your PDF.", "Pick how small you want it.", "Select Compress PDF. Check the new size, then Download."],
    more: [
      ["Which setting to pick", "“Smaller” suits most scans and keeps pages easy to read. “Smallest” is for when a strict size limit matters more than looks. “Keep text selectable” only tidies the file: use it for text documents where you must still copy or search the words."],
      ["An honest limit", "The two stronger settings save each page as a picture. That is why they shrink scans so well, and why the text can no longer be selected afterwards. If the tool cannot make your file smaller, it tells you and you keep your original."],
    ],
    faq: [
      ["How do I make a PDF small enough to email?", "Pick “Smaller” and check the new size. If it is still too big, try “Smallest”. See also [Compress a PDF for email](/compress-pdf-for-email)."],
      ["Can I compress a PDF without losing quality?", "Only a little. “Keep text selectable” changes nothing you can see, but the saving is small. Large savings come from lowering the picture quality."],
      ["Why is my PDF so large?", "Most large PDFs hold scans or photos at a high resolution. One scanned page can be several megabytes."],
      ["The file did not get smaller. Why?", "Some PDFs are already packed tightly, mostly ones that hold only text. We tell you when that happens, so you can keep your original."],
      ["Why can I not select the text after compressing?", "“Smaller” and “Smallest” save each page as a picture, so the text becomes part of the picture. Use “Keep text selectable” if you need the text."],
    ] },
  { slug: "pdf-to-jpg", group: "Convert and shrink", icon: "image", name: "PDF to JPG", kind: "tool", tool: "pdf-to-jpg", accept: "pdf",
    short: "Turn pages into JPG or PNG pictures.",
    title: "PDF to JPG or PNG Free - High Quality, No Upload",
    desc: "Turn every PDF page into a sharp JPG or PNG picture. Pick the quality you need. Free, no sign-up, and the file is never uploaded.",
    h1: "Convert PDF to JPG or PNG, free and without uploading",
    lead: "Every page becomes one picture. Use it for slides, chats and anywhere a PDF does not fit.",
    pick: "Choose a PDF", dropText: "or drop it here",
    how: "How to convert a PDF to pictures",
    steps: ["Choose your PDF.", "Pick JPG or PNG and how sharp the pictures must be.", "Select Convert to pictures, then Download."],
    more: [
      ["Sharpness in plain words", "“For screens” makes small files for chats and web pages. “Good” fits most uses. “For printing” gives 300 dots per inch, which is the usual print quality. The files get much larger at that setting."],
      ["One picture per page", "A PDF with one page gives one picture. A PDF with more pages gives one ZIP file with a numbered picture for each page."],
    ],
    faq: [
      ["How do I convert a PDF to JPG without losing quality?", "Pick “For printing”. For text and line drawings, pick PNG: it keeps edges perfectly sharp. See also [PDF to PNG](/pdf-to-png)."],
      ["JPG or PNG: which do I pick?", "JPG makes small files and suits photos and scans. PNG keeps text and line drawings sharp, but the files are larger."],
      ["How do I save one PDF page as an image?", "First use [Split PDF](/split-pdf) to pull out that page. Then convert the one-page file here."],
      ["Can I convert all pages at once?", "Yes. All pages are converted in one run and come in one ZIP file."],
      ["Which setting do I need for printing (300 DPI)?", "Pick “For printing”. It makes pictures at 300 dots per inch."],
    ] },
  { slug: "jpg-to-pdf", group: "Convert and shrink", icon: "file-plus", name: "JPG to PDF", kind: "tool", tool: "jpg-to-pdf", multiple: true, accept: "image",
    short: "Make one PDF from your pictures.",
    title: "JPG to PDF Free - Combine Images Into One PDF, No Upload",
    desc: "Put JPG, PNG or WebP pictures into one PDF, one picture per page. Free, no watermark, no sign-up. Your photos are never uploaded.",
    h1: "Convert JPG and PNG pictures to one PDF, free",
    lead: "Put photos, scans or screenshots into one tidy PDF. Each picture gets its own page.",
    pick: "Choose pictures", dropText: "or drop them here",
    how: "How to make a PDF from pictures",
    steps: ["Choose your pictures. JPG, PNG and WebP all work.", "Drag the rows until the order is right. Pick a page size.", "Select Make PDF, then Download."],
    more: [
      ["Photos of documents", "A common use is to photograph a receipt, a form or an ID with a phone and send it as one PDF. These photos are private, so here they stay in your browser."],
      ["Page size and edges", "“Same as the picture” gives pages with no white edges. A4 and US Letter centre the picture on a standard page, which is better for printing. Wide pictures get a sideways page."],
    ],
    faq: [
      ["How do I combine several pictures into one PDF?", "Choose all the pictures at once, or add more with “Add more files”. Set the order and select Make PDF."],
      ["How do I turn a photo into a PDF on my phone?", "Open this page on the phone, select Choose pictures and pick the photo from your gallery. Then select Make PDF."],
      ["Can I change the order of the pictures?", "Yes. Drag a row, or use the arrow buttons on the row."],
      ["Which page size do I pick?", "“Same as the picture” gives no white edges. Pick A4 or US Letter if you will print the PDF."],
      ["Are my photos sent anywhere?", "No. The PDF is built in this browser tab."],
    ] },

  /* ------------------------------------------------------------ Finish */
  { slug: "watermark-pdf", group: "Finish", icon: "watermark", name: "Watermark PDF", kind: "tool", tool: "watermark", accept: "pdf",
    short: "Stamp text such as DRAFT on every page.",
    title: "Add Watermark to PDF Free - No Upload, No Sign-Up",
    desc: "Stamp DRAFT, CONFIDENTIAL or your own text on every page of a PDF. Set size, colour and angle. Free, and the file is never uploaded.",
    h1: "Add a text watermark to a PDF for free",
    lead: "Mark a document as a draft, a copy or confidential. Set the size, colour and direction, and see it on page 1 before you save.",
    pick: "Choose a PDF", dropText: "or drop it here",
    how: "How to add a watermark",
    steps: ["Choose your PDF.", "Write the text and adjust how it looks. The preview shows page 1.", "Select Add watermark, then Download."],
    more: [
      ["What a watermark is for", "A watermark tells the reader what a document is: a draft, a copy, a sample, or something that must not be shared. It also shows where a copy came from if you write a name in it."],
      ["Make it readable but not loud", "A diagonal mark at about 20 to 30 percent strength can be read without hiding the page. “Repeat it across the page” makes the mark harder to crop out."],
    ],
    faq: [
      ["How do I add a watermark to a PDF without Adobe Acrobat?", "Open the PDF here, write the text and select Add watermark. It is free and works in the browser."],
      ["How do I add a CONFIDENTIAL or DRAFT stamp to every page?", "Write CONFIDENTIAL or DRAFT in the text box. The mark goes on every page in the same place."],
      ["Can someone remove the watermark?", "A person with PDF software can remove it. A watermark shows what a document is. It does not lock the document."],
      ["Does the watermark go on every page?", "Yes, on every page, also on pages that are turned sideways."],
      ["Can I use letters with accents or other alphabets?", "Yes for Latin, Greek and Cyrillic letters. Chinese, Japanese and Korean are not supported yet."],
    ] },
  { slug: "page-numbers", group: "Finish", icon: "numbers", name: "Page numbers", kind: "tool", tool: "page-numbers", accept: "pdf",
    short: "Number the pages of a PDF.",
    title: "Add Page Numbers to PDF Free - No Upload, No Sign-Up",
    desc: "Number the pages of a PDF. Choose the position, the first number and whether to skip the cover page. Free, and nothing is uploaded.",
    h1: "Add page numbers to a PDF for free",
    lead: "Put a number at the top or bottom of every page. Choose the style, the first number and whether the cover page gets one.",
    pick: "Choose a PDF", dropText: "or drop it here",
    how: "How to add page numbers",
    steps: ["Choose your PDF.", "Pick where the numbers go and how they look.", "Select Add page numbers, then Download."],
    more: [
      ["When page numbers help", "Numbers make a long document easy to cite and to put back in order after printing. They are often required for court papers, theses and tender documents."],
      ["Number after you merge", "If your document comes from several files, join them first with [Merge PDF](/merge-pdf). Then add the numbers, so that they run through the whole document."],
    ],
    faq: [
      ["How do I add page numbers to a PDF without Adobe Acrobat?", "Open the PDF here, pick a position and a style, and select Add page numbers."],
      ["How do I start the page numbers on page 2?", "Tick “Put no number on the first page”. Page 2 then shows 2. If page 2 must show 1, also set “First number” to 0."],
      ["Can I start at a number other than 1?", "Yes. Set “First number”. This helps when the file is one part of a longer document."],
      ["Where do the numbers go on sideways pages?", "At the bottom or top as you read the page, also on pages that are turned."],
    ] },

  /* ------------------------------------------------------------ Landing pages (one search phrase each) */
  { slug: "pdf-editor-without-upload", landing: true, parent: "edit-pdf", group: "Edit and sign", icon: "lock", name: "PDF editor without upload", kind: "editor", handoff: "",
    title: "PDF Editor Without Uploading Files - Free, In Your Browser",
    desc: "A PDF editor that does not send your file to a server. It runs in your browser tab. Free, no account. Here is how it works and how to check it.",
    h1: "A PDF editor that does not upload your files",
    lead: "Most PDF websites copy your file to their servers to work on it. This editor works on the file inside your browser tab. The file never leaves your device.",
    how: "How to edit without an upload",
    steps: ["Choose your PDF. The browser reads it from your disk into this tab.", "Make your changes in the editor.", "Select Save. The browser writes the new file to your disk."],
    more: [
      ["What “upload” means and why sites do it", "To upload is to send a copy of your file over the internet to another company's computer. Most PDF sites do this because their PDF software runs on their servers. The copy then exists outside your control until that company deletes it."],
      ["How this site works without it", "The PDF software is part of the page itself. Your browser downloads the software once, like a picture or a font. After that, the software runs on your device and works on the file in your computer's memory."],
      ["How to check it yourself", "Press F12, open the Network panel, then open and save a PDF. You will see no request that carries your file."],
      ["Papers where this matters", "Contracts, payslips, tax forms, bank statements, medical letters, ID and passport scans, and anything with a signature."],
    ],
    faq: [
      ["Is it safe to edit a PDF online?", "It is safe when the file does not leave your device. That is how this editor works. For upload-based sites, read their privacy page first. More in [Are online PDF tools safe?](/are-online-pdf-tools-safe)"],
      ["Where does my file go?", "Nowhere. It is read from your disk into the browser tab, and the result is saved back to your disk."],
      ["Do the ads on this site see my file?", "No. Ad code runs separately from the tools and cannot read the files that you open."],
    ] },
  { slug: "add-text-to-pdf", landing: true, parent: "edit-pdf", group: "Edit and sign", icon: "text", name: "Add text to PDF", kind: "editor", handoff: "text",
    title: "Add Text to a PDF Free - Type on Any PDF, No Upload",
    desc: "Type on a PDF: fill in a form that has no fields, add a date or a note. Free, no sign-up, and the file is never uploaded.",
    h1: "Add text to a PDF and type on any page",
    lead: "Click anywhere on the page and type. Use it to fill in a form that is not fillable, to add a date next to a signature, or to write a note.",
    how: "How to type on a PDF",
    steps: ["Choose your PDF.", "The Text tool is ready. Click where the words must go and type.", "Drag the text to fine-tune its place. Then select Save."],
    more: [
      ["Fill in a form that has no fields", "Many forms are plain pictures of paper. You cannot click into them. With the Text tool you type on top of each line. Set a size that matches the form, and drag each piece of text until it sits on its line."],
      ["What this tool does not do", "It adds new text. It does not change the words that are already in the PDF, and it does not fill the built-in fields of an interactive form."],
    ],
    faq: [
      ["How do I type on a PDF?", "Open the PDF, click where you want the text, and type. You can change the font, size and colour."],
      ["How do I fill in a PDF form that is not fillable?", "Type each answer with the Text tool and drag it onto its line. Then save the PDF."],
      ["Can I move or change the text later?", "Yes, until you save. Pick Select, then drag the text. Double-click it to change the words."],
    ] },
  { slug: "delete-pdf-pages", landing: true, parent: "organize-pdf", group: "Pages", icon: "trash", name: "Delete PDF pages", kind: "tool", tool: "organize", accept: "pdf",
    title: "Delete Pages From a PDF Free - No Upload, No Sign-Up",
    desc: "Remove one page or many pages from a PDF. See every page, pick the ones to delete and save. Free, and the file is never uploaded.",
    h1: "Delete pages from a PDF for free",
    lead: "See all pages as small pictures, mark the ones you do not want, and save a PDF without them.",
    pick: "Choose a PDF", dropText: "or drop it here",
    how: "How to delete pages from a PDF",
    steps: ["Choose your PDF.", "Select the bin button under each page that must go. The page turns pale.", "Select Save PDF, then Download."],
    more: [
      ["Typical uses", "Remove the empty backs of a two-sided scan. Drop a cover sheet or an advert page. Take out pages with private details before you send the file to someone."],
      ["Check before you send", "Deleting a page removes that page only. If private details are on a page that you keep, black them out with [Redact PDF](/redact-pdf)."],
    ],
    faq: [
      ["How do I delete a page from a PDF without Acrobat?", "Open the PDF here, select the bin button under the page and save. It is free."],
      ["Can I get a deleted page back?", "Yes, until you save: select the bin button again. After that, your original file still has every page."],
      ["Can I delete many pages at once?", "Yes. Mark as many pages as you want, then save once."],
    ] },
  { slug: "rotate-pdf", landing: true, parent: "organize-pdf", group: "Pages", icon: "rotate", name: "Rotate PDF", kind: "tool", tool: "organize", accept: "pdf",
    title: "Rotate PDF and Save It Free - One Page or All, No Upload",
    desc: "Turn sideways or upside-down PDF pages and save the file that way. Rotate one page or all pages. Free, and nothing is uploaded.",
    h1: "Rotate a PDF and save it that way",
    lead: "Turn one page or every page by a quarter turn. The saved file keeps the new direction, in every PDF viewer.",
    pick: "Choose a PDF", dropText: "or drop it here",
    how: "How to rotate a PDF",
    steps: ["Choose your PDF.", "Use the turn button under a page, or Turn all left and Turn all right.", "Select Save PDF, then Download."],
    more: [
      ["Why the turn is lost in a viewer", "Many PDF viewers turn only what you see on the screen. When you close the file, the turn is gone, and the next person sees the page sideways again. This tool writes the turn into the file."],
      ["Scans that are upside down", "Select the turn button two times to turn a page by a half turn. Mixed scans, with some pages upright and some sideways, are fixed page by page."],
    ],
    faq: [
      ["How do I rotate a PDF and save it?", "Turn the pages here and select Save PDF. The downloaded file opens the right way up everywhere."],
      ["How do I rotate only one page?", "Use the turn button under that page. The other pages do not change."],
      ["Does rotating lower the quality?", "No. The page content is not changed. Only its direction is."],
    ] },
  { slug: "extract-pdf-pages", landing: true, parent: "split-pdf", group: "Pages", icon: "split", name: "Extract PDF pages", kind: "tool", tool: "split", accept: "pdf", preset: { mode: "pick" },
    title: "Extract Pages From a PDF Free - No Upload, No Sign-Up",
    desc: "Save one page or a range of pages from a PDF as a new file. Write the pages you want, like 1-3, 5. Free, and nothing is uploaded.",
    h1: "Extract pages from a PDF into a new file",
    lead: "Name the pages you need and get a new PDF with only those pages. Your original file stays whole.",
    pick: "Choose a PDF", dropText: "or drop it here",
    how: "How to extract pages",
    steps: ["Choose your PDF.", "Under “Pull out pages”, write the pages. Example: 1-3, 5.", "Select Split PDF, then Download."],
    more: [
      ["Send only what is needed", "A long PDF often holds more than the other person should see. Extract the one invoice from a year of statements, or the signed page from a long contract, and send only that."],
      ["How to write the pages", "A comma separates pages: 2, 7. A dash makes a range: 4-9. You can mix them: 1-3, 5, 8-10. The pages come out in the order that you write them."],
    ],
    faq: [
      ["How do I save one page of a PDF?", "Write that page number, for example 4, and select Split PDF. You get a one-page PDF."],
      ["Does this change my original file?", "No. You get a new file. The original keeps all its pages."],
      ["Can I get each page as its own file?", "Yes. Use “One file per page” on [Split PDF](/split-pdf)."],
    ] },
  { slug: "merge-pdf-without-watermark", landing: true, parent: "merge-pdf", group: "Pages", icon: "merge", name: "Merge PDF without watermark", kind: "tool", tool: "merge", multiple: true, accept: "pdf",
    title: "Merge PDF Without Watermark - Free, No Limit, No Sign-Up",
    desc: "Combine PDFs with no watermark, no account and no daily limit. The files are joined in your browser and are never uploaded.",
    h1: "Merge PDFs with no watermark and no sign-up",
    lead: "Join your PDFs into one clean file. Nothing is stamped on the pages, and you do not need an account.",
    pick: "Choose PDF files", dropText: "or drop them here",
    how: "How to merge without a watermark",
    steps: ["Choose two or more PDF files.", "Drag the rows until the order is right.", "Select Merge PDFs, then Download. The result has only your pages."],
    more: [
      ["Why some free tools add a watermark or stop you", "Many PDF services earn money from paid plans. Their free plan often has a limit on files or tasks, or puts a mark on the result, so that you move to the paid plan."],
      ["How this site pays its way", "This site shows ads next to the tools. That is why the tools have no paid plan, no watermark and no task counter. The work also costs us nothing per file, because your own device does it."],
    ],
    faq: [
      ["Why do some sites add a watermark?", "To move users from the free plan to a paid plan. This site has no paid plan."],
      ["Is there a file limit?", "We set none. Very large files need a device with enough free memory."],
      ["Do I need an account?", "No. There are no accounts on this site."],
    ] },
  { slug: "compress-pdf-for-email", landing: true, parent: "compress-pdf", group: "Convert and shrink", icon: "compress", name: "Compress PDF for email", kind: "tool", tool: "compress", accept: "pdf",
    title: "Compress a PDF for Email Free - No Upload, No Sign-Up",
    desc: "Make a PDF small enough to attach to an email. See the new size before you download. Free, no account, and the file is never uploaded.",
    h1: "Compress a PDF so that it fits in an email",
    lead: "Mail services refuse attachments that are too large. Shrink your PDF here and see the new size before you send it.",
    pick: "Choose a PDF", dropText: "or drop it here",
    how: "How to shrink a PDF for email",
    steps: ["Choose your PDF.", "Pick “Smaller”. For a strict limit, pick “Smallest”.", "Select Compress PDF and check the new size. Then Download and attach."],
    more: [
      ["How big can an attachment be", "Gmail allows 25 MB for all attachments together. Many other mail services allow between 10 and 25 MB. Company mail servers are often stricter. Aim for a file well under the limit, because an attachment grows by about a third when it is sent."],
      ["If the file is still too big", "The tool has quality levels, not an exact target size. If “Smallest” is not enough, cut the document into parts with [Split PDF](/split-pdf) and send the parts in separate emails."],
    ],
    faq: [
      ["How do I make a PDF small enough to email?", "Compress it here with “Smaller” and compare the new size with the limit of your mail service."],
      ["Why did my file not shrink?", "Text-only PDFs are already small and tightly packed. The tool tells you when it cannot help."],
      ["Will the PDF still look good?", "“Smaller” keeps pages easy to read on a screen. “Smallest” makes small text softer."],
    ] },
  { slug: "png-to-pdf", landing: true, parent: "jpg-to-pdf", group: "Convert and shrink", icon: "file-plus", name: "PNG to PDF", kind: "tool", tool: "jpg-to-pdf", multiple: true, accept: "image",
    title: "PNG to PDF Free - Combine PNG Files, No Upload",
    desc: "Turn PNG screenshots and scans into one PDF, one picture per page. Free, no watermark, no sign-up. The pictures are never uploaded.",
    h1: "Convert PNG pictures to a PDF for free",
    lead: "Put screenshots and scans that are saved as PNG into one PDF. Each PNG gets its own page.",
    pick: "Choose PNG pictures", dropText: "or drop them here",
    how: "How to convert PNG to PDF",
    steps: ["Choose your PNG files.", "Drag the rows until the order is right. Pick a page size.", "Select Make PDF, then Download."],
    more: [
      ["Good for screenshots", "Screenshots are PNG files on most computers and phones. Put a series of them in one PDF to send a step-by-step record, a chat or a set of receipts as a single file."],
      ["Clear backgrounds", "A PNG can have see-through areas. In the PDF, these areas show as the white of the page."],
    ],
    faq: [
      ["How do I combine PNG files into one PDF?", "Choose all the PNG files, set the order and select Make PDF."],
      ["Does PNG to PDF lose quality?", "No. PNG pictures are stored without quality loss. Only very large pictures, more than 6000 pixels wide or high, are scaled down."],
      ["Can I mix PNG and JPG?", "Yes. You can add PNG, JPG and WebP pictures to the same PDF."],
    ] },
  { slug: "pdf-to-png", landing: true, parent: "pdf-to-jpg", group: "Convert and shrink", icon: "image", name: "PDF to PNG", kind: "tool", tool: "pdf-to-jpg", accept: "pdf", preset: { type: "png" },
    title: "PDF to PNG Free - Sharp, High Resolution, No Upload",
    desc: "Turn PDF pages into sharp PNG pictures. Best for text, slides and line drawings. Free, no sign-up, and the file is never uploaded.",
    h1: "Convert PDF pages to PNG for free",
    lead: "PNG keeps letters and lines perfectly sharp. Every page of your PDF becomes one PNG picture.",
    pick: "Choose a PDF", dropText: "or drop it here",
    how: "How to convert PDF to PNG",
    steps: ["Choose your PDF.", "PNG is already picked. Choose how sharp the pictures must be.", "Select Convert to pictures, then Download."],
    more: [
      ["When PNG is the better choice", "Use PNG for pages with text, tables, slides, charts and line drawings. PNG does not blur edges. Use JPG for photos and scans, where a small file matters more."],
      ["File size", "PNG files are larger than JPG files. At “For printing”, one page can be several megabytes."],
    ],
    faq: [
      ["PDF to PNG or JPG: which is sharper?", "PNG is sharper for text and lines. For photos you will see little difference, and JPG is much smaller."],
      ["How do I get a high-resolution PNG?", "Pick “For printing”. It makes pictures at 300 dots per inch."],
      ["Do I get all pages?", "Yes. A PDF with more than one page gives one ZIP file with a PNG for each page."],
    ] },
];

/* A guide page (plain article, no tool). */
export const GUIDES = [
  { slug: "are-online-pdf-tools-safe",
    title: "Are Online PDF Tools Safe? What Happens to Your File",
    desc: "What happens to a PDF when you use an online tool, which papers you should not upload, and how to check if a site keeps your file on your device.",
    h1: "Are online PDF tools safe?",
    html: `
<p>The short answer: it depends on where your file goes. Some tools send the file to a company's servers. Other tools do the work inside your browser. The difference matters most for private papers.</p>
<h2>What happens on an upload-based site</h2>
<p>Most online PDF tools work like this:</p>
<ol>
<li>You choose a file. The site sends a copy over the internet to its server.</li>
<li>Software on the server changes the file.</li>
<li>You download the result.</li>
<li>The service deletes its copies after some time, as its privacy policy says.</li>
</ol>
<p>For the time between step 1 and step 4, a copy of your document is on a computer that you do not control. Well-known services protect the transfer with encryption and state how soon they delete files. That is fine for a menu, a flyer or a school worksheet.</p>
<h2>Papers you should think twice about</h2>
<ul>
<li>Contracts and anything with your signature</li>
<li>Payslips, tax forms and bank statements</li>
<li>Medical letters and insurance papers</li>
<li>Scans of an ID card, a passport or a driving licence</li>
<li>Work documents that your employer treats as confidential</li>
</ul>
<p>With these, the question is not only “is this company honest?”. A copy on a server can also be exposed by a mistake, a break-in or a legal request. If no copy exists, none of that can happen.</p>
<h2>What to check before you upload</h2>
<ul>
<li><b>The privacy policy.</b> How long are files kept? Who can access them? In which country are the servers?</li>
<li><b>The address bar.</b> The address must start with https.</li>
<li><b>Who runs the site.</b> A site with no company name and no contact page deserves less trust.</li>
<li><b>Your own rules.</b> Some employers and professions forbid sending client papers to outside services.</li>
</ul>
<h2>The other kind: tools that run in your browser</h2>
<p>Modern browsers can run PDF software themselves. With such a tool, the browser reads the file from your disk, changes it in your computer's memory and saves the result back. No copy is sent. The tools on this site work this way.</p>
<h2>How to test any site in one minute</h2>
<ol>
<li>Open the tool. Press F12 and select the Network panel.</li>
<li>Choose a PDF and run the tool.</li>
<li>Look at the list of requests. An upload shows as a large request that is sent when you choose the file or start the tool.</li>
</ol>
<p>If you see no such request, the file stayed on your device.</p>
<h2>So which one do I use?</h2>
<p>For papers that anyone may see, any well-known tool is fine. For private papers, use a tool that does not upload. You can <a href="/edit-pdf">edit</a>, <a href="/sign-pdf">sign</a>, <a href="/redact-pdf">redact</a>, <a href="/merge-pdf">merge</a> and <a href="/compress-pdf">compress</a> PDFs here without an upload.</p>` },
];
