// 灵感收集站 - Popup脚本
// 打开侧边栏并显示统计

document.getElementById('openBtn').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (chrome.sidePanel) {
        await chrome.sidePanel.open({ windowId: tab.windowId });
    }

    window.close();
});

// 页面加载时显示统计信息
document.addEventListener('DOMContentLoaded', async () => {
    const result = await chrome.storage.local.get('inspirationItems');
    const count = (result.inspirationItems || []).length;
    const countBadge = document.getElementById('countBadge');

    if (countBadge) {
        countBadge.textContent = `${count}条`;
    }
});
