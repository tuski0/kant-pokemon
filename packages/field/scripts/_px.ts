import { readPng } from "../src/png.js";
const img = readPng(process.argv[2]!);
for (const p of process.argv.slice(3)) { const [x,y]=p.split(",").map(Number); const i=(y!*img.w+x!)*4; console.log(p, [...img.data.slice(i,i+4)].join(",")); }
