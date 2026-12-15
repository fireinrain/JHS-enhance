# JHS-enhance 代码分析报告

> 生成日期: 2026-08-31 | 基于 v3.3.10 代码库

---

## 一、严重缺陷 (Critical)

### 1. BroadcastChannel 内存泄漏

**文件**: `src/main.js:63,99`
**问题**: 创建了两个 `BroadcastChannel` 实例且均未关闭。第一个用于发送消息，第二个用于监听，但它们使用了相同的 channel
name。每次脚本加载都会创建新的 channel，旧的不会被回收。

```js
// 第一个 channel
const senderChannel = new BroadcastChannel("jhs-channel");

// 第二个 channel（重复创建，从未关闭）
new BroadcastChannel("jhs-channel").addEventListener("message", ...);
```

**影响**: 在 Tampermonkey 的长期运行环境中，多个 tab 可能导致 event listener 累积，造成内存泄漏和重复事件处理。

---

### 2. PluginManager 错误日志 bug

**文件**: `src/core/plugin-manager.js:40,61`
**问题**: `Promise.allSettled` 拒绝时返回的 `reason` 对象直接取 `.name`，但 `reason` 可能是 `Error` 对象或字符串，`.name`
取到的是 `Error.name`（即 `"Error"`）而非插件名。

```js
// 第 40 行 — CSS 加载失败
failedCssLoads.length && console.error("以下插件的 CSS 加载失败：", failedCssLoads.map((p => p.value.name)));
// p.value 为 undefined（rejected 的 promise 没有 value），应取 p.reason

// 第 61 行 — 插件执行失败
failedPlugins.length && console.error("以下插件执行失败：", failedPlugins.map((p => p.value.name)));
// 同上
```

**影响**: CSS 加载或插件执行失败时，错误日志无法定位到具体插件名，排查困难。

---

### 3. StorageManager 单例模式缺陷

**文件**: `src/core/storage.js:52`
**问题**: 使用静态 `_StorageManager.instance` 实现单例，但在 Tampermonkey 环境中，脚本可能被多次加载（如页面内嵌 iframe
的导航），旧的 instance 残留导致构造函数抛出异常。

```js
if (_StorageManager.instance) throw new Error("StorageManager已被实例化过了!");
_StorageManager.instance = this;
```

**影响**: 页面导航或 iframe 加载时可能触发 "StorageManager已被实例化过了" 错误，导致脚本完全失效。

---

## 二、性能问题 (Performance)

### 4. 分块下载串行执行

**文件**: `src/core/gmHttp.js:71-96`
**问题**: `downloadFileInChunks` 方法在 `for` 循环内使用 `await`，导致所有分块串行下载，而非并行。

```js
for (let i = 0; i < numChunks; i++) {
    const chunkPromise = await utils.retry(...);  // ← 阻塞！
    chunkPromises.push(chunkPromise);
}
```

**影响**: 下载速度受限于单块顺序完成，理论上并行可提升 3-5 倍速度（Tampermonkey MV3 允许有限并行请求）。

---

### 5. CSS 样式重复注入

**文件**: `src/core/constants.js:1036-1044`
**问题**: `insertStyle` 在模块加载时被多次调用注入相同的 CSS，且 `insertStyle` 在 `utils.js` 和 `constants.js`
中各有一个实现（逻辑不同），可能导致同一 CSS 被重复注入到 DOM。

```js
// constants.js 中 — 模块加载时立即执行
isJavBus && insertStyle(javBusStyle);
isJavDb && insertStyle(javdbStyle);
insertStyle(mainCss);
insertStyle(subtitleModalCss);

// utils.js 中 — 又有一个 insertStyle 方法
insertStyle: (css => {
    if (css) {
        -1 === css.indexOf("<style>") && (css = "<style>" + css + "</style>");
        $("head").append(css);
    }
});
```

**影响**: DOM 中存在重复的 `<style>` 标签，增加内存占用和 CSS 解析开销。

---

### 6. globals.js 顶层 await

**文件**: `src/core/globals.js:15-17`
**问题**: `await import('layui-layer')` 在模块顶层使用，这在某些打包环境下会阻塞整个模块链的加载。

```js
if (typeof jQuery !== 'undefined' && typeof layer === 'undefined') {
    await import('layui-layer');
}
```

**影响**: 延迟脚本初始化时间，用户可能感知到加载延迟。

---

### 7. list-page.js 翻译缓存写入竞争

**文件**: `src/plugins/list-page.js:418-421`
**问题**: 翻译结果写入 `localStorage` 使用 `writeQueue` 链式 Promise，但 `this.cache` 的读写没有同步保护，多个异步翻译回调可能同时操作同一
`carNum` 的缓存。

```js
this.writeQueue = this.writeQueue.then(() => {
    this.cache[carNum] = result;
    localStorage.setItem("jhs_translate", JSON.stringify(this.cache));
});
```

**影响**: 极端情况下可能导致 `localStorage` 写入数据不一致。

