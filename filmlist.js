// ==UserScript==
// @name            JavDB.lists修改
// @namespace       JavDB.lists修改@blc
// @version         0.0.7
// @author          blc (modified by AI Assistant)
// @description     相关清单 (使用 jdforrepam.com API - 新版设备签名，支持手动按钮翻页)
// @match           https://javdb.com/v/*
// @icon            https://javdb.com/favicon.ico
// @require         https://github.com/bolin-dev/JavPack/raw/main/libs/JavPack.Req.lib.js
// @require         https://github.com/bolin-dev/JavPack/raw/main/libs/JavPack.ReqDB.lib.js
// @require         https://github.com/bolin-dev/JavPack/raw/main/libs/JavPack.Util.lib.js
// @connect         jdforrepam.com
// @run-at          document-end
// @grant           GM_xmlhttpRequest
// @grant           GM_deleteValues
// @grant           GM_listValues
// @grant           unsafeWindow
// @grant           GM_getValue
// @grant           GM_setValue
// @require         https://github.com/Tampermonkey/utils/raw/d8a4543a5f828dfa8eefb0a3360859b6fe9c3c34/requires/gh_2215_make_GM_xhr_more_parallel_again.js
// ==/UserScript==

// 已停用 Util.upStore()：它按天清空 GM 存储，会删掉清单设备凭证。

