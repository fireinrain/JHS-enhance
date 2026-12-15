# JHS-enhance 第四轮排查报告（只读，未改动代码）

> 生成日期: 2026-08-31
> 视角: 多年维护油猴脚本的开发者
> 说明: 本轮用 3
>
个并行审查代理对全库做「网络/异步/生命周期」「安全/编码」「逻辑/死代码/UX」三个纬度的逐行扫描，并对所有高危项做了人工二次验证。只做评估，未改代码。标注「收益 /
> 成本 / 风险」。

---

## 一、功能性 Bug（建议优先，前三个是真缺陷）

### 1.1 magnet-hub「🔄 刷新」按钮用 `undefined` 关键词重搜（高）

`src/plugins/magnet-hub.js:632`

```js
this.searchEngine($container, ..., this.currentEngine, this.currentKeyword);
```

`this.currentKeyword` **全文件从未被赋值**（`currentEngine` 有赋值，keyword 没有）。空结果时点「🔄 刷新」会用 `undefined`
去搜索，显示 `正在从 X 搜索 "undefined"...` 且搜索 URL 错误。首次搜索传入的真实 keyword 没有被保存。
**修**: 在 `searchEngine()`/`createContainer` 里保存 `this.currentKeyword = keyword`（或 `this._keyword`），重试时使用它。
**收益**: 修复失效功能。**成本**: 低。**风险**: 低。

### 1.2 want-watched 多页导入完成信号与刷新提前触发（高）

`src/plugins/want-watched.js:75`

```js
$.ajax({ url: nextPageLink, success: html => { ...; this.parseMovieList(next$dom); } });
```

`parseMovieList` 是 async，但这里既没 `await ajax`，递归调用也没 `await`。因此首次调用在**同步阶段**就走到 `else` 的
`show.ok("导入结束!")` 和 `window.refresh()` —— 只要列表不止一页，完成提示是假的，且 `refresh()` 会在**只导完第一页**
时触发整页刷新，后面的页其实没被导入。
**修**: 把 ajax 包成 `await new Promise((res, rej) => $.ajax({ success: ()=>res(), error: rej }))`，并
`await this.parseMovieList(next$dom)`，让递归与结束分支按序执行。
**收益**: 修复数据丢失 + 假成功提示。**成本**: 中。**风险**: 中。

### 1.3 main.js 全局 unhandledrejection 处理器自身会崩（高）

`src/main.js:695-703`

```js
const reason = event.reason, message = (null == reason ? void 0 : reason.message) ?? "";
... // 上面已对 null 做了安全处理
const errorMessage = `[全局 Promise 异常捕获] ${reason.message || reason}`;  // ← 第703行直接解引用
```

`Promise.reject()` 无参（或 reject 一个 `undefined`/`null`）时，第 703 行的 `reason.message` 抛 TypeError，错误处理器自己崩了，
`event.preventDefault()` 不执行，变成新的未捕获异常。
**修**: `const errorMessage = \`[全局 Promise 异常捕获] ${(reason && reason.message) || reason}\`;`
**收益**: 修复错误处理器崩溃。**成本**: 极低。**风险**: 低。

### 1.4 auto-page 的 autoPage 设置项被忽略（中）

`src/plugins/auto-page.js:151-155`

```js
await storageManager.getSetting("autoPage", YES);   // 返回值被丢弃
return [ "search?q", ... ].some(path => currentHref.includes(path));
```

`getSetting("autoPage", YES)` 的返回值从没参与判断。用户在设置里关闭「自动翻页」也照样瀑布流加载。
**修**: `if (await storageManager.getSetting("autoPage", YES) === NO) return !0;`
**收益**: 让设置生效。**成本**: 低。**风险**: 低。

### 1.5 list-page 对无 `data-title` 的 JavBus 封面会 `.trim()` 崩（中）

`src/plugins/list-page.js:404`

```js
content = $box2.find("img").attr("data-title").trim();
```

`data-title` 缺失时 `.attr()` 返回 `undefined`，`.trim()` 抛错，中止该项的翻译/缓存。
**修**: `($box2.find("img").attr("data-title") || "").trim()`，或判空跳过。
**收益**: 加固。**成本**: 极低。**风险**: 低。

### 1.6 screenshot 图片加载失败无限重试（中）

`src/plugins/screenshot.js:260-261`

```js
img.onerror = () => { img.src = imgUrl; };
```

重试时 URL **不变**，失败会无限重触发 `onerror`，持续打网络、可卡标签页。
**修**: 加重试计数（如最多 1-2 次或 5 次）或失败后展示兜底图标。
**收益**: 消除无效风暴。**成本**: 低。**风险**: 低。

---

## 二、稳定性 / 资源（中）

### 2.1 CLog 日志数组在控制台隐藏/折叠时无限增长（中・内存泄漏）

`src/main.js:573-590` + `renderLog`（614 行起）

```js
if (initialized) {
    const elementToRemove = this.content.querySelector(`...data-id="${firstLog.id}"]`);
    if (elementToRemove) { this.logs.shift(); this.content.removeChild(elementToRemove); }
}
```

**淘汰逻辑依赖 DOM 元素存在**。而 `renderLog` 在 控制台 `display:none` / 折叠 时提前 return（不建 DOM）。只要控制台藏起来，
`elementToRemove` 恒为 null，`this.logs` 永不收缩 → 无界增长。
**修**: 把数组淘汰与 DOM 删除解耦：先 `const removed = this.logs.shift()`，再尝试删对应 DOM。
**收益**: 消除内存泄漏。**成本**: 低。**风险**: 低。

### 2.2 loopDetector 的 condition 抛错会泄漏 interval（中）

`src/core/utils.js:151-162`

```js
this.intervalContainer[uuid] = setInterval((() => {
    if (document.hidden) return;
    ...
    condition() ? stopAndRun(!0) : ...;   // condition 抛错时 interval 永不清除
}), detectInterval);
```

`condition()` 抛错时 `stopAndRun` 不执行，interval 每 20ms 反复抛错且永不清理。
**修**: try/catch 包住条件判断，异常时 `stopAndRun(false)`。
**收益**: 消除 interval 泄漏 + 重复报错。**成本**: 低。**风险**: 低。

### 2.3 screenshot 预览弹层的 Esc 监听器泄漏（低）

`src/plugins/screenshot.js:366-391`：`document.addEventListener("keydown", escHandler)` 只在按 Esc 时移除；点关闭按钮调
`closeOverlay` 不移除监听，多次开合累积。
**修**: 在 `closeOverlay` 里统一 `document.removeEventListener("keydown", escHandler)`。
**收益**: 消除监听累积。**成本**: 极低。**风险**: 低。

### 2.4 vendored gm-xhr-parallel.js 的重定向无深度限制（低・上游）

`src/lib/gm-xhr-parallel.js:72-84`（这是 Tampermonkey 官方 workaround 的 vendored 拷贝）：

- 手动跟随重定向**没有跳转次数上限**，遇到循环重定向（A→B→A…）会递归到栈溢出。
- 重定向后新的 request 的 `.abort` 句柄被丢弃，调用方持有的 `.abort()` 只作用于已完成的首次请求。
  **修**: 若改动则与上游分歧需反复同步，建议：给递归加 `depth > 20` 上限（低成本、安全）。
  **收益**: 防御性。**成本**: 低。**风险**: 低（改动 vendored 需注意后续跟上游合并）。

---

## 三、存储 / 数据（中高）

### 3.1 wangpan-115 把完整 115 Cookie 明文存 localStorage 并回显进 DOM（高）

`src/plugins/wangpan-115.js:138` + `:188`

```js
localStorage.setItem(this.JHS_115_COOKIE, cookieStr);   // 明文存 Cookie
panel.innerHTML = `...<div id="jhs-cookie-value">${cookieValue}</div>...`;  // 回显，未转义
```

- 完整 115 登录 Cookie（可冒充用户）明文存 localStorage，同源任意 XSS 即可读取。
- `cookieValue` 直接拼进 `innerHTML` 未转义（导出/历史数据含 HTML 时二次触发 XSS）。
  **修**: 至少对回显处 `escapeHtml`；如可能用 `GM_setValue` 存敏感 Cookie 并在 UI 标注。
  **收益**: 降低凭证泄露面。**成本**: 中。**风险**: 中。

### 3.2 115 匹配/删除相关多处 XSS（第二轮只修了表格单元格，遗漏属性位点）

`src/plugins/wangpan-115.js`（第二轮已转义 name/createTime/videoId，但仍有遗漏）：

- `data-keyword="${carNum2}"`（285/290/354/366/378/689/725/727/738 等多处）—— `carNum2` 未转义进属性。
- `data-match='${JSON.stringify(matchList)}'`（289/366/727）—— JSON 不转义单引号，文件名字符含 `'` 可突破属性注入；且
  `data-match` 回读后没 `escapeHtml(JSON.parse(...))`（763/322 等）。
- `title="${title}"`、`title="${error.message}"`（727/292）未转义。
  **修**: 所有属性插值统一 `escapeHtml`；`JSON.stringify` 再 `escapeHtml`（或改为 `encodeURIComponent` 再 decode）。
  `data-match` 读取处需 `domParser`/attr 解码时对内容再转义。
  **收益**: 消除剩余 XSS 面。**成本**: 中。**风险**: 中。

### 3.3 其余外部/存储数据注入（中）

