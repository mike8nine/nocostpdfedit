// Appended to the real editor module ONLY by the loopback test server.
// Every input is fabricated here. Never use a customer's files for this suite.
async function testRedaction() {
  const report = document.createElement("pre");
  report.style = "position:fixed;inset:0;z-index:5000;background:white;color:#142e38;padding:25px;overflow:auto;white-space:pre-wrap;";
  document.body.append(report);
  const show = s => { report.textContent += s + "\n"; };
  const submit = async (name, data) => {
    const res = await fetch("/results/" + name, {method: "POST", headers: {"X-Test-Run": "RUN_TOKEN"}, body: data});
    if (!res.ok) throw new Error(await res.text());
  };
  const check = (v, msg) => { if (!v) throw new Error(msg); };
  const original = await PDFDocument.create();
  original.setAuthor("PRIVATE-AUTHOR");
  const source = original.addPage([400, 240]);
  source.drawText("Private test page", {x: 25, y: 205, size: 15});
  source.drawText("SECRET-ACCOUNT-9754", {x: 35, y: 151, size: 14});
  source.drawText("Keep this caption", {x: 26, y: 16, size: 13});
  // Source annotations, form data, attachments and metadata must not survive.
  const form = original.getForm().createTextField("PRIVATE-FIELD");
  form.setText("SECRET-FORM");
  form.addToPage(source, {x: 30, y: 112, width: 130, height: 18});
  await original.attach(new TextEncoder().encode("SECRET-ATTACHMENT"), "secret.txt");
  const sibling = original.addPage([400, 240]);
  sibling.drawText("SEARCHABLE SIBLING", {x: 30, y: 140, size: 15});
  const linked = original.addPage([400, 240]);
  linked.drawText("Linked sibling", {x: 22, y: 165, size: 16});
  linked.node.addAnnot(original.context.register(original.context.obj({
    Type: "Annot", Subtype: "Link", Rect: [10, 10, 60, 30], Dest: [source.ref, "Fit"]
  })));
  const rotated = original.addPage([450, 340]);
  rotated.setCropBox(25, 45, 400, 240);
  rotated.setRotation(degrees(90));
  rotated.node.set(PDFName.of("UserUnit"), original.context.obj(2));
  rotated.drawRectangle({x: 55, y: 140, width: 212, height: 80, color: rgb(1, 0, 0)});
  rotated.drawText("CROPPED-SECRET", {x: 65, y: 168, size: 12});
  rotated.drawText("Visible after rotation", {x: 55, y: 72, size: 16});
  const pixel = document.createElement("canvas");
  pixel.width = 120; pixel.height = 75;
  const pc = pixel.getContext("2d");
  pc.fillStyle = "#00b658"; pc.fillRect(0, 0, 120, 75);
  pc.fillStyle = "#fb2525"; pc.fillRect(45, 0, 75, 75);
  const data = pixel.toDataURL();
  const scanImage = await original.embedPng(dataBytes(data));
  const scan = original.addPage([400, 240]);
  scan.drawImage(scanImage, {x: 0, y: 95, width: 120, height: 75});
  const shared = original.addPage([400, 240]);
  shared.drawText("Clean sibling with unused shared image", {x: 20, y: 25, size: 14});
  shared.node.newXObject("Unused", scanImage.ref);
  const bytes = await original.save();
  await openFile(new File([bytes], "sample.pdf", {type:"application/pdf"}));
  check(D.pages.length === 6 && S.tool === "redact", "Redaction route did not open");
  const [m, normal, , turn] = D.pages;
  const black = {t:"redact", r:[22.25, 58.25, 266.25, 153.75]};
  const text = {t:"text", font:"sans", color:"#000000", text:"SECRET-NEW-482", x:40, y:66, size:14, rot:0, tw:135, th:18};
  const image = {t:"img", img:"fixture", r:[40, 67, 171, 128]};
  D.images.fixture = {data, type:"png", w:120, h:75};
  const note = {t:"note", text:"SECRET-NOTE", color:"#ffee00", x:55, y:98};
  const exported = async (name, pages) => {
    await submit(name + ".pdf", await buildPdf(pages));
    show("Exported " + name);
  };
  try {
    await exported("baseline", [m, normal]);
    // Use actual editor operations for the original regression, including Undo.
    addItem(0, {...text}); addItem(0, {...black});
    undo(); check(!hasRedactions(D.pages[0]), "Undo should remove the mark");
    redo(); check(hasRedactions(D.pages[0]), "Redo did not restore mark");
    // restore() replaces page objects.
    const first = D.pages[0];
    await exported("black", [first, D.pages[1]]);
    first.items = [{...black, id:"mask"}, {...image, id:"pic"}, {...text, color:"#ff0000", id:"txt"},
      {...note, id:"note"}, {...note, id:"edge", x:260}, {...note, id:"visible", x:340, y:21, text:"Public note"},
      {...text, id:"caption", x:24, y:173, size:13, text:"Keep this edit"}];
    refreshItems(0);
    check(S.els[0]._items.lastElementChild.dataset.id === "mask" &&
      S.thumbs[0]._svg.lastElementChild.dataset.id === "mask", "Mask not topmost");
    check(!itemsSVG(first).includes("SECRET-NOTE"), "Masked comment in preview");
    check(hitItem(first,[50,82]).id === "mask", "Wrong hit order");
    for (const layer of [S.els[0]._items, S.thumbs[0]._svg]) {
      check(layer.querySelector('[data-id="txt"]').getAttribute("aria-hidden") === "true" &&
        !layer.querySelector('[data-id="caption"]').hasAttribute("aria-hidden"), "Masked text announced in preview");
    }
    await exported("mixed", [first, D.pages[1], D.pages[2]]);
    await exported("linked-only", [D.pages[2]]);
    const blank = blankPage(400, 240);
    blank.items = [text, image, note, black, {...text, x:26, y:175, text:"Visible blank-page edit"}];
    await exported("blank", [blank]);
    await exported("unmarked", [{...normal, items:[text, note, image]}]);
    const art = [
      {t:"rect", r:[15,20,110,45], color:"#ac3020", w:3},
      {t:"ell", r:[125,20,200,45], color:"#2222aa", w:2},
      {t:"ink", pts:[[221,25],[235,42],[270,20]], color:"#cc5500", w:4},
      {t:"hl", rects:[[12,178,132,195]], color:"#ffff00"},
      {t:"ul", rects:[[150,178,206,195]], color:"#2244ee"},
      {t:"st", rects:[[230,178,290,195]], color:"#ff0000"},
      {...text, x:330,y:190, rot:90, text:"Public", font:"serif"},
      {...image,r:[0,70,120,145]}, {t:"redact",r:[44,58,265,154]},
      {t:"redact",r:[382.1,221.3,400,240]}
    ];
    await exported("shapes", [{...blank, items:art}]);
    for (const rot of [0,90,180,270]) {
      const t = {...turn, rot, items:[black, text]};
      await exported("turn" + rot, [t]);
    }
    const scanPage = D.pages[4];
    scanPage.items = [{t:"redact",r:[44,58,265,154]}];
    D.pages[3].items = [black];
    await exported("scan", [scanPage, D.pages[5]]);
    await exported("copies", [first, first, D.pages[1]]);
    // A nested scan can also be listed as an unused resource on a different page.
    const nested = await PDFDocument.create();
    const inner = nested.addPage([400,240]), other = nested.addPage([400,240]);
    const im = await nested.embedPng(dataBytes(data));
    const formObject = nested.context.formXObject([], {Resources: {XObject: {Scan:im.ref}}});
    inner.node.newXObject("Nested", nested.context.register(formObject));
    other.node.newXObject("Unused", im.ref);
    other.drawText("Independent page", {x: 22, y: 170, size: 15});
    const roundtrip = await PDFDocument.load(await nested.save());
    check(unsafePageCopy(roundtrip, new Set([0]))(1), "Nested image was not protected");
    // Invalid geometry or missing edit data must never return a partially saved file.
    for (const bad of [[{t:"redact",r:[5,5,5,70]}],[{t:"redact",r:[0,0,NaN,80]}],
      [black,{...image,img:"missing"}]]) {
      let failed = false;
      try { await buildPdf([{...blank, items:bad}]); } catch { failed = true; }
      check(failed, "Expected invalid page to fail closed");
    }
    show("Preview, history, layer order and failure checks passed");
    const pending = makeBlob([D.pages[0]]);
    addItem(0, {t:"redact", r:[1, 1, 40, 30]});
    check(await pending === null, "Stale file returned after a mark changed during export");
    undo();
    show("Interrupted export was blocked");
    // Capture the real public Save / Extract pages / PNG commands locally.
    let saved, fileName, overwritten = false;
    D.handle = {createWritable: async () => {overwritten = true; throw Error("Source opened for writing");}};
    window.showSaveFilePicker = async opts => {
      fileName = opts.suggestedName;
      return {name:fileName,createWritable:async()=>({write:async data=>{saved=data;},close:async()=>{}})};
    };
    await save();
    check(!overwritten && !D.handle && D.name === "sample.pdf" && fileName === "sample-redacted.pdf",
      "Save did not isolate the original");
    await submit("save.pdf", saved);
    show("Save kept the original intact");
    window.showSaveFilePicker = async () => {throw new DOMException("cancel","AbortError");};
    setDirty(true);
    await saveAs(); check(D.dirty, "Cancel cleared edits");
    window.showSaveFilePicker = undefined;
    let downloaded;
    download = (blob,name) => { downloaded = {blob,name}; };
    D.handle = {name:"sample.pdf"};
    await saveAs();
    check(!D.handle && downloaded.name === "sample-redacted.pdf", "Download did not isolate the original");
    await submit("download.pdf",downloaded.blob);
    promptBox = async () => "1, 2";
    await extractPages();
    check(downloaded.name === "selected-pages.pdf", "Extract failed");
    await submit("extract.pdf",downloaded.blob);
    S.cur = 0;
    const png = new Promise(resolve => { download = blob => resolve(blob); });
    await exportPng();
    await submit("page.png",await png);
    show("Cancel, download, selected pages and PNG paths passed");
    await submit("done", "");
    show("PASS — all browser and independent output checks passed.");
  } catch (e) {
    show("FAIL " + e.stack);
    throw e;
  }
}
testRedaction().catch(e => {
  document.title = "Redaction tests failed";
  document.body.textContent = "FAIL " + (e.stack || e.message || e);
});
