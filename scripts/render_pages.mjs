// 공고 상세 화면을 실제 브라우저(크롬)로 열어 보이는 글자만 읽어 온다. 저장·게시는 하지 않는다.
// 쓰는 곳: scripts/fetch_recruiter.py (회사 채용 홈페이지 중 화면을 스크립트로 그리는 리크루터 사이트)
// 사용: CHROME_PATH=... node scripts/render_pages.mjs urls.json out.json
//   urls.json = ["https://...", ...]  /  out.json = [{url, status, text}]
import fs from "node:fs";
import puppeteer from "puppeteer-core";

const [, , inFile, outFile] = process.argv;
const urls = JSON.parse(fs.readFileSync(inFile, "utf8"));
const CONC = Number(process.env.CONC || 3);
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 SafePlumJobs/1.0 (+https://safeplum.com/jobs/)";
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--lang=ko-KR"],
});
const out = [];
let i = 0;
async function worker() {
  const page = await browser.newPage();
  await page.setUserAgent(UA);
  await page.setExtraHTTPHeaders({ "Accept-Language": "ko-KR,ko;q=0.9" });
  // 이미지·글꼴·영상은 받지 않는다(서버 부담과 시간 줄이기)
  await page.setRequestInterception(true);
  page.on("request", (r) => (["image", "font", "media"].includes(r.resourceType()) ? r.abort() : r.continue()));
  while (i < urls.length) {
    const url = urls[i++];
    let status = 0, text = "";
    try {
      const res = await page.goto(url, { waitUntil: "networkidle2", timeout: 30000 });
      status = res ? res.status() : 0;
      // 마감일·접수기간 글자가 그려질 때까지 최대 10초 기다림
      await page.waitForFunction(() => /마감일|접수\s*기간|종료된 채용|마감된 포지션/.test(document.body?.innerText || ""), { timeout: 10000 }).catch(() => {});
      text = await page.evaluate(() => (document.querySelector("main") || document.body).innerText.slice(0, 8000));
    } catch (e) {
      text = "";
      status = status || -1;
    }
    out.push({ url, status, text });
    await new Promise((r) => setTimeout(r, 700));
  }
  await page.close();
}
await Promise.all(Array.from({ length: Math.min(CONC, urls.length) }, worker));
await browser.close();
fs.writeFileSync(outFile, JSON.stringify(out));
console.log(`  화면 읽기 ${out.length}건 (실패 ${out.filter((o) => !o.text).length}건)`);
