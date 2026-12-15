const apiUrl = "https://jdforrepam.com/api";

const normalizeCoverUrl = url => String(url || "").replace(/https:\/\/.*?\/rhe951l4q/g, "https://c0.jdbstatic.com");

// JavDB 移动端设备签名 (移植自 comment.js / filmlist.js)
const deviceApiHost = "jdforrepam.com";
const deviceApiKeyId = "zgderkluz0";
const deviceSignBlock1 = "5307070e02520e03530e530e04530200005355550052000f050402000453535753065350000e0300500703040e0e040404040502520706015407500e07045400";
const deviceSignBlock2 = "396d6d6468386469396439646e39686a6a393f3f6a386a656f6e686a6e39393d396c393a6a64696a3a6d696e64646e6e6e6e6f68386d6c6b3e6d3a646d6e3e6a";
const deviceNonceChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const deviceStorageKey = "jhs_jd_device_v2";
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

const utf8Bytes = text => new TextEncoder().encode(text);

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

const hexToBytes = hex => {
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return out;
};

const bytesToHex = bytes => {
    let out = "";
    for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
    return out;
};

const rotr = (value, bits) => ((value >>> bits) | (value << (32 - bits))) >>> 0;

const sha256Bytes = data => {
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
        for (let i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4, false);
        for (let i = 16; i < 64; i++) {
            const w15 = words[i - 15];
            const w2 = words[i - 2];
            const s0 = (rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3)) >>> 0;
            const s1 = (rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10)) >>> 0;
            words[i] = (words[i - 16] + s0 + words[i - 7] + s1) >>> 0;
        }
        let a = hash[0], b = hash[1], c = hash[2], d = hash[3], e = hash[4], f = hash[5], g = hash[6], h = hash[7];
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
    for (let i = 0; i < 8; i++) outView.setUint32(i * 4, hash[i], false);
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

const deviceApiSignV2 = message => {
    const inner = sha256Bytes(concatBytes(hexToBytes(deviceSignBlock1), utf8Bytes(message)));
    return bytesToHex(sha256Bytes(concatBytes(hexToBytes(deviceSignBlock2), inner)));
};

const makeNonce = () => {
    const random = new Uint32Array(24);
    const cryptoObj = typeof crypto !== "undefined" && crypto.getRandomValues ? crypto : window.crypto;
    cryptoObj.getRandomValues(random);
    let out = "";
    for (let i = 0; i < random.length; i++) out += deviceNonceChars[random[i] % deviceNonceChars.length];
    return out;
};

const loadStoredDevice = () => {
    if (deviceLoaded) return deviceCredentials;
    deviceLoaded = true;
    try {
        const stored = localStorage.getItem(deviceStorageKey);
        if (!stored) return null;
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed.device_id === "string" && parsed.device_id && typeof parsed.device_secret === "string" && parsed.device_secret) deviceCredentials = parsed;
    } catch (error) {
        console.warn("JHS: 读取设备凭证失败，将重新注册。", error);
    }
    return deviceCredentials;
};

const clearStoredDevice = () => {
    deviceCredentials = null;
    deviceLoaded = true;
    try {
        localStorage.removeItem(deviceStorageKey);
    } catch (error) {
        console.warn("JHS: 清除设备凭证失败。", error);
    }
};

const registerDevice = async () => {
    const bodyObj = {
        platform: "android",
        app_version: "official",
        app_version_number: "1.9.44"
    };
    const body = JSON.stringify(bodyObj);
    const bodyBytes = utf8Bytes(body);
    const ts = String(Math.floor(Date.now() / 1000));
    const nonce = makeNonce();
    const canonical = ["JD2", "POST", "/api/v2/devices", "", bytesToHex(sha256Bytes(bodyBytes)), ts, nonce, deviceApiKeyId].join("\n");
    const sign = deviceApiSignV2(canonical);
    const data = await gmHttp.post(`https://${deviceApiHost}/api/v2/devices`, bodyObj, {
        Accept: "application/json",
        "X-JD-Key": deviceApiKeyId,
        "X-JD-Ts": ts,
        "X-JD-Nonce": nonce,
        "X-JD-Sign": sign
    });
    if (!data || !data.success || !data.data || !data.data.device_id || !data.data.device_secret) {
        const detail = [data && data.action, data && data.message].filter(Boolean).join(" ");
        throw new Error(detail || "注册设备失败");
    }
    return {
        device_id: data.data.device_id,
        device_secret: data.data.device_secret
    };
};

