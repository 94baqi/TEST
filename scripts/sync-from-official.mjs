// 把這個 repo 的內容更新成與正式版 repo 一樣（.github 資料夾保留自己的）。
// 在 GitHub Actions 裡執行；本機測試可用 OFFICIAL_URL 指向別處、NO_PUSH=1 不推送。
import {execFileSync} from "node:child_process";

const OFFICIAL=process.env.OFFICIAL_URL||"https://github.com/94baqi/94saqi-survivors-github-page.git";
const BRANCH=process.env.OFFICIAL_BRANCH||"main";
const git=(...a)=>execFileSync("git",a,{encoding:"utf8",maxBuffer:256*1024*1024}).trim();

git("config","user.name","github-actions[bot]");
git("config","user.email","41898282+github-actions[bot]@users.noreply.github.com");
try{git("remote","remove","official");}catch{}
git("remote","add","official",OFFICIAL);
git("fetch","--depth=1","official",BRANCH);

const keep=p=>p.startsWith(".github/")||p==="scripts/sync-from-official.mjs";
const mine=git("ls-tree","-r","--name-only","HEAD").split("\n").filter(Boolean);
const theirs=new Set(git("ls-tree","-r","--name-only","FETCH_HEAD").split("\n").filter(Boolean));
const stale=mine.filter(p=>!keep(p)&&!theirs.has(p));

git("checkout","FETCH_HEAD","--",".",":(exclude).github");
for(let i=0;i<stale.length;i+=200)git("rm","-q","--cached","--ignore-unmatch","--",...stale.slice(i,i+200));
for(const p of stale){try{execFileSync("rm",["-f","--",p]);}catch{}}
git("add","-A");
const changed=git("status","--porcelain");
if(!changed){console.log("已經和正式版一樣，沒有要更新的內容。");process.exit(0);}
const sha=git("rev-parse","--short","FETCH_HEAD");
git("commit","-q","-m",`Sync from official ${sha}`);
console.log(`已更新到正式版 ${sha}（刪除 ${stale.length} 個多餘檔案）。`);
if(process.env.NO_PUSH==="1")process.exit(0);
git("push","origin","HEAD");
try{execFileSync("gh",["workflow","run","pages.yml"],{stdio:"inherit"});}catch(e){console.log("無法自動觸發部署，請到 Actions 手動執行 Deploy。");}
