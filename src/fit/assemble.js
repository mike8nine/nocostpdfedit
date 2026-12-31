// PDF serialization runs away from the UI. The host can terminate this worker
// without interrupting the preview reader or retaining partially built PDFs.
import { PDFDocument, PDFName, PDFDict, PDFStream, degrees } from "/vendor/pdf-lib.esm.min.js";

const key = s => PDFName.of(s);
function fail(reason) { throw new Error(reason); }
async function open(file) {
  const d = await PDFDocument.load(await file.arrayBuffer(), {ignoreEncryption:true, updateMetadata:false});
  if (d.isEncrypted) fail("encrypted");
  return d;
}
function inspect(doc) {
  // Avoid silently discarding form values, attached files or signatures.
  const form = doc.catalog.lookup(key("AcroForm"));
  if (doc.catalog.has(key("Perms"))) fail("signed");
  for (const [, item] of doc.context.enumerateIndirectObjects()) {
    const obj = item instanceof PDFStream ? item.dict : item;
    if (!(obj instanceof PDFDict)) continue;
    if (obj.has(key("ByteRange")) || ["FT","Type"].some(k => obj.get(key(k)) === key("Sig"))) fail("signed");
    if (obj.has(key("XFA")) || obj.get(key("Subtype")) === key("Widget")) fail("form");
    if (obj.has(key("EmbeddedFiles")) || obj.get(key("Type")) === key("EmbeddedFile") ||
        obj.has(key("JS")) || ["Launch","JavaScript","SubmitForm","ImportData","GoToR"].some(k => obj.get(key("S")) === key(k))) fail("unsupported");
  }
  if (form && (!(form instanceof PDFDict) || form.lookup(key("Fields"))?.size() || form.has(key("XFA")))) fail("form");
  if (doc.catalog.has(key("OCProperties"))) fail("unsupported");
  return doc.getPageCount();
}
async function assemble(rows) {
  // Avoid time-dependent metadata shifting an otherwise identical byte boundary.
  const out = await PDFDocument.create({updateMetadata:false});
  const copies = new Map(), groups = new Map();
  // Copy each source in one operation so fonts and other shared objects are
  // embedded only once, even after users interleave different documents.
  for (const row of rows) if (!row.image) {
    if (!groups.has(row.group)) groups.set(row.group,[]);
    groups.get(row.group).push(row);
  }
  for (const group of groups.values()) {
    const doc = await open(group[0].file);
    inspect(doc);
    const pages = await out.copyPages(doc,group.map(row=>row.page-1));
    pages.forEach((p,i)=>copies.set(group[i].id,p));
  }
  for (const row of rows) {
    let page;
    if (row.image) {
      const bytes = await row.image.arrayBuffer();
      const image = row.image.type === "image/png" ? await out.embedPng(bytes) : await out.embedJpg(bytes);
      page = out.addPage([row.width,row.height]);
      page.drawImage(image,{x:0,y:0,width:row.width,height:row.height});
    } else page = out.addPage(copies.get(row.id));
    if (row.turn) page.setRotation(degrees((page.getRotation().angle+row.turn+360)%360));
  }
  out.setCreator("nocostpdfedit");
  out.setProducer("nocostpdfedit");
  return out.save({useObjectStreams:true,addDefaultPage:false,objectsPerTick:100});
}
self.onmessage = async ({data})=>{
  const {id,kind}=data;
  try {
    if(kind==="inspect") self.postMessage({id,count:inspect(await open(data.file))});
    else if(kind==="build") {
      const bytes = await assemble(data.rows);
      self.postMessage({id,bytes},[bytes.buffer]);
    } else self.postMessage({id});
  } catch(e) {
    self.postMessage({id,error:["signed","encrypted","form","unsupported"].includes(e.message)?e.message:"invalid"});
  }
};