const getDeviceCredentials = async (forceRefresh = false) => {
    if (forceRefresh) clearStoredDevice(); else {
        const stored = loadStoredDevice();
        if (stored) return stored;
    }
    if (!devicePromise) devicePromise = registerDevice().then((credentials => {
        deviceCredentials = credentials;
        deviceLoaded = true;
        localStorage.setItem(deviceStorageKey, JSON.stringify(credentials));
        return credentials;
    })).finally((() => {
        devicePromise = null;
    }));
    return devicePromise;
};

const createSignedHeaders = async (method, url, body = null, forceRefresh = false) => {
    const credentials = await getDeviceCredentials(forceRefresh);
    const parsedUrl = new URL(url);
    const apiIndex = parsedUrl.pathname.indexOf("/api/");
    const apiPath = apiIndex >= 0 ? parsedUrl.pathname.slice(apiIndex) : parsedUrl.pathname;
    const query = parsedUrl.search.startsWith("?") ? parsedUrl.search.slice(1) : "";
    const bodyHash = bytesToHex(sha256Bytes(body === null ? new Uint8Array(0) : utf8Bytes(body)));
    const ts = String(Math.floor(Date.now() / 1000));
    const nonce = makeNonce();
    const canonical = ["JD2", method.toUpperCase(), apiPath, query, bodyHash, ts, nonce, credentials.device_id].join("\n");
    const sign = hmacSha256Hex(utf8Bytes(credentials.device_secret), utf8Bytes(canonical));
    return {
        "X-JD-Device": credentials.device_id,
        "X-JD-Ts": ts,
        "X-JD-Nonce": nonce,
        "X-JD-Sign": sign
    };
};

const signedGet = async url => {
    const request = async (forceRefresh = false) => {
        const headers = {
            Accept: "application/json",
            ...await createSignedHeaders("GET", url, null, forceRefresh)
        };
        return gmHttp.get(url, null, headers);
    };
    let res = await request(false);
    if (!res || !res.success) {
        const action = res && res.action ? res.action : "";
        if (action === "InvalidSignature" || action === "DeviceExpired") res = await request(true);
    }
    if (!res || !res.success) {
        const action = res && res.action ? res.action : "";
        const message = res && res.message ? res.message : "未知错误";
        throw new Error(`API返回错误: ${action || "未知错误"} ${message}`);
    }
    return res;
};

function buildSignature() {
    const curr = Math.floor(Date.now() / 1e3), stored_sign = localStorage.getItem("jhs_jdsignature");
    if (stored_sign) {
        const parts = stored_sign.split(".");
        if (3 === parts.length) {
            if (curr - parseInt(parts[0]) <= 300) return stored_sign;
        }
    }
    const sign = `${curr}.lpw6vgqzsp.${md5(`${curr}71cf27bb3c0bcdf207b64abecddc970098c7421ee7203b9cdae54478478a199e7d5a6e1a57691123c1a931c057842fb73ba3b3c83bcd69c17ccf174081e3d8aa`)}`;
    localStorage.setItem("jhs_jdsignature", sign);
    return sign;
}

const javDbApi = {
    getReviews: async (movieId, pageNum = 1, pageSize = 20) => {
        const queryString = new URLSearchParams({
            sort_by: "hotly",
            page: pageNum,
            limit: pageSize
        }).toString();
        let url = `${apiUrl}/v1/movies/${movieId}/reviews?${queryString}`;
        return (await signedGet(url)).data.reviews;
    },
    searchMovie: async keyword => {
        let url = `${apiUrl}/v2/search`, headers = {
            "user-agent": "Dart/3.5 (dart:io)",
            "accept-language": "zh-TW",
            host: "jdforrepam.com",
            jdsignature: await buildSignature()
        }, params = {
            q: keyword,
            page: 1,
            type: "movie",
            limit: 1,
            movie_type: "all",
            from_recent: "false",
            movie_filter_by: "all",
            movie_sort_by: "relevance"
        };
        return (await gmHttp.get(url, params, headers)).data.movies;
    },
    getMovieDetail: async movieId => {
        let url = `${apiUrl}/v4/movies/${movieId}`, headers = {
            jdSignature: await buildSignature()
        };
        const res = await gmHttp.get(url, null, headers);
        if (!res.data) {
            show.error("获取视频详情失败: " + res.message);
            throw new Error(res.message);
        }
        const movie = res.data.movie, preview_images = movie.preview_images, imgList = [];
        preview_images.forEach((item => {
            imgList.push(normalizeCoverUrl(item.large_url));

        }));
        return {
            movieId: movie.id,
            actors: movie.actors,
            duration: movie.duration,
            title: movie.origin_title,
            carNum: movie.number,
            score: movie.score,
            releaseDate: movie.release_date,
            watchedCount: movie.watched_count,
            imgList: imgList
        };
    },
    related: async (movieId, page = 1, limit = 20) => {
        const queryString = new URLSearchParams({
            movie_id: movieId,
            page: page,
            limit: limit
        }).toString();
        let url = `${apiUrl}/v1/lists/related?${queryString}`;
        const res = await signedGet(url), dataList = [];
        res.data.lists.forEach((item => {
            dataList.push({
                relatedId: item.id,
                name: item.name,
                movieCount: item.movies_count,
                collectionCount: item.collections_count,
                viewCount: item.views_count,
                createTime: utils.formatDate(item.created_at)
            });
        }));
        return dataList;
    },
    getMagnets: async movieId => {
        let url = `${apiUrl}/v1/movies/${movieId}/magnets`, headers = {
            jdSignature: await buildSignature()
        };
        return (await gmHttp.get(url, null, headers)).data.magnets;
    },
    playback: async (period = "daily", filter_by = "high_score") => {
        let url = `${apiUrl}/v1/rankings/playback?period=${period}&filter_by=${filter_by}`, headers = {
            "user-agent": "Dart/3.5 (dart:io)",
            "accept-language": "zh-TW",
            host: "jdforrepam.com",
            authorization: "Bearer " + localStorage.getItem("jhs_appAuthorization"),
            jdsignature: await buildSignature()
        };
        return await gmHttp.get(url, null, headers);
    },
    login: async (username, password) => {
        let url = `${apiUrl}/v1/sessions?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&device_uuid=04b9534d-5118-53de-9f87-2ddded77111e&device_name=iPhone&device_model=iPhone&platform=ios&system_version=17.4&app_version=official&app_version_number=1.9.29&app_channel=official`, headers = {
            "user-agent": "Dart/3.5 (dart:io)",
            "accept-language": "zh-TW",
            "content-type": "multipart/form-data; boundary=--dio-boundary-2210433284",
            jdsignature: await buildSignature()
        };
        return await gmHttp.post(url, null, headers);
    },
    top250: async (type = "all", type_value = "", page = 1, limit = 40) => {
        let url = `${apiUrl}/v1/movies/top?start_rank=1&type=${type}&type_value=${type_value}&ignore_watched=false&page=${page}&limit=${limit}`, headers = {
            "user-agent": "Dart/3.5 (dart:io)",
            "accept-language": "zh-TW",
            host: "jdforrepam.com",
            authorization: "Bearer " + localStorage.getItem("jhs_appAuthorization"),
            jdsignature: await buildSignature()
        };
        return await gmHttp.get(url, null, headers);
    },
    buildSignature: buildSignature,
    markDataListHtml: movies => {
        let moviesHtml = "";
        movies.forEach((movie => {
            moviesHtml += `\n            <div class="item" id="${movie.id}">\n                <a href="/v/${movie.id}" class="box" title="${movie.origin_title}">\n                    <div class="cover ">\n                        <img loading="lazy" src="${normalizeCoverUrl(movie.cover_url)}" alt="">\n                    </div>\n                    <div class="video-title"><strong>${movie.number}</strong> ${movie.origin_title}</div>\n                    <div class="score" id="score_${movie.id}">\n                    </div>\n                    <div class="meta">\n                        ${movie.release_date}\n                    </div>\n                    <div class="tags has-addons">\n                       ${movie.has_cnsub ? '<span class="tag is-warning">含中字磁鏈</span>' : movie.magnets_count > 0 ? '<span class="tag is-success">含磁鏈</span>' : '<span class="tag is-info">无磁鏈</span>'}\n                       ${movie.new_magnets ? '<span class="tag is-info">今日新種</span>' : ""}\n                    </div>\n                </a>\n            </div>\n        `;
        }));
        return moviesHtml;
    }
};

export { javDbApi, buildSignature, apiUrl };