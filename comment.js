// ==UserScript==
// @name            JavDB短评显示
// @namespace       JavDB短评显示
// @version         2.1
// @author          ziyuxingyuan
// @description     JavDB短评完整显示
// @match           https://javdb.com/v/*
// @icon            https://javdb.com/favicon.ico
// @require         https://github.com/bolin-dev/JavPack/raw/main/libs/JavPack.Req.lib.js
// @require         https://github.com/bolin-dev/JavPack/raw/main/libs/JavPack.ReqDB.lib.js
// @require         https://github.com/bolin-dev/JavPack/raw/main/libs/JavPack.Util.lib.js
// @connect         jdforrepam.com
// @connect         javdb.com
// @run-at          document-end
// @grant           GM_deleteValues
// @grant           GM_listValues
// @grant           unsafeWindow
// @grant           GM_getValue
// @grant           GM_setValue
// ==/UserScript==

//部分代码，思路借鉴Jav Pack / Script群组群友IdeaPocket的评论样式修改脚本。

// === 配置区域 ===
// API域名，如果jdforrepam.com变动，请修改此处
const apiDomain = 'jdforrepam.com';
// 客户端每页显示的评论数量
const commentsPerPage = 50;
// API单页获取评论数量 (用于一次API请求尽量多获取数据)
const apiPageLimit = 100; // 沿用之前设置的100
// === 配置区域结束 ===

// 已停用 Util.upStore()：它按天清空 GM 存储，会删掉短评设备凭证。