- `blacklist.js:228/265/277` 黑名单女优 `name`/`url`/`selectTypeStr` 未转义拼 HTML（存储回显 → 存储型 XSS）。
- `setting.js:662-671` 标记删除列表 `item.carNum/title/publishTime/score` 未转义（IndexedDB 回显）。
- `translate.js:33-38` 翻译结果（第三方 API/缓存回显）经 `.html()` 注入，含 `error.message`。
- `actress-info.js:40/72` 维基爬取字段（birthday/age/height/...) 与 `name2` 未转义。
- `magnet-hub.js:583/597/601/794` 搜索关键词与错误消息、截图 URL 未转义。
- `javdb.js:122-124` API 返回 `origin_title/number/id` 未转义。
  **修**: 统一把这些值过 `escapeHtml`（大部分文件已有该工具函数）。
  **收益**: 系统性消除存储型/反射型 XSS。**成本**: 中。**风险**: 低。

> 注：部分为 self-XSS / 需源头被攻破才可达，但既然已建 `escapeHtml`，顺手全量覆盖成本低。

### 3.4 原型污染（低・防御）

- `blacklist.js:333` `prefixMap[prefix]`、`req115.js:428/438` 对象计算属性键来自外部数据（`__proto__`/`constructor`）。
  **修**: 用 `Object.create(null)` 或显式 `Object.prototype.hasOwnProperty` 守卫。
  **收益**: 消除低级污染面。**成本**: 极低。**风险**: 低。

### 3.5 javdb 登录凭证放 URL query（中）

`src/api/javdb.js:101` 用户名/密码走 URL query（会被代理/访问日志/历史记录留存）。**修**: 改 POST body。

---

## 四、硬编码密钥（中・已知痛点，加固级）

- `javdb.js:11` API 签名盐/前缀、`dmm.js:47-48` DMM affiliate key、`dmmrsc.js:3-4` xor 混淆 token、`auto-page.js:429`
  `SALT="x7k9p3"` + 凯撒+5 的「加密」备份。
- 油猴脚本本质开源，无法根治；建议至少：令牌轮换 + 文档标注「混淆非加密」。

---

## 五、死代码 / 误导代码（低）

- `constants.js:36-61` 五个 `canSelect:!1` 的 `qualityOptions` 死条目（被 `setting.js:94` 过滤掉），徒增体积。
- `detail-page-button.js:490-494` `hideVideoControls` 名字在「隐藏」但实际 `<video>` 悬停时把 `controls` 设为 `true`（对
  Video.js 无效果），误导。
- `history.js:36` JavBus 分支绑定了不存在的 `#miniHistoryBtn`（死选择器）。
- `want-watched.js` 依赖 `$.ajax` 全局（jQuery），需确认引入。

---

## 六、优先级建议汇总

| 优先级    | 项目                               | 类型  | 收益 | 成本 | 风险 |
|--------|----------------------------------|-----|----|----|----|
| **P0** | 1.1 magnet-hub 刷新用 undefined 关键词 | 功能  | 高  | 低  | 低  |
| **P0** | 1.2 want-watched 多页未导入即刷新        | 数据  | 高  | 中  | 中  |
| **P0** | 1.3 unhandledrejection 自身崩溃      | 稳定性 | 中  | 极低 | 低  |
| **P1** | 1.4 auto-page 设置被忽略              | 功能  | 中  | 低  | 低  |
| **P1** | 1.5 list-page data-title trim 崩  | 功能  | 中  | 极低 | 低  |
| **P1** | 1.6 screenshot 无限重试              | 资源  | 中  | 低  | 低  |
| **P1** | 2.1 CLog 内存泄漏                    | 稳定性 | 中  | 低  | 低  |
| **P1** | 2.2 loopDetector interval 泄漏     | 稳定性 | 中  | 低  | 低  |
| **P1** | 3.2 wangpan-115 属性 XSS（遗漏位点）     | 安全  | 高  | 中  | 中  |
| **P2** | 3.1 115 Cookie 明文+XSS 回显         | 安全  | 高  | 中  | 中  |
| **P2** | 3.3 其余外部/存储 XSS 全量覆盖             | 安全  | 中  | 中  | 低  |
| **P2** | 2.3/2.4 监听泄漏 / vendored 重定向上限    | 稳定性 | 低  | 低  | 低  |
| **P3** | 3.5/4/5.死代码 等                    | —   | 低  | 低  | 低  |

---

## 结论

本轮最该先做的是 **3 个 P0 功能/稳定性缺陷**（magnet-hub 刷新、want-watched 多页误刷新、unhandledrejection 自崩）——都是可复现的真
bug，改动小。随后是 **auto-page 设置失效** 与 **wangpan-115 遗漏的属性位点 XSS**（第二轮覆盖了表格单元格但没覆盖属性/JSON
位点）。稳定性类（CLog 泄漏、loopDetector、screenshot 重试）成本都很低，可一并处理。

每一项是否进入实现阶段，由你指定编号即可。