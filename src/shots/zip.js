// Minimal store-only ZIP writer for already-compressed PNG outputs.
// Neutral timestamps (1980-01-01 00:00:00), flat filenames only, no metadata.
const CRC=(()=>{
  const table=new Uint32Array(256);
  for(let n=0;n<256;n++){
    let c=n;
    for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;
    table[n]=c>>>0;
  }
  return table;
})();

export function crc32(bytes){
  let c=0xFFFFFFFF;
  for(let i=0;i<bytes.length;i++)c=CRC[(c^bytes[i])&255]^(c>>>8);
  return (c^0xFFFFFFFF)>>>0;
}

const SAFE_NAME=/^[A-Za-z0-9._-]+$/;

export function buildZip(entries){
  if(!Array.isArray(entries)||!entries.length)throw Error("empty_zip");
  const enc=new TextEncoder();
  const seen=new Set();
  const localParts=[],centralParts=[];
  let offset=0;

  for(const entry of entries){
    const name=String(entry?.name||"");
    if(!SAFE_NAME.test(name)||name.startsWith(".")||name.includes("..")||seen.has(name))
      throw Error("invalid_zip_name");
    seen.add(name);
    const data=entry.bytes instanceof Uint8Array?entry.bytes:new Uint8Array(entry.bytes);
    const nameBytes=enc.encode(name);
    const crc=crc32(data),len=data.length;

    const local=new Uint8Array(30);
    const lv=new DataView(local.buffer);
    lv.setUint32(0,0x04034b50,true); // local file header
    lv.setUint16(4,20,true);         // version needed 2.0
    lv.setUint16(6,0x0800,true);     // UTF-8 filename flag
    lv.setUint16(8,0,true);          // store (no recompression)
    lv.setUint16(10,0,true);         // DOS time 00:00:00
    lv.setUint16(12,33,true);        // DOS date 1980-01-01
    lv.setUint32(14,crc,true);
    lv.setUint32(18,len,true);
    lv.setUint32(22,len,true);
    lv.setUint16(26,nameBytes.length,true);
    lv.setUint16(28,0,true);

    const central=new Uint8Array(46);
    const cv=new DataView(central.buffer);
    cv.setUint32(0,0x02014b50,true); // central directory header
    cv.setUint16(4,20,true);         // version made by
    cv.setUint16(6,20,true);         // version needed
    cv.setUint16(8,0x0800,true);     // UTF-8 flag
    cv.setUint16(10,0,true);         // store
    cv.setUint16(12,0,true);         // DOS time 00:00:00
    cv.setUint16(14,33,true);        // DOS date 1980-01-01
    cv.setUint32(16,crc,true);
    cv.setUint32(20,len,true);
    cv.setUint32(24,len,true);
    cv.setUint16(28,nameBytes.length,true);
    cv.setUint32(42,offset,true);

    localParts.push(local,nameBytes,data);
    centralParts.push(central,nameBytes);
    offset+=30+nameBytes.length+len;
  }

  const centralSize=centralParts.reduce((s,p)=>s+p.length,0);
  const eocd=new Uint8Array(22);
  const ev=new DataView(eocd.buffer);
  ev.setUint32(0,0x06054b50,true);
  ev.setUint16(8,entries.length,true);
  ev.setUint16(10,entries.length,true);
  ev.setUint32(12,centralSize,true);
  ev.setUint32(16,offset,true);

  const totalSize=offset+centralSize+22;
  const out=new Uint8Array(totalSize);
  let pos=0;
  for(const p of [...localParts,...centralParts,eocd]){out.set(p,pos);pos+=p.length}
  return out;
}
