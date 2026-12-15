# JHS-enhance 第三轮优化评估报告（只读分析，未改动代码）

> 生成日期: 2026-08-31
> 视角: 多年维护油猴脚本的开发者
> 前提: 前两轮已落地 P0/P1 缺陷修复、死代码清理、重复渲染合并、共享工具下沉、版本统一、缓存抽象（`BoundedObjectCache`/
`mapLimit`）、XSS 转义。
> 说明: 本轮重新全量扫描，聚焦**前两轮未覆盖的 API / lib / 核心层 / 插件**，只做评估，不改代码。标注「收益 / 成本 / 风险」供决策。

---

## 一、数据安全（本轮最重要发现）

### 1.1 req115.js 直接清空所有 localStorage（高收益・高风险修复）

**位置**: `src/plugins/req115.js:333-336`

```js
const month = new Date().getMonth().toString();
if (localStorage.getItem("115_CD") !== month) {
    localStorage.clear();              // ← 每月一次，清空整个 115 域 localStorage
    localStorage.setItem("115_CD", month);
}
```

**问题**:

- 该段在 115 域下运行，一旦月份切换（`115_CD` 丢失或过期），**`localStorage.clear()` 会摧毁 115 origin 下的全部本地数据**
  ，包括本脚本自身的 `jhs_magnetSort`、`jhs_sortMethod`、`jhs_clog_*`、`jhs_115_cookie`/`jhs_115_max_age`（115 登录态）以及
  `req115.js` 自己刚写进去的目录 cid 缓存。
- 意图大概是「每月清理一次 115 目录 cid 缓存避免过期」，但用 `clear()` 属于**过度清空**，误删所有无关状态。
- 此外数据依赖顺序：先 `localStorage.clear()` 后 `localStorage.setItem("115_CD", month)` 在同一同步块内 OK，但 cid 写入（
  `setItem(routesStr, cid)` 在 `clear()` 之后)才保留——也就是说**当月首次请求会先清空再重建**，逻辑脆弱。

**收益**: 杜绝 115 域每月的全部本地状态丢失（登录态被重置是真实用户痛点）。
**成本**: 低。把 `clear()` 改成只清理本脚本管理的 key（前缀 `jhs_` 或 `req115` 目录 cid）。
**风险**: 中。改对可避免数据丢失；需确认 115 目录 cid 失效的真实触发条件。

---

### 1.2 五处无界 keyed 缓存，全量读改写（中收益）

**位置**（全部同一模式：读整对象 → `JSON.parse` → 改一个 key → `JSON.stringify` 全量回写，且**永不淘汰**）:
| 缓存 key | 位置 | 键 | 影响 |
|---|---|---|---|
| `jhs_dmm_video` | `api/dmm.js:18-31` + `plugins/preview-video.js:80-89` | carNum | 同一 key **跨两个文件**
各自读写，长期膨胀 |
| `jhs_other_site` | `plugins/other-site.js:119,168` | carNum | 站外导航缓存，无上限 |
| `jhs_other_site_dmm` | `api/dmm.js:91-96,150-156` | carNum | 与 setting.js:481/487 清理逻辑耦合 |
| `jhs_score_info` | `plugins/hit-show.js:67-77` | movieId | 评分缓存，无上限 |
| `jhs_actress_info` | `plugins/actress-info.js:26-74` | 女优名 | 女优信息缓存，无上限 |

**问题**: 与上轮 `jhs_translate` 同类，均为对象 `localStorage`，随浏览番号无限膨胀；每次读写都全量序列化整个对象，key 多时是
O(n) 反序列化。`jhs_dmm_video` 尤其该修——被两个模块各自 `getItem/parse/回写`，存在并发互相覆盖的隐患。

**可优化**: 迁移到上一轮新增的 `core/utils.js` `BoundedObjectCache(key, maxEntries, 0)`（无 TTL
时存储格式与现有原始值格式完全兼容，可无损迁移）。注意：

- `setting.js` 的「清理缓存」UI（`getSetting` 缓存清单 + `jhs_dmm_video → jhs_other_site_dmm` 联动清理）必须保留原 key
  与清除语义 → `BoundedObjectCache.clear()` 已满足。
- `jhs_dmm_video` 两处读取（dmm.js 与 preview-video.js）应统一为**同一缓存实例**或至少同一 key 语义，避免双写。

