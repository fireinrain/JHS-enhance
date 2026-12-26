/**
 * 115 网盘 Cookie 失效状态（页面级熔断）
 * 一旦检测到 Cookie/登录失效：只提示一次，并标记失效状态；
 * 之后所有 115 相关接口调用直接短路，不再发请求，避免失效后列表页/详情页/字幕页反复刷接口。
 */

let cookieInvalid = false;
let promptShown = false;

const COOKIE_INVALID_ERROR = "115网盘 Cookie 已失效，请重新登录";
const COOKIE_INVALID_HINT = "115网盘 Cookie 已失效，点击前往 115 网盘重新登录";

const is115CookieInvalid = () => cookieInvalid;

const is115CookieInvalidResponse = (res) => {
    if (res == null) return false;
    if (typeof res === "string") {
        if (res.length === 0 || res.length > 20000) return false;
        return /请(先|重新)?登录|登录已?过期|登录失效|重新登录|passport\.115\.com|\/login|HTTP 401\b|请求发生错误 401\b/i.test(res);
    }
    if (typeof res !== "object") return false;
    const msg = String(res.error || res.message || res.msg || res.error_msg || "");
    if (/请(先|重新)?登录|未登录|登录已?过期|登录失效|登录超时|重新登录|HTTP 401\b|请求发生错误 401\b/i.test(msg)) return true;
    if (res.state === false || res.state === 0 || res.success === false) {
        const errno = Number(res.errno ?? res.code ?? NaN);
        return errno === 99 || errno === 990001 || errno === 990002;
    }
    return false;
};

const notify115CookieInvalid = (force = false) => {
    if (promptShown && !force) return;
    promptShown = true;
    try {
        if (typeof show !== "undefined" && show && show.error) {
            show.error(COOKIE_INVALID_HINT, {
                close: true,
                duration: -1,
                callback: () => window.open("https://115.com")
            });
        }
    } catch (e) {
        console.warn("[115] Cookie 失效提示失败:", e);
    }
};

const mark115CookieInvalid = () => {
    cookieInvalid = true;
    notify115CookieInvalid();
};

/** 检测到 Cookie 失效响应时标记状态并提示；始终返回传入的 res 方便链式使用 */
const check115CookieInvalidResponse = (res) => {
    if (!cookieInvalid && is115CookieInvalidResponse(res)) {
        mark115CookieInvalid();
    }
    return res;
};

const get115CookieInvalidResponse = () => ({
    state: false,
    errno: 99,
    error: "请先登录（115网盘 Cookie 已失效）"
});

const reset115CookieInvalid = () => {
    cookieInvalid = false;
    promptShown = false;
};

export {
    COOKIE_INVALID_ERROR,
    is115CookieInvalid,
    is115CookieInvalidResponse,
    check115CookieInvalidResponse,
    notify115CookieInvalid,
    mark115CookieInvalid,
    get115CookieInvalidResponse,
    reset115CookieInvalid
};