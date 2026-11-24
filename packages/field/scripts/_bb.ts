import { readPng } from "../src/png.js";
const img = readPng(process.argv[2]!);
const [x0,y0,w,h] = process.argv.slice(3).map(Number);
let a=1e9,b=-1,c=1e9,d=-1;
for(let y=y0!;y<y0!+h!;y++)for(let x=x0!;x<x0!+w!;x++){
  const p=(y*img.w+x)*4, r=img.data[p]!, g=img.data[p+1]!, bl=img.data[p+2]!, al=img.data[p+3]!;
  if (al<200) continue;
  if (r>240 && bl>200 && g<60) continue;
  if (r>240 && g>230 && bl<130) continue;
  if (r<10 && g<10 && bl<40) continue;
  a=Math.min(a,x);b=Math.max(b,x);c=Math.min(c,y);d=Math.max(d,y);
}
console.log(`x${a}-${b} y${c}-${d} w${b-a+1} h${d-c+1}`);
