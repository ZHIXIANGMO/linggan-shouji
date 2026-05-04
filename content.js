/**
 * 灵感收集站 - 内容脚本
 * 处理网页图片拖拽收集
 */

(function() {
    'use strict';

    // 防止重复注入
    if (window.inspirationCollectorInjected) return;
    window.inspirationCollectorInjected = true;

    console.log('💡 灵感收集站：内容脚本已加载');

    // 状态
    let isDraggingImage = false;
    let currentImageInfo = null;
    let overlayHint = null;

    // ==================== 工具函数 ====================

    /**
     * 获取来源网站名称
     */
    function getSourceName() {
        const host = window.location.hostname;
        const sourceMap = {
            'pinterest.com': 'Pinterest',
            'pinimg.com': 'Pinterest',
            'behance.net': 'Behance',
            'dribbble.com': 'Dribbble',
            'unsplash.com': 'Unsplash',
            'pixabay.com': 'Pixabay',
            'artstation.com': 'ArtStation',
            'instagram.com': 'Instagram',
            'twitter.com': 'Twitter',
            'x.com': 'Twitter'
        };
        for (const [domain, name] of Object.entries(sourceMap)) {
            if (host.includes(domain)) return name;
        }
        return '网页';
    }

    // ==================== 拖拽处理 ====================

    /**
     * 监听拖拽开始
     */
    document.addEventListener('dragstart', async (e) => {
        const img = e.target;

        // 只处理图片元素
        if (img.tagName !== 'IMG') return;

        isDraggingImage = true;

        // 收集图片信息
        currentImageInfo = {
            src: img.src,
            alt: img.alt || '',
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            sourceUrl: window.location.href,
            source: getSourceName(),
            title: document.title
        };

        // 设置拖拽数据
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData('text/uri-list', img.src);
        e.dataTransfer.setData('text/plain', img.src);

        // 显示提示浮层
        showOverlayHint();

        console.log('💡 开始拖拽图片:', img.src.substring(0, 60) + '...');
    }, { passive: true });

    /**
     * 监听拖拽移动
     */
    document.addEventListener('dragover', (e) => {
        if (isDraggingImage && currentImageInfo) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        }
    });

    /**
     * 监听拖拽结束（直接保存）
     */
    document.addEventListener('dragend', async (e) => {
        if (!isDraggingImage || !currentImageInfo) {
            hideOverlayHint();
            return;
        }

        console.log('💡 拖拽结束，正在保存...');
        hideOverlayHint();

        // 显示保存中提示
        const loadingToast = showToast('✨ 正在保存...', 0);

        try {
            // 直接保存图片URL，不转base64（避免跨域问题）
            chrome.runtime.sendMessage({
                type: 'ADD_INSPIRATION',
                data: {
                    dataUrl: currentImageInfo.src, // 直接存URL
                    source: currentImageInfo.source,
                    sourceUrl: currentImageInfo.sourceUrl,
                    note: currentImageInfo.alt || '',
                    tags: generateAutoTags(currentImageInfo),
                    boardIds: []
                }
            }, (response) => {
                loadingToast.remove();
                if (response && response.success) {
                    showToast('✅ 灵感已收藏！', 2000);
                    // 尝试打开侧边栏
                    chrome.runtime.sendMessage({ type: 'OPEN_SIDEBAR' });
                } else {
                    showToast('❌ 收藏失败: ' + (response?.error || '未知错误'), 3000);
                }
            });

        } catch (error) {
            loadingToast.remove();
            console.error('保存失败:', error);
            showToast('❌ 保存失败，请重试', 3000);
        }

        // 重置状态
        isDraggingImage = false;
        currentImageInfo = null;
    });

    // ==================== 自动标签生成 ====================

    function generateAutoTags(info) {
        const tags = [];

        // 来源标签
        if (info.source) {
            tags.push({ id: `source-${info.source}`, name: info.source, type: 'auto' });
        }

        // 尺寸标签
        if (info.naturalWidth && info.naturalHeight) {
            const ratio = info.naturalWidth / info.naturalHeight;
            let sizeTag;
            if (ratio > 1.2) {
                sizeTag = { id: 'size-landscape', name: '横图', type: 'auto' };
            } else if (ratio < 0.8) {
                sizeTag = { id: 'size-portrait', name: '竖图', type: 'auto' };
            } else {
                sizeTag = { id: 'size-square', name: '方图', type: 'auto' };
            }
            tags.push(sizeTag);
        }

        return tags;
    }

    // ==================== 拖拽提示浮层 ====================

    function showOverlayHint() {
        if (overlayHint) return;

        overlayHint = document.createElement('div');
        overlayHint.className = 'inspiration-overlay-hint';
        overlayHint.innerHTML = `
            <div class="hint-content">
                <div class="hint-icon">💡</div>
                <div class="hint-text">松开鼠标收藏灵感</div>
            </div>
        `;

        document.body.appendChild(overlayHint);

        // 动画显示
        requestAnimationFrame(() => {
            overlayHint.classList.add('show');
        });
    }

    function hideOverlayHint() {
        if (!overlayHint) return;

        overlayHint.classList.remove('show');
        setTimeout(() => {
            if (overlayHint && overlayHint.parentNode) {
                overlayHint.remove();
                overlayHint = null;
            }
        }, 300);
    }

    // ==================== Toast提示 ====================

    function showToast(message, duration = 2000) {
        const toast = document.createElement('div');
        toast.className = 'inspiration-toast';
        toast.textContent = message;
        document.body.appendChild(toast);

        if (duration > 0) {
            setTimeout(() => {
                toast.classList.add('fade-out');
                setTimeout(() => toast.remove(), 300);
            }, duration);
        }

        return toast;
    }

    // ==================== 添加样式 ====================

    function addStyles() {
        const style = document.createElement('style');
        style.textContent = `
            /* 拖拽提示浮层 */
            .inspiration-overlay-hint {
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                bottom: 0;
                background: rgba(102, 126, 234, 0.15);
                display: flex;
                align-items: center;
                justify-content: center;
                z-index: 999999;
                opacity: 0;
                pointer-events: none;
                transition: opacity 0.2s ease;
            }

            .inspiration-overlay-hint.show {
                opacity: 1;
            }

            .inspiration-overlay-hint .hint-content {
                background: white;
                padding: 24px 40px;
                border-radius: 16px;
                box-shadow: 0 10px 40px rgba(0,0,0,0.2);
                text-align: center;
                transform: scale(0.9);
                transition: transform 0.2s ease;
            }

            .inspiration-overlay-hint.show .hint-content {
                transform: scale(1);
            }

            .inspiration-overlay-hint .hint-icon {
                font-size: 48px;
                margin-bottom: 8px;
            }

            .inspiration-overlay-hint .hint-text {
                font-size: 18px;
                font-weight: 600;
                color: #333;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            }

            /* Toast提示 */
            .inspiration-toast {
                position: fixed;
                top: 20px;
                right: 20px;
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                color: white;
                padding: 14px 24px;
                border-radius: 12px;
                box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
                font-size: 15px;
                font-weight: 500;
                z-index: 999999;
                animation: slideIn 0.3s ease;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            }

            @keyframes slideIn {
                from {
                    opacity: 0;
                    transform: translateX(100px);
                }
                to {
                    opacity: 1;
                    transform: translateX(0);
                }
            }

            .inspiration-toast.fade-out {
                animation: fadeOut 0.3s ease forwards;
            }

            @keyframes fadeOut {
                to {
                    opacity: 0;
                    transform: translateX(100px);
                }
            }
        `;
        document.head.appendChild(style);
    }

    // 初始化样式
    addStyles();

    console.log('✨ 灵感收集站：就绪！拖拽图片即可收藏～');
})();
