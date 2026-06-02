/**
 * Keep-Alive Worker (Web/PWA 专用)
 *
 * 用途：在 Dedicated Worker 线程中运行 setInterval。
 * 现代浏览器（Chrome/Edge/Safari）会在标签页隐藏后将主线程
 * setInterval 节流到最低 1Hz，但 Dedicated Worker 不受此限制。
 * 我们通过 worker 主动 postMessage 给主线程，触发主线程动作
 * （AudioContext.resume / 保活心跳 / 数据同步等）。
 *
 * 注意：
 *   - 该 Worker 只服务浏览器/PWA 场景。APK 内嵌 WebView 不会创建本 Worker
 *     （主线程会基于 NativeApp.isNative 早退）。
 *   - Worker 关闭由主线程显式调用 worker.terminate() 触发。
 */

let timer = null;
let intervalMs = 5000;

self.addEventListener('message', (event) => {
    const data = event.data || {};
    if (data.type === 'start') {
        if (typeof data.interval === 'number' && data.interval >= 1000) {
            intervalMs = data.interval;
        }
        if (timer) clearInterval(timer);
        timer = setInterval(() => {
            self.postMessage({ type: 'tick', ts: Date.now() });
        }, intervalMs);
    } else if (data.type === 'stop') {
        if (timer) {
            clearInterval(timer);
            timer = null;
        }
    }
});
