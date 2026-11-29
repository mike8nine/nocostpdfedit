// nocostpdfedit – runs qpdf (password protection) in a background thread of this browser tab.
// The file comes from the page, is changed here in memory, and goes back to the page. Nothing is sent anywhere.
importScripts("/vendor/qpdf/qpdf.js");

onmessage = async e => {
  const { bytes, args } = e.data;
  let err = "";
  // qpdf writes its messages (for example "invalid password") to the console. Collect them here.
  console.error = console.warn = (...a) => { err += a.join(" ") + "\n"; };
  console.log = () => {};
  try {
    const q = await Module({ locateFile: () => "/vendor/qpdf/qpdf.wasm", noInitialRun: true });
    q.FS.writeFile("/in.pdf", bytes);
    let code;
    try { code = q.callMain(args); } catch (x) { code = x && typeof x.status === "number" ? x.status : 2; }
    let out = null;
    try { out = q.FS.readFile("/out.pdf"); } catch {}
    postMessage({ code, err, out }, out ? [out.buffer] : []);
  } catch (x) {
    postMessage({ code: -1, err: String(x), out: null });
  }
};