**收益**: 内存占用封顶、写入从全量回写降为单点更新、消除跨文件双写隐患。
**成本**: 中（需逐处迁移 + 回归 setting 清理 UI）。
**风险**: 低（存储格式兼容）。

---

## 二、防御性修正（低收益但低成本）

### 2.1 gmHttp.js:70 死日志 `1..toFixed(2)`（极低成本）

```js
clog.log(`文件将被分为 ${numChunks} 块进行下载 (每块约 ${1..toFixed(2)} MB)`);
```

`1..toFixed(2)` 恒为 `"1.00"`，是失效的占位写法（本意应为每块 `(1048576/1048576)` 或分块大小）。应改为真实大小或直接删掉。

**收益**: 消除误导性日志。
**成本**: 极低。
**风险**: 无。

### 2.2 gmHttp.postForm / postFileFormData 值未做 URL 编码（低・加固）

`postForm`（gmHttp.js:19）把 `value` 原样拼进 `x-www-form-urlencoded`，含 `&`/`=`/`+`
/空格的值会被错切。当前唯一含风险值的调用方（wangpan-115-task.js:84 的 magnet）已在调用侧 `encodeURIComponent`
，其他调用方（task_lists/batch_rename/rb/delete）传的是简单值，故**当前不触发 bug**，属加固项。

**可优化**: 在 `postForm` 内部对 key/value 统一 `encodeURIComponent`，避免未来新调用方踩坑。

**收益**: 消除隐性编码陷阱。
**成本**: 低。
**风险**: 低（需确认各调用方当前传值未被双重编码——磁力已在调用侧编码，需二选一，避免双编码）。

### 2.3 gmHttp.gmRequest:130 noRedirect 分支未 return（极低）

`noRedirect && ... reject(...)` 之后未 `return`，会继续执行后续 `if(status...)` 逻辑，最终可能重复 `resolve`/`reject`。JS
首次 settle 生效、二次被忽略，故无功能错误，但语义不清。

---

## 三、本轮复查结论（无需改动的部分）

- **downloadFileInChunks 并发**（gmHttp.js:94-109）：`i >= MAX_CONCURRENT` 时 await 窗口内旧 promise，循环后 `Promise.all`
  兜住尾部窗口，逻辑正确，非冗余。
- **storage.js**：`forage` IndexedDB 大列表 + 内存缓存 + `setItem` 失效，设计合理；无需改动。
- **hls-runtime.js**：GM 二进制加载、HLS 生命周期（`destroyHls`/`_hls`）处理完备，干净。
- **dmmrsc.js**：节点回退、`requiresJP` 临时失败标记、质量排序均有界（sessionStorage 按源累计属轻微，非问题）。
- 前两轮的 `__JHS_VERSION__` 注入、`BoundedObjectCache`、`mapLimit`、`formatSize`、XSS 转义均已落地并构建通过。

---

## 四、优先级建议汇总

| 优先级    | 项目                                       | 收益 | 成本 | 风险 | 建议                        |
|--------|------------------------------------------|----|----|----|---------------------------|
| **P1** | 1.1 req115 `localStorage.clear()` 改为有界清理 | 高  | 低  | 中  | ✅ 强烈建议做                   |
| **P1** | 1.2 五处无界 keyed 缓存迁移 `BoundedObjectCache` | 中  | 中  | 低  | ✅ 建议做（尤其 `jhs_dmm_video`） |
| **P2** | 2.1 gmHttp 死日志                           | 低  | 极低 | 无  | ✅ 顺手做                     |
| **P2** | 2.2 postForm 编码加固                        | 低  | 低  | 低  | ◑ 视需要做                    |
| **P2** | 2.3 noRedirect 补 return                  | 极低 | 极低 | 低  | ◑ 顺手做                     |

---

## 结论

本轮最有价值的是 **1.1 `localStorage.clear()`** —— 它是一个真实存在、会周期性清空 115 域全部本地状态（含 115 登录
Cookie）的高影响缺陷，修复成本却很低。其次是 **1.2 统一五处无界 keyed 缓存到 `BoundedObjectCache`**，尤其是跨文件双写的
`jhs_dmm_video`。

是否进入实现、做哪几项，告诉我编号即可。