---

## 三、代码质量问题 (Code Quality)

### 8. 变量名混淆 / 作用域泄漏

**文件**: `src/plugins/wangpan-115.js:267-268`
**问题**: 错误处理中引用了未定义的变量 `carNum` 和 `$box`。

```js
} catch
(error)
{
    console.error(`重新匹配失败 [${carNum}]:`, error);  // ← carNum 未定义
    this.showMatchError($box, carNum, error);            // ← $box 未定义
}
```

**影响**: 该 catch 分支执行时会抛出 `ReferenceError`，掩盖原始错误。

---

### 9. 大量内联 HTML 模板

**文件**: 多个插件（`setting.js`, `list-page.js`, `highlight-magnet.js` 等）
**问题**: 业务逻辑与 HTML 模板高度耦合，部分文件超过 1000 行，其中 70%+ 是内联 HTML 字符串。

**影响**: 可读性差、维护困难、易出错（引号嵌套、转义问题）。

---

### 10. 缺乏统一的错误边界

**文件**: 全局
**问题**: `PluginManager.processPlugins()` 使用 `Promise.allSettled` 捕获了顶层错误，但各插件内部的错误处理不一致——有些用
try/catch，有些依赖全局 error handler，有些直接忽略。

**影响**: 未处理的 Promise rejection 可能导致静默失败，用户体验受损。

---

### 11. Magic Numbers 散布

**文件**: 全局
**问题**: z-index 值（99999999, 999999999, 2147483647 等）、超时时间（5e3, 1e4）、延迟（1e3, 3e3）等硬编码值散布在代码各处，缺乏统一管理。

**影响**: 修改时容易遗漏，且多个高 z-index 值可能导致层级冲突。

---

### 12. Utils 单例模式不一致

**文件**: `src/core/utils.js:45-46`
**问题**: `Utils` 使用构造函数内检查 `Utils.instance` 的单例模式，但 `StorageManager` 使用不同的单例实现（静态属性）。两种模式不一致。

```js
// Utils — 构造函数内
Utils.instance || (Utils.instance = this);
return Utils.instance;

// StorageManager — 静态属性
if (_StorageManager.instance) throw new Error("...");
_StorageManager.instance = this;
```

**影响**: 维护者困惑，增加出错概率。

---

## 四、安全问题 (Security)

### 13. API 签名硬编码

**文件**: `src/api/javdb.js:11`
**问题**: API 签名使用的盐值（salt）直接硬编码在源码中，且通过 CDN 分发。

```js
const sign = `${curr}.lpw6vgqzsp.${md5(`${curr}71cf27bb3c0bcdf207b64abecddc970098c7421ee7203b9cdae54478478a199e7d5a6e1a57691123c1a931c057842fb73ba3b3c83bcd69c17ccf174081e3d8aa`)}`;
```

**影响**: 第三方可通过分析代码获取签名算法，伪造请求。

---

### 14. innerHTML 注入风险

**文件**: 多个插件
**问题**: 大量使用 `.innerHTML()` 或 jQuery `.html()` 直接插入包含用户可控数据的 HTML（如作品标题、番号），未做 HTML 转义。

**影响**: 如果作品标题中包含恶意 HTML/JS，可能触发 XSS（虽然在油猴脚本的沙箱环境中风险较低）。

---

## 五、架构问题 (Architecture)

### 15. 全局变量过多

**文件**: `src/core/globals.js`, `src/main.js`
**问题**: 通过 `window.*` 暴露了 20+ 个全局变量（`$`, `show`, `loading`, `clog`, `storageManager`, `gmHttp`, `utils`
等），缺乏模块化封装。

**影响**: 命名冲突风险高，模块间耦合严重，难以进行单元测试。

---

### 16. 插件注册顺序依赖

**文件**: `src/main.js:862-925`
**问题**: 插件注册顺序隐式决定了执行顺序，某些插件依赖其他插件先初始化（如 `ListPagePlugin` 依赖 `CoverButtonPlugin`
），但没有显式的依赖声明机制。

**影响**: 调整注册顺序可能导致运行时错误。

---

## 六、修复优先级总结

| 优先级 | 问题编号   | 描述                     | 修复复杂度 |
|-----|--------|------------------------|-------|
| P0  | #2     | PluginManager 错误日志 bug | 低     |
| P0  | #8     | wangpan-115.js 未定义变量   | 低     |
| P1  | #1     | BroadcastChannel 内存泄漏  | 低     |
| P1  | #3     | StorageManager 单例缺陷    | 中     |
| P1  | #4     | 分块下载串行执行               | 中     |
| P2  | #5     | CSS 样式重复注入             | 中     |
| P2  | #7     | 翻译缓存写入竞争               | 低     |
| P2  | #6     | globals.js 顶层 await    | 低     |
| P3  | #9-#16 | 代码质量/架构问题              | 高     |

---

*报告结束。以下章节将针对 P0-P2 级别问题进行修复。*
