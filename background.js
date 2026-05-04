/**
 * 灵感收集站 - 后台脚本
 * 处理侧边栏管理、消息通信、数据同步
 */

// ==================== 初始化 ====================

chrome.runtime.onInstalled.addListener(async (details) => {
    console.log('💡 灵感收集站：扩展已安装/更新', details.reason);

    // 初始化默认数据
    await initializeDefaultData();

    // 设置默认侧边栏行为
    if (chrome.sidePanel) {
        chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    }
});

// 初始化默认数据
async function initializeDefaultData() {
    const result = await chrome.storage.local.get([
        'inspirationBoards',
        'inspirationTags',
        'inspirationSettings'
    ]);

    // 初始化默认看板
    if (!result.inspirationBoards) {
        const defaultBoards = [
            {
                id: 'all',
                name: '全部灵感',
                description: '所有灵感',
                isDefault: true,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            },
            {
                id: 'favorites',
                name: '收藏夹',
                description: '特别喜欢的灵感',
                isSystem: true,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            }
        ];

        await chrome.storage.local.set({ inspirationBoards: defaultBoards });
        console.log('✅ 已初始化默认看板');
    }

    // 初始化默认设置
    if (!result.inspirationSettings) {
        const defaultSettings = {
            currentBoardId: 'all',
            defaultExportFormat: 'obsidian'
        };

        await chrome.storage.local.set({ inspirationSettings: defaultSettings });
        console.log('✅ 已初始化默认设置');
    }
}

// ==================== 侧边栏管理 ====================

// 点击扩展图标打开侧边栏
chrome.action.onClicked.addListener(async (tab) => {
    try {
        if (chrome.sidePanel) {
            await chrome.sidePanel.open({ windowId: tab.windowId });
        }
        console.log('✅ 已打开侧边栏');
    } catch (error) {
        console.error('打开侧边栏失败:', error);
    }
});

// ==================== 消息通信 ====================

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log('📨 收到消息:', request.type);

    switch (request.type) {
        case 'OPEN_SIDEBAR':
            // 打开侧边栏
            if (chrome.sidePanel && sender.tab) {
                chrome.sidePanel.open({ windowId: sender.tab.windowId });
            }
            sendResponse({ success: true });
            return true;

        case 'ADD_INSPIRATION':
            handleAddInspiration(request.data, sendResponse);
            return true;

        case 'GET_BOARDS':
            handleGetBoards(sendResponse);
            return true;

        case 'CREATE_BOARD':
            handleCreateBoard(request.data, sendResponse);
            return true;

        case 'UPDATE_BOARD':
            handleUpdateBoard(request.data, sendResponse);
            return true;

        case 'DELETE_BOARD':
            handleDeleteBoard(request.data, sendResponse);
            return true;

        default:
            sendResponse({ success: false, error: '未知的消息类型' });
            return false;
    }
});

// ==================== 消息处理函数 ====================

/**
 * 添加灵感
 */
async function handleAddInspiration(data, sendResponse) {
    try {
        // 获取现有数据
        const result = await chrome.storage.local.get('inspirationItems');
        const items = result.inspirationItems || [];

        // 创建新条目
        const newItem = {
            id: `item_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            dataUrl: data.dataUrl, // 直接存URL
            source: data.source || '网页',
            sourceUrl: data.sourceUrl || '',
            note: data.note || '',
            boardIds: data.boardIds || [],
            tags: data.tags || [],
            isFavorite: false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        // 添加到开头
        items.unshift(newItem);

        // 保存
        await chrome.storage.local.set({ inspirationItems: items });

        console.log('✅ 灵感已保存:', newItem.id);
        sendResponse({ success: true, data: newItem });

    } catch (error) {
        console.error('保存灵感失败:', error);
        sendResponse({ success: false, error: error.message });
    }
}

/**
 * 获取看板列表
 */
async function handleGetBoards(sendResponse) {
    try {
        const result = await chrome.storage.local.get('inspirationBoards');
        const boards = result.inspirationBoards || [];
        sendResponse({ success: true, data: boards });
    } catch (error) {
        sendResponse({ success: false, error: error.message });
    }
}

/**
 * 创建看板
 */
async function handleCreateBoard(data, sendResponse) {
    try {
        const result = await chrome.storage.local.get('inspirationBoards');
        const boards = result.inspirationBoards || [];

        const newBoard = {
            id: `board_${Date.now()}`,
            name: data.name,
            description: data.description || '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        boards.push(newBoard);
        await chrome.storage.local.set({ inspirationBoards: boards });

        sendResponse({ success: true, data: newBoard });
    } catch (error) {
        sendResponse({ success: false, error: error.message });
    }
}

/**
 * 更新看板
 */
async function handleUpdateBoard(data, sendResponse) {
    try {
        const result = await chrome.storage.local.get('inspirationBoards');
        const boards = result.inspirationBoards || [];

        const index = boards.findIndex(b => b.id === data.boardId);
        if (index === -1) {
            throw new Error('看板不存在');
        }

        boards[index] = {
            ...boards[index],
            ...data.updates,
            updatedAt: new Date().toISOString()
        };

        await chrome.storage.local.set({ inspirationBoards: boards });
        sendResponse({ success: true, data: boards[index] });
    } catch (error) {
        sendResponse({ success: false, error: error.message });
    }
}

/**
 * 删除看板
 */
async function handleDeleteBoard(data, sendResponse) {
    try {
        const result = await chrome.storage.local.get(['inspirationBoards', 'inspirationItems']);
        const boards = result.inspirationBoards || [];
        const items = result.inspirationItems || [];

        const board = boards.find(b => b.id === data.boardId);
        if (board?.isDefault || board?.isSystem) {
            throw new Error('不能删除默认看板');
        }

        // 从项目中移除该看板
        const updatedItems = items.map(item => ({
            ...item,
            boardIds: (item.boardIds || []).filter(id => id !== data.boardId),
            updatedAt: new Date().toISOString()
        }));

        const updatedBoards = boards.filter(b => b.id !== data.boardId);

        await chrome.storage.local.set({
            inspirationBoards: updatedBoards,
            inspirationItems: updatedItems
        });

        sendResponse({ success: true });
    } catch (error) {
        sendResponse({ success: false, error: error.message });
    }
}

console.log('✅ 灵感收集站：后台脚本已加载');
