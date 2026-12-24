// Optional offline asset rebuild. From the repo root, install sharp with
// npm install --no-save sharp and run node render/bake.mjs.
import sharp from 'sharp'
import {execFileSync} from 'node:child_process'
import {mkdirSync,existsSync,unlinkSync} from 'node:fs'
import {resolve} from 'node:path'
mkdirSync('../work',{recursive:true})
const temp = ['../work/leather.raw','../work/wood.raw','../work/bake-rail']
if(temp.some(existsSync)) throw Error('Temporary render paths occupied')
try {
  for(const [i,key] of ['render/leather.webp','public/art/wood.webp'].entries()){
    const raw=await sharp(key).greyscale().raw().toBuffer()
    const {writeFileSync}=await import('node:fs')
    writeFileSync(temp[i],raw,{flag:'wx'})
  }
  execFileSync('blood',['build','deadeye.main','--release','--opt','3','-o',temp[2]])
  for (let i=0;i<7;i++){
    const width=i>1?200:i?1320:2700,height=i>1?200:i?1620:1254
    const raw=execFileSync(resolve(temp[2]),[String(i)],{maxBuffer:16*1024*1024})
    const out=['public/art/rail','public/art/mobile-rail','render/red','render/blue','render/gold','render/black','render/white'][i]
    await sharp(raw,{raw:{width,height,channels:4}}).resize(i>1?120:i?900:1920).webp({quality:90}).toFile(out+'.webp')
  }
  await sharp({create:{width:480,height:120,channels:4,background:'#00000000'}}).composite(['red','blue','gold','white'].map((k,i)=>({input:'render/'+k+'.webp',left:i*120,top:0}))).webp({quality:95}).toFile('public/art/chips.webp')
} finally {
  for(const path of temp)if(existsSync(path))unlinkSync(path)
}

