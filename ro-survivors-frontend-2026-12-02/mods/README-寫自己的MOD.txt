MOD 檔格式（給想自己做 MOD 的人）
檔名 xxx-mod.js，內容只有一個呼叫：

ROMODS.register({
  id: "myid",            // 唯一代號（出錯時顯示、?nomod=myid 可關閉）
  name: "我的 MOD",
  data: {
    skipIf: "某字串",      // 選填：index.html 含此字串就略過（例如網站已內建該功能）
    main:  [[ "原始片段", "新片段" ]],      // 遊戲主程式（build/main-*.js）補丁，原始片段必須在檔案中剛好出現 1 次
    html:  [[ "原始片段", "新片段" ]],      // index.html 補丁
    files: { "某檔.js": { edits: [[ "原", "新" ]] } },   // 其他遊戲檔補丁；或 { replace: "整檔新內容" }
    css:   "…",                           // 額外 CSS
    js:    "…"                            // 在遊戲之前執行的一般 JS
  }
});

寫好後把檔名加進 mods/manifest.json 的 "mods" 陣列即可。
載入器會對每個 MOD 單獨套用：任何一步出錯（找不到片段、檔案錯誤、與其他 MOD 衝突、執行錯誤）
只會略過該 MOD，並在畫面左下角與 Console 說明是哪個 MOD 的哪一步。