(function () {
    // === JavDB 移动端设备签名 ===
    const apiKeyId = 'zgderkluz0';
    const apiSignBlock1 = '5307070e02520e03530e530e04530200005355550052000f050402000453535753065350000e0300500703040e0e040404040502520706015407500e07045400';
    const apiSignBlock2 = '396d6d6468386469396439646e39686a6a393f3f6a386a656f6e686a6e39393d396c393a6a64696a3a6d696e64646e6e6e6e6f68386d6c6b3e6d3a646d6e3e6a';
    const nonceChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const deviceStorageKey = 'jdbShortReviewDeviceV2';
    const SHA256_K = new Uint32Array([
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ]);
    const SHA256_INIT = new Uint32Array([
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ]);

    let deviceCredentials = null;
    let deviceLoaded = false;
    let devicePromise = null;

    const utf8Bytes = (text) => new TextEncoder().encode(text);

    const concatBytes = (...parts) => {
        const total = parts.reduce((sum, part) => sum + part.length, 0);
        const out = new Uint8Array(total);
        let offset = 0;
        for (const part of parts) {
            out.set(part, offset);
            offset += part.length;
        }
        return out;
    };

    const hexToBytes = (hex) => {
        const out = new Uint8Array(hex.length / 2);
        for (let i = 0; i < out.length; i++) {
            out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
        }
        return out;
    };

    const bytesToHex = (bytes) => {
        let out = '';
        for (let i = 0; i < bytes.length; i++) {
            out += bytes[i].toString(16).padStart(2, '0');
        }
        return out;
    };

    const rotr = (value, bits) => ((value >>> bits) | (value << (32 - bits))) >>> 0;

    const sha256Bytes = (data) => {
        const bitLength = data.length * 8;
        const paddedLength = ((data.length + 9 + 63) >> 6) << 6;
        const padded = new Uint8Array(paddedLength);
        padded.set(data);
        padded[data.length] = 0x80;
        const view = new DataView(padded.buffer);
        view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
        view.setUint32(paddedLength - 4, bitLength >>> 0, false);
        const hash = new Uint32Array(SHA256_INIT);
        const words = new Uint32Array(64);
        for (let offset = 0; offset < paddedLength; offset += 64) {
            for (let i = 0; i < 16; i++) {
                words[i] = view.getUint32(offset + i * 4, false);
            }
            for (let i = 16; i < 64; i++) {
                const w15 = words[i - 15];
                const w2 = words[i - 2];
                const s0 = (rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3)) >>> 0;
                const s1 = (rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10)) >>> 0;
                words[i] = (words[i - 16] + s0 + words[i - 7] + s1) >>> 0;
            }
            let a = hash[0];
            let b = hash[1];
            let c = hash[2];
            let d = hash[3];
            let e = hash[4];
            let f = hash[5];
            let g = hash[6];
            let h = hash[7];
            for (let i = 0; i < 64; i++) {
                const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
                const ch = ((e & f) ^ (~e & g)) >>> 0;
                const temp1 = (h + S1 + ch + SHA256_K[i] + words[i]) >>> 0;
                const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
                const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
                const temp2 = (S0 + maj) >>> 0;
                h = g;
                g = f;
                f = e;
                e = (d + temp1) >>> 0;
                d = c;
                c = b;
                b = a;
                a = (temp1 + temp2) >>> 0;
            }
            hash[0] = (hash[0] + a) >>> 0;
            hash[1] = (hash[1] + b) >>> 0;
            hash[2] = (hash[2] + c) >>> 0;
            hash[3] = (hash[3] + d) >>> 0;
            hash[4] = (hash[4] + e) >>> 0;
            hash[5] = (hash[5] + f) >>> 0;
            hash[6] = (hash[6] + g) >>> 0;
            hash[7] = (hash[7] + h) >>> 0;
        }
        const out = new Uint8Array(32);
        const outView = new DataView(out.buffer);
        for (let i = 0; i < 8; i++) {
            outView.setUint32(i * 4, hash[i], false);
        }
        return out;
    };

    const hmacSha256Hex = (keyBytes, msgBytes) => {
        let key = keyBytes;
        if (key.length > 64) key = sha256Bytes(key);
        const innerPad = new Uint8Array(64);
        const outerPad = new Uint8Array(64);
        for (let i = 0; i < 64; i++) {
            const b = i < key.length ? key[i] : 0;
            innerPad[i] = b ^ 0x36;
            outerPad[i] = b ^ 0x5c;
        }
        const inner = sha256Bytes(concatBytes(innerPad, msgBytes));
        return bytesToHex(sha256Bytes(concatBytes(outerPad, inner)));
    };

    const apiSignV2 = (message) => {
        const inner = sha256Bytes(concatBytes(hexToBytes(apiSignBlock1), utf8Bytes(message)));
        return bytesToHex(sha256Bytes(concatBytes(hexToBytes(apiSignBlock2), inner)));
    };

    const makeNonce = () => {
        const random = new Uint32Array(24);
        const cryptoObj = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto : unsafeWindow.crypto;
        cryptoObj.getRandomValues(random);
        let out = '';
        for (let i = 0; i < random.length; i++) {
            out += nonceChars[random[i] % nonceChars.length];
        }
        return out;
    };

    const loadStoredDevice = () => {
        if (deviceLoaded) return deviceCredentials;
        deviceLoaded = true;
        try {
            const stored = GM_getValue(deviceStorageKey, '');
            if (!stored) return null;
            const parsed = typeof stored === 'string' ? JSON.parse(stored) : stored;
            if (parsed && typeof parsed.device_id === 'string' && parsed.device_id && typeof parsed.device_secret === 'string' && parsed.device_secret) {
                deviceCredentials = parsed;
            }
        } catch (error) {
            console.warn('JavDB短评显示: 读取设备凭证失败，将重新注册。', error);
        }
        return deviceCredentials;
    };

    const clearStoredDevice = () => {
        deviceCredentials = null;
        deviceLoaded = true;
        try {
            GM_setValue(deviceStorageKey, '');
        } catch (error) {
            console.warn('JavDB短评显示: 清除设备凭证失败。', error);
        }
    };

    const registerDevice = async () => {
        const body = JSON.stringify({
            platform: 'android',
            app_version: 'official',
            app_version_number: '1.9.44'
        });
        const bodyBytes = utf8Bytes(body);
        const ts = String(Math.floor(Date.now() / 1000));
        const nonce = makeNonce();
        const canonical = ['JD2', 'POST', '/api/v2/devices', '', bytesToHex(sha256Bytes(bodyBytes)), ts, nonce, apiKeyId].join('\n');
        const sign = apiSignV2(canonical);
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        try {
            const response = await fetch('https://' + apiDomain + '/api/v2/devices', {
                method: 'POST',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    'X-JD-Key': apiKeyId,
                    'X-JD-Ts': ts,
                    'X-JD-Nonce': nonce,
                    'X-JD-Sign': sign
                },
                body,
                signal: controller.signal
            });
            const data = await response.json().catch(() => null);
            if (!response.ok) {
                throw new Error('HTTP ' + response.status + ' ' + response.statusText);
            }
            if (!data || !data.success || !data.data || !data.data.device_id || !data.data.device_secret) {
                const detail = [data && data.action, data && data.message].filter(Boolean).join(' ');
                throw new Error(detail || '注册设备失败');
            }
            return {
                device_id: data.data.device_id,
                device_secret: data.data.device_secret
            };
        } catch (error) {
            if (error && error.name === 'AbortError') throw new Error('注册设备超时');
            throw error;
        } finally {
            clearTimeout(timeoutId);
        }
    };

    const getDeviceCredentials = async (forceRefresh = false) => {
        if (forceRefresh) {
            clearStoredDevice();
        } else {
            const stored = loadStoredDevice();
            if (stored) return stored;
        }
        if (!devicePromise) {
            devicePromise = registerDevice()
                .then((credentials) => {
                    deviceCredentials = credentials;
                    deviceLoaded = true;
                    GM_setValue(deviceStorageKey, JSON.stringify(credentials));
                    console.log('JavDB短评显示: 已注册短评设备凭证。');
                    return credentials;
                })
                .finally(() => {
                    devicePromise = null;
                });
        }
        return devicePromise;
    };

    const createSignedHeaders = async (method, url, body = null, forceRefresh = false) => {
        const credentials = await getDeviceCredentials(forceRefresh);
        const parsedUrl = new URL(url);
        const apiIndex = parsedUrl.pathname.indexOf('/api/');
        const apiPath = apiIndex >= 0 ? parsedUrl.pathname.slice(apiIndex) : parsedUrl.pathname;
        const query = parsedUrl.search.startsWith('?') ? parsedUrl.search.slice(1) : '';
        const bodyHash = bytesToHex(sha256Bytes(body === null ? new Uint8Array(0) : utf8Bytes(body)));
        const ts = String(Math.floor(Date.now() / 1000));
        const nonce = makeNonce();
        const canonical = ['JD2', method.toUpperCase(), apiPath, query, bodyHash, ts, nonce, credentials.device_id].join('\n');
        const sign = hmacSha256Hex(utf8Bytes(credentials.device_secret), utf8Bytes(canonical));
        return {
            'X-JD-Device': credentials.device_id,
            'X-JD-Ts': ts,
            'X-JD-Nonce': nonce,
            'X-JD-Sign': sign
        };
    };
    // === JavDB 移动端设备签名结束 ===

    // 获取影片ID
    const mid = unsafeWindow.appData?.split("/").at(-1);
    if (!mid) return;

    // 获取页面上的关键DOM节点
    const tabsNode = document.querySelector(".tabs.no-bottom");
    const magnetsNode = document.querySelector("#magnets");
    const reviewsNode = document.querySelector("#reviews");
    const listsNode = document.querySelector("#lists");
    const loadNode = document.querySelector("#tabs-container > article");

    // 分页和加载状态
    let allReviews = []; // 存储所有页获取到的评论 (API加载完成后包含所有数据)
    let currentApiPage = 1; // 当前正在请求的API页码 (从1开始)
    let currentDisplayPage = 1; // 当前正在显示的客户端页码 (从1开始)
    let retryCount = 0; // 当前API页的重试计数
    const maxRetries = 60; // 最大API请求重试次数
    let retryTimer = null; // 重试定时器
    let lastRequestTime = 0; // 上次请求时间，用于控制请求频率
    let isFetchingApi = false; // 标记是否正在进行API加载

    // 渲染容器
    const renderCont = (insert) => {
        return `<article class="message video-panel"><div class="message-body">${insert}</div></article>`;
    };

    // 渲染单个评论 (采纳同事脚本样式)
    const renderReview = (review) => {
        if (!review) return '';

        const username = review.username || '匿名用户';
        const content = review.content || '无内容';
        const score = review.score ?? 0;
        const likesCount = review.likes_count ?? 0;
        const createdAt = review.created_at;

        let stars = '';
        const safeScore = Math.max(0, Math.min(5, Math.round(score)));
        for (let i = 0; i < safeScore; i++) {
            stars += '<i class="icon-star"></i>';
        }
        for (let i = safeScore; i < 5; i++) {
            stars += '<i class="icon-star gray"></i>';
        }

        let formattedTime = '未知时间';
        if (createdAt) {
            try {
                const date = new Date(createdAt);
                if (!isNaN(date.getTime())) {
                    formattedTime = createdAt.replace("T", " ").replace(".000Z", "").split('.')[0];
                } else {
                    formattedTime = createdAt;
                }
            } catch (e) {
                console.error("时间格式化错误:", e, "原始时间:", createdAt);
                formattedTime = createdAt;
            }
        }

        return `<dt class="review-item">
                  <div class="review-title">
                      <div class="likes is-pulled-right">
                          <button title="贊" class="button is-small is-info" disabled>
                              <span class="label">贊</span>
                              <span class="likes-count">${likesCount}</span>
                          </button>
                      </div>
                      ${username}
                      <span class="score-stars">${stars}</span>
                      <span class="time">${formattedTime}</span>
                  </div>
                  <div class="content" style="white-space: pre-line"> <p>${content}</p> </div>
              </dt>`;
    };

    // 渲染分页导航按钮
    const renderPaginationControls = (totalComments, currentPage, commentsPerPage, isApiLoading) => {
        if (totalComments === 0 && !isApiLoading) return ''; // 没有评论且API加载完成才不显示分页

        const totalPages = Math.ceil(totalComments / commentsPerPage);
        // 只有一页或没有评论 (但可能还在加载) 时不显示分页
        if (totalPages <= 1 && !isApiLoading) return '';


        const prevDisabled = currentPage === 1 || isApiLoading ? 'is-disabled' : '';
        const nextDisabled = currentPage === totalPages || isApiLoading ? 'is-disabled' : '';

        // 页面信息显示
        let pageInfo = `第 ${currentPage} / ${totalPages} 页`;
        if (isApiLoading) {
            pageInfo = `已加载 ${totalComments} 条 (加载中...)`; // API加载中只显示已加载数量
        } else if (totalPages > 0) {
            pageInfo = `第 ${currentPage} / ${totalPages} 页 (共 ${totalComments} 条)`;
        } else if (totalComments > 0 && totalPages === 0) { // 理论上不会发生，除非 commentsPerPage 是 Infinity 或负数
            pageInfo = `共 ${totalComments} 条`;
        }


        // 使用flex布局让按钮居中
        return `
          <div class="pagination-controls" style="display: flex; justify-content: center; align-items: center; margin-top: 1em;">
              <button class="button pagination-button" data-action="prev" ${prevDisabled}>上一页</button>
              <span style="margin: 0 1em;">${pageInfo}</span>
              <button class="button pagination-button" data-action="next" ${nextDisabled}>下一页</button>
          </div>
      `;
    };

    // 处理分页按钮点击事件
    const handlePaginationClick = (event) => {
        const target = event.target.closest('.pagination-button');
        if (!target || target.classList.contains('is-disabled') || isFetchingApi) return; // 如果正在请求API，禁用点击

        const action = target.dataset.action;
        const totalPages = Math.ceil(allReviews.length / commentsPerPage); // 总页数基于已加载评论数

        if (action === 'prev' && currentDisplayPage > 1) {
            currentDisplayPage--;
            displayCurrentPageReviews(); // 显示上一页内容
        } else if (action === 'next' && currentDisplayPage < totalPages) {
            currentDisplayPage++;
            displayCurrentPageReviews(); // 显示下一页内容
        }
        // 注意：在这个版本（Fetch实现），点击下一页不会触发新的API请求，只会内部翻页
    };

    // 显示当前客户端页码的评论
    const displayCurrentPageReviews = () => {
        const startIndex = (currentDisplayPage - 1) * commentsPerPage;
        const endIndex = startIndex + commentsPerPage;
        const commentsToDisplay = allReviews.slice(startIndex, endIndex);

        let domStr = ""; // 初始化为空字符串

        if (allReviews.length > 0) { // 只要总评论数大于0，就显示评论列表容器
            domStr = `<dl class="review-items">${commentsToDisplay.map(renderReview).join("")}</dl>`;
        } else if (!isFetchingApi) { // 如果没有加载到任何评论，且API加载已完成
            domStr = "暂无数据";
        }
        // 如果正在加载中，domStr保持为空，加载提示会显示在容器里


        // 渲染评论列表和分页导航
        reviewsNode.innerHTML = renderCont(domStr + renderPaginationControls(allReviews.length, currentDisplayPage, commentsPerPage, isFetchingApi));

        // 重新绑定分页按钮事件监听 (innerHTML会清除之前的监听器)
        const paginationControls = reviewsNode.querySelector('.pagination-controls');
        if (paginationControls) {
            paginationControls.addEventListener('click', handlePaginationClick);
        }

        console.log(`JavDB短评显示增强版 (Fetch): 显示客户端第 ${currentDisplayPage} 页评论 (${commentsToDisplay.length} 条)，API加载状态: ${isFetchingApi ? '进行中' : '完成'}，共 ${allReviews.length} 条评论。`);

        // === 修改部分开始 ===
        // 滚动到评论区域，并考虑置顶导航栏的高度
        requestAnimationFrame(() => {
            // 1. 获取置顶导航栏元素。JavDB的导航栏class是 .navbar
            const stickyHeader = document.querySelector('.navbar');
            // 2. 获取其高度，如果不存在则为0
            const headerHeight = stickyHeader ? stickyHeader.offsetHeight : 0;

            // 3. 设置滚动边距，让 scrollIntoView 自动避开导航栏
            //    我们额外增加 15px 的间距，让视觉效果更好
            reviewsNode.style.scrollMarginTop = `${headerHeight + 15}px`;

            // 4. 执行滚动，现在它会停在导航栏下方
            reviewsNode.scrollIntoView({behavior: 'smooth', block: 'start'});
        });
        // === 修改部分结束 ===
    };


    // 完成API加载，显示第一页评论
    const finishFetchingApi = () => {
        isFetchingApi = false; // API加载完成
        loadNode.style.setProperty("display", "none"); // 隐藏主加载提示

        if (allReviews.length === 0) {
            reviewsNode.innerHTML = renderCont("暂无数据");
            console.log("JavDB短评显示增强版 (Fetch): API加载完成，无评论数据。");
            return;
        }

        console.log(`JavDB短评显示增强版 (Fetch): API加载完成，共获取 ${allReviews.length} 条评论。`);
        currentDisplayPage = 1; // API加载完毕后，默认显示第一页客户端分页
        displayCurrentPageReviews(); // 显示第一页评论和分页导航
    };

    // 处理单页API数据并决定是否继续加载下一页API
    const processApiPage = (reviews, pageFetched) => {
        if (reviews && reviews.length > 0) {
            allReviews = allReviews.concat(reviews); // 合并当前页评论到总列表
            currentApiPage = pageFetched; // 更新已成功获取的最高API页码
            retryCount = 0; // 当前API页成功，重置下一页的重试计数

            // 更新加载提示，显示已加载数量和当前API页码
            reviewsNode.innerHTML = renderCont(`正在加载短评... 已加载 ${allReviews.length} 条 (API页 ${pageFetched})`);

            // 继续加载下一页API数据
            // 使用 setTimeout 确保不会因为递归调用过深导致栈溢出，并给浏览器一些喘息时间
            setTimeout(() => fetchReviews(currentApiPage + 1), 50); // 增加一个小的延迟
        } else {
            // 当前API页没有返回评论，说明已经加载完毕所有API数据
            finishFetchingApi(); // 完成API加载，显示客户端分页
        }
    };

    // 错误处理和重试 (现在针对单页API请求)
    const handleError = (msg, error, pageWithError) => {
        console.error(`JavDB短评显示增强版 (Fetch) 错误 (API页 ${pageWithError}): ${msg}`, error);

        // 签名注册或校验失败时停止整个流程
        if (msg.includes("签名获取失败") || msg.includes("签名验证失败")) {
            reviewsNode.innerHTML = renderCont(`加载失败：${msg}，请刷新页面`);
            loadNode.style.setProperty("display", "none");
            isFetchingApi = false; // 停止加载
            if (retryTimer) clearTimeout(retryTimer);
            return;
        }

        // 如果当前API页重试次数达到上限
        if (retryCount >= maxRetries) {
            // 停止加载后续页，显示已加载部分和错误信息
            let errorMsg = `加载部分完成 (${allReviews.length} 条)，API页 ${pageWithError} 加载失败：${msg}，请刷新页面重试`;
            reviewsNode.innerHTML = renderCont(errorMsg); // 先显示错误信息

            loadNode.style.setProperty("display", "none");
            isFetchingApi = false; // 停止加载
            if (retryTimer) clearTimeout(retryTimer);

            // 即使加载失败，也尝试显示已获取的评论（如果存在）
            if (allReviews.length > 0) {
                // 显示已加载数据的最后一页
                currentDisplayPage = Math.max(1, Math.ceil(allReviews.length / commentsPerPage));
                displayCurrentPageReviews(); // 重新渲染，这次会包含分页和已加载数据
                // 在评论下方再次添加错误信息，更醒目
                const existingContent = reviewsNode.querySelector('.message-body');
                if (existingContent) {
                    existingContent.innerHTML += `<p style="color: red; margin-top: 1em;">API加载未完成，部分数据获取失败：${msg}</p>`;
                }
            } else {
                // 没有加载到任何数据
                reviewsNode.innerHTML = renderCont(`加载失败：${msg}，请刷新页面重试`);
            }

            return;
        }

        // 增加当前API页的重试计数
        retryCount++;
        // 计算下一次重试的延迟时间
        const delay = Math.min(1500 * Math.pow(1.5, retryCount - 1), 15000); // 指数退避

        // 更新加载提示，显示重试信息
        reviewsNode.innerHTML = renderCont(`正在加载短评... 已加载 ${allReviews.length} 条。API页 ${pageWithError} ${msg}，${Math.ceil(delay / 1000)}秒后重试 (${retryCount}/${maxRetries})`);

        // 设置定时器，重试加载失败的那一页API数据
        retryTimer = setTimeout(() => fetchReviews(pageWithError), delay);
    };


    // 获取评论数据 (使用 fetch API)
    const fetchReviews = async (pageToFetch, authRetried = false) => {
        // 请求间隔限制：最少 500ms，再随机增加 0～300ms
        const minInterval = 500 + Math.floor(Math.random() * 301);
        const now = Date.now();
        if (now - lastRequestTime < minInterval) {
            await new Promise(resolve => setTimeout(resolve, minInterval - (now - lastRequestTime)));
        }
        lastRequestTime = Date.now();

        // 标记正在请求API
        isFetchingApi = true;

        // 使用顶部的apiDomain变量构建URL
        const apiUrl = 'https://' + apiDomain + '/api/v1/movies/' + mid + '/reviews';
        const params = {
            sort_by: 'hotly',
            page: pageToFetch,
            limit: apiPageLimit
        };
        const requestUrl = apiUrl + '?' + new URLSearchParams(params).toString();

        let signedHeaders;
        try {
            signedHeaders = await createSignedHeaders('GET', requestUrl, null, authRetried);
        } catch (error) {
            handleError('签名获取失败：' + (error && error.message ? error.message : '未知错误'), error, pageToFetch);
            return;
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        try {
            const response = await fetch(requestUrl, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                    ...signedHeaders
                },
                signal: controller.signal
            });

            if (!response.ok) {
                throw new Error('API请求失败: HTTP ' + response.status + ' ' + response.statusText);
            }

            const data = await response.json();

            // 新版接口失败时返回 success: 0，不能当成没有评论
            if (!data || !data.success) {
                const action = data && data.action ? data.action : '';
                const message = data && data.message ? data.message : '未知错误';
                if (!authRetried && (action === 'InvalidSignature' || action === 'DeviceExpired')) {
                    console.warn('JavDB短评显示: 设备签名失效(' + action + ')，重新注册后重试一次。');
                    await fetchReviews(pageToFetch, true);
                    return;
                }
                if (action === 'InvalidSignature' || action === 'DeviceExpired') {
                    handleError('签名验证失败：' + message, null, pageToFetch);
                    return;
                }
                throw new Error('API返回错误: ' + (action || '未知错误') + ' ' + message);
            }

            const reviews = data.data && Array.isArray(data.data.reviews) ? data.data.reviews : [];
            processApiPage(reviews, pageToFetch);
        } catch (error) {
            if (error.name === 'AbortError') {
                handleError('请求超时', null, pageToFetch);
            } else {
                handleError(error.message || '未知错误', error, pageToFetch);
            }
        } finally {
            clearTimeout(timeoutId);
        }
    };


    // 显示评论区域并触发加载
    const showReviews = ({dataset}) => {
        magnetsNode.style.display = "none";
        listsNode.style.display = "none";
        reviewsNode.style.display = "block";

        // 如果正在进行API加载，则直接返回，避免重复触发
        if (isFetchingApi) {
            console.log("JavDB短评显示增强版 (Fetch): 正在进行API加载，跳过重复触发。");
            return;
        }

        // 如果已经加载过任何评论数据，直接显示当前客户端页
        if (allReviews.length > 0) {
            console.log(`JavDB短评显示增强版 (Fetch): 已加载 ${allReviews.length} 条评论，直接显示客户端第 ${currentDisplayPage} 页。`);
            displayCurrentPageReviews();
            return;
        }

        // 首次加载：重置所有状态变量
        allReviews = []; // 清空之前的数据
        currentApiPage = 1; // 从第一页API开始请求
        currentDisplayPage = 1; // 客户端显示从第一页开始
        retryCount = 0; // 重置第一页API的重试计数
        isFetchingApi = true; // 标记开始API加载

        reviewsNode.innerHTML = ""; // 清空旧内容
        loadNode.style.display = "block"; // 显示主加载提示
        reviewsNode.innerHTML = renderCont(`正在加载短评...`); // 初始加载提示

        console.log("JavDB短评显示增强版 (Fetch): 开始API分页加载短评 (使用 fetch)...");
        // 从第一页API开始加载 (API页码从1开始)
        fetchReviews(currentApiPage);
    };

    // Tab点击事件处理
    const onclick = (e) => {
        const target = e.target.closest("li");
        if (!target) return;

        const {dataset, classList} = target;
        if (dataset.movieTabTarget !== "reviewTab") return;

        e.preventDefault();
        e.stopPropagation();
        if (classList.contains("is-active")) return;

        tabsNode.querySelector(".is-active").classList.remove("is-active");
        classList.add("is-active");
        showReviews(target);
    };

    // 初始化：添加Tab点击事件监听
    if (tabsNode) {
        tabsNode.addEventListener("click", onclick, true);
    } else {
        console.error("JavDB短评显示增强版 (Fetch): 未找到tabs容器");
    }

})();