(()=>{"use strict";
const SUITS={paus:0,clubs:0,copas:1,hearts:1,espadas:2,spades:2,ouros:3,diamonds:3};
const RANKS={a:1,as:1,ace:1,j:11,valete:11,jack:11,q:12,dama:12,queen:12,k:13,rei:13,king:13};
const MAX_INPUT=4*1024*1024,MAX_EXPANDED=16*1024*1024;
function canonical(path){
 const parts=path.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().split("/");
 if(parts.some(p=>p===".."||p==="__macosx"||p.startsWith(".")))return null;
 const name=parts.pop();
 if(!name?.endsWith(".png"))return null;
 const stem=name.slice(0,-4);
 if(/^(cards|cartas|frentes|deck|baralho)$/.test(stem))return "sheet";
 if(/^(verso|back|card[_ -]back|cardback)$/.test(stem))return "back";
 const numbered=/^(?:verso|back|card[_ -]back|cardback)[_ -]*([1-9]|1[0-2])$/.exec(stem);
 if(numbered)return "back-"+Number(numbered[1]);
 const tokens=[...parts.slice(-1),...stem.split(/[^a-z0-9]+/)];
 const suit=tokens.find(t=>Object.hasOwn(SUITS,t));
 const rank=tokens.find(t=>Object.hasOwn(RANKS,t)||/^0?([1-9]|1[0-3])$/.test(t));
 if(suit===undefined||rank===undefined)return null;
 return 13*SUITS[suit]+(RANKS[rank]??Number(rank))-1;
}
function decompose(bytes,unzip){
 if(bytes.byteLength>MAX_INPUT)throw new Error("O ZIP deve ter até 4 MB.");
 let names=new Map(),seen=0,expanded=0;
 const files=unzip(bytes,{filter(entry){
  if(++seen>256)throw new Error("O ZIP tem arquivos demais.");
  const k=canonical(entry.name);
  if(k===null)return false;
  if(names.has(k))throw new Error("O ZIP tem cartas com nomes repetidos.");
  expanded+=entry.originalSize;
  if(entry.originalSize>1024*1024||expanded>MAX_EXPANDED)throw new Error("As imagens do ZIP são grandes demais.");
  names.set(k,entry.name);return true;
 }});
 return new Map([...names].map(([k,path])=>[k,files[path]]));
}
function pngDimensions(bytes){
 const signature=[137,80,78,71,13,10,26,10];
 if(bytes?.length<24||!bytes||signature.some((x,i)=>x!==bytes[i]))throw new Error("O arquivo não é um PNG válido.");
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(v.getUint32(8)!==13||v.getUint32(12)!==0x49484452)throw new Error("O arquivo não é um PNG válido.");
 const w=v.getUint32(16),h=v.getUint32(20);
 if(!w||!h||w>2048||h>2048||w*h>2250000)throw new Error("A imagem é grande demais. Use um PNG de até 2048 px.");
 return [w,h];
}
const api={canonical,decompose,pngDimensions,MAX_INPUT};
if(typeof module!=="undefined")module.exports=api;else globalThis.DeckImport=api;
})();