(function () {
    // === JavDB 移动端设备签名 ===
    const apiDomain = 'jdforrepam.com';
    const apiKeyId = 'zgderkluz0';
    const apiSignBlock1 = '5307070e02520e03530e530e04530200005355550052000f050402000453535753065350000e0300500703040e0e040404040502520706015407500e07045400';
    const apiSignBlock2 = '396d6d6468386469396439646e39686a6a393f3f6a386a656f6e686a6e39393d396c393a6a64696a3a6d696e64646e6e6e6e6f68386d6c6b3e6d3a646d6e3e6a';
    const nonceChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const deviceStorageKey = 'jdbListsDeviceV2';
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
            console.warn('[JavDB.lists] 读取设备凭证失败，将重新注册。', error);
        }
        return deviceCredentials;
    };

    const clearStoredDevice = () => {
        deviceCredentials = null;
        deviceLoaded = true;
        try {
            GM_setValue(deviceStorageKey, '');
        } catch (error) {
            console.warn('[JavDB.lists] 清除设备凭证失败。', error);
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
                    console.log('[JavDB.lists] 已注册清单设备凭证。');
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

    const tabsNode = document.querySelector(".tabs.no-bottom");
    const magnetsNode = document.querySelector("#magnets");
    const reviewsNode = document.querySelector("#reviews");
    const listsNode = document.querySelector("#lists");
    const loadNode = document.querySelector("#tabs-container > article");

    // --- 新增：用于管理手动分页的状态变量 ---
    let currentPage = 1;      // 当前页码
    let isFetching = false;     // 标记是否正在请求，防止重复点击
    let isLastPage = false;     // 标记是否已到达最后一页
    let listsCache = {};      // 用于缓存已加载的页面数据，{ pageNumber: [lists] }

    const renderCont = (insert) => {
        return `<article class="message video-panel"><div class="message-body">${insert}</div></article>`;
    };

    const renderList = ({id, name, movies_count}) => {
        const listName = name || '未知清单';
        const count = movies_count !== undefined ? `(${movies_count})` : '';
        const href = id ? `/lists/${id}` : '#';
        return `<a class="item box" href="${href}" title="${listName}" target="_blank"><strong>${listName}</strong><span>${count}</span></a>`;
    };

    // --- 新增：渲染分页控制按钮 ---
    const renderPaginationControls = () => {
        const prevDisabled = currentPage === 1 || isFetching ? 'is-disabled' : '';
        const nextDisabled = isLastPage || isFetching ? 'is-disabled' : '';
        const pageInfo = `第 ${currentPage} 页`;

        return `
          <div class="pagination-controls" style="display: flex; justify-content: center; align-items: center; margin-top: 1em;">
              <button class="button pagination-button" data-action="prev" ${prevDisabled}>上一页</button>
              <span style="margin: 0 1em;">${pageInfo}</span>
              <button class="button pagination-button" data-action="next" ${nextDisabled}>下一页</button>
          </div>
      `;
    };

    // --- 修改：渲染函数，现在会同时渲染列表和分页按钮 ---
    const renderPageContent = (sources) => {
        let domStr = "暂无数据";
        if (sources && sources.length > 0) {
            domStr = `<div class="plain-grid-list">${sources.map(renderList).join("")}</div>`;
        } else if (currentPage > 1) {
            // 如果不是第一页且没有数据，说明是最后一页之后，显示提示
            domStr = "没有更多清单了。";
            isLastPage = true; // 标记这是最后一页
        }

        // 组合列表内容和分页控件
        listsNode.innerHTML = renderCont(domStr + renderPaginationControls());
    };


    const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[ch]));

    const renderLoadError = (message, failedPage) => {
        loadNode.style.display = "none";
        isFetching = false;
        const retryButton = '<button class="button is-small pagination-button" data-action="retry" data-page="' + failedPage + '">重试</button>';
        const errorLine = '<p style="color: #c00; margin-top: 1em;">加载失败：' + escapeHtml(message) + ' ' + retryButton + '</p>';
        const cached = listsCache[currentPage];
        if (cached) {
            renderPageContent(cached);
            const contentBody = listsNode.querySelector('.message-body');
            if (contentBody) contentBody.insertAdjacentHTML('beforeend', errorLine);
        } else {
            listsNode.innerHTML = renderCont(errorLine);
        }
    };

    // --- 核心函数：按需获取指定页码，使用新版移动端设备签名 ---
    const fetchListsPage = async (page, authRetried = false) => {
        if (isFetching) return;

        // 如果页面数据已在缓存中，直接从缓存渲染
        if (listsCache[page]) {
            console.log('[JavDB.lists] 从缓存加载第 ' + page + ' 页');
            currentPage = page;
            renderPageContent(listsCache[page]);
            return;
        }

        isFetching = true;
        loadNode.style.display = "block"; // 显示加载动画
        let timeoutId = null;

        try {
            const apiUrlBase = "https://" + apiDomain + "/api";
            const path = "/v1/lists/related";
            const params = {movie_id: mid, page: page, limit: 24};
            const fullUrl = apiUrlBase + path + "?" + new URLSearchParams(params).toString();
            const signedHeaders = await createSignedHeaders('GET', fullUrl, null, authRetried);

            console.log('[JavDB.lists] 正在请求第 ' + page + ' 页: ' + fullUrl);
            const controller = new AbortController();
            timeoutId = setTimeout(() => controller.abort(), 8000);
            const response = await fetch(fullUrl, {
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

            // 新版接口失败时返回 success: 0，不能当成没有清单
            if (!data || !data.success) {
                const action = data && data.action ? data.action : '';
                const message = data && data.message ? data.message : '未知错误';
                if (!authRetried && (action === 'InvalidSignature' || action === 'DeviceExpired')) {
                    console.warn('[JavDB.lists] 设备签名失效(' + action + ')，重新注册后重试一次。');
                    if (timeoutId) {
                        clearTimeout(timeoutId);
                        timeoutId = null;
                    }
                    isFetching = false;
                    await fetchListsPage(page, true);
                    return;
                }
                if (action === 'InvalidSignature' || action === 'DeviceExpired') {
                    throw new Error('签名验证失败：' + message);
                }
                throw new Error('API返回错误: ' + (action || '未知错误') + ' ' + message);
            }

            const sources = data.data && Array.isArray(data.data.lists) ? data.data.lists : [];
            loadNode.style.display = "none";
            isFetching = false;
            console.log('[JavDB.lists] 第 ' + page + ' 页收到 ' + sources.length + ' 个清单');

            if (sources.length > 0) {
                listsCache[page] = sources;
                currentPage = page;
                if (sources.length < params.limit) {
                    isLastPage = true;
                }
                renderPageContent(sources);
            } else {
                // 空页说明没有更多清单，保留当前页并禁用下一页
                isLastPage = true;
                renderPageContent(listsCache[currentPage]);
            }
        } catch (error) {
            if (error && error.name === 'AbortError') {
                renderLoadError('请求超时', page);
            } else {
                renderLoadError(error && error.message ? error.message : '未知错误', page);
            }
        } finally {
            if (timeoutId) clearTimeout(timeoutId);
        }
    };

    // --- 新增：处理分页按钮点击事件 ---
    const handlePaginationClick = (event) => {
        const target = event.target.closest('.pagination-button');
        if (!target || target.classList.contains('is-disabled') || isFetching) return;

        const action = target.dataset.action;
        if (action === 'retry') {
            const page = Number(target.dataset.page) || currentPage;
            fetchListsPage(page);
        } else if (action === 'next' && !isLastPage) {
            fetchListsPage(currentPage + 1);
        } else if (action === 'prev' && currentPage > 1) {
            fetchListsPage(currentPage - 1);
        }
    };


    // --- 修改 showLists 函数以启动分页加载 ---
    const showLists = ({dataset}) => {
        magnetsNode.style.display = "none";
        reviewsNode.style.display = "none";
        listsNode.style.display = "block";

        // 如果已经有缓存数据，则直接显示第一页，不重新请求
        if (Object.keys(listsCache).length > 0) {
            console.log("[JavDB.lists] 缓存已存在，直接显示");
            renderPageContent(listsCache[currentPage] || listsCache[1]);
            return;
        }

        // 重置状态，开始新的加载流程
        currentPage = 1;
        isLastPage = false;
        listsCache = {};
        isFetching = false;

        // 开始从第 1 页获取
        fetchListsPage(1);
    };

    const onclick = (e) => {
        const target = e.target.closest("li");
        if (!target) return;

        const {dataset, classList} = target;
        if (dataset.movieTabTarget !== "listTab") return;

        e.preventDefault();
        e.stopPropagation();
        if (classList.contains("is-active")) return;

        tabsNode.querySelector(".is-active").classList.remove("is-active");
        classList.add("is-active");
        showLists(target);
    };

    // 初始加载判断
    const activeTab = tabsNode.querySelector("li.is-active");
    if (activeTab && activeTab.dataset.movieTabTarget === "listTab") {
        console.log("[JavDB.lists] 初始加载清单...");
        showLists(activeTab);
    }

    // 使用事件委托来处理分页按钮的点击
    tabsNode.addEventListener("click", onclick, true);
    listsNode.addEventListener('click', handlePaginationClick);
})();