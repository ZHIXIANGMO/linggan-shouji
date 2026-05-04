/**
 * 灵感收集站 - 侧边栏核心逻辑
 * 功能：看板管理、标签系统、筛选器、批量操作、Obsidian导出
 */

// ==================== 数据存储管理 ====================

const StorageKeys = {
    ITEMS: 'inspirationItems',
    BOARDS: 'inspirationBoards',
    TAGS: 'inspirationTags',
    SETTINGS: 'inspirationSettings'
};

// 默认看板
const DEFAULT_BOARDS = [
    { id: 'all', name: '全部灵感', description: '所有未分类的灵感', isDefault: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    { id: 'favorites', name: '收藏夹', description: '特别喜欢的灵感', isSystem: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
];

// 默认标签
const DEFAULT_TAGS = [
    { id: 'auto-source', name: '自动来源', type: 'auto', color: '#4CAF50' },
    { id: 'auto-size', name: '自动尺寸', type: 'auto', color: '#2196F3' },
    { id: 'custom', name: '自定义', type: 'custom', color: '#FF9800' }
];

// ==================== 数据操作类 ====================

class DataManager {
    constructor() {
        this.items = [];
        this.boards = [];
        this.tags = [];
        this.settings = {};
        this.currentBoardId = 'all';
        this.filters = {
            tags: [],
            sources: [],
            dateRange: null
        };
        this.selection = new Set();
        this.isBatchMode = false;
    }

    // 初始化数据
    async init() {
        await this.migrateOldData();
        await this.loadAllData();
        this.setupEventListeners();
        this.render();
    }

    // 迁移旧数据
    async migrateOldData() {
        const result = await chrome.storage.local.get(StorageKeys.ITEMS);
        const oldItems = result[StorageKeys.ITEMS] || [];
        
        if (oldItems.length === 0) return;

        // 检查是否需要迁移（旧数据没有 boardIds 字段）
        const needsMigration = oldItems.some(item => !item.boardIds);
        
        if (needsMigration) {
            console.log('Migrating old data...');
            
            // 为旧数据添加 boardIds 字段
            const migratedItems = oldItems.map(item => ({
                ...item,
                boardIds: item.boardIds || [],
                tags: item.tags || this.generateAutoTags(item),
                updatedAt: item.updatedAt || item.createdAt
            }));

            // 初始化默认看板
            const existingBoards = await chrome.storage.local.get(StorageKeys.BOARDS);
            if (!existingBoards[StorageKeys.BOARDS]) {
                await chrome.storage.local.set({
                    [StorageKeys.BOARDS]: DEFAULT_BOARDS
                });
            }

            // 保存迁移后的数据
            await chrome.storage.local.set({
                [StorageKeys.ITEMS]: migratedItems
            });

            console.log('Migration complete');
        }
    }

    // 生成自动标签
    generateAutoTags(item) {
        const tags = [];
        
        // 来源标签
        if (item.source) {
            tags.push({ id: `source-${item.source}`, name: item.source, type: 'auto', category: 'source' });
        }

        // 尺寸标签（需要图片加载后才能确定，这里先占位）
        tags.push({ id: 'size-pending', name: '待分析', type: 'auto', category: 'size' });

        return tags;
    }

    // 加载所有数据
    async loadAllData() {
        const result = await chrome.storage.local.get([
            StorageKeys.ITEMS,
            StorageKeys.BOARDS,
            StorageKeys.TAGS,
            StorageKeys.SETTINGS
        ]);

        this.items = result[StorageKeys.ITEMS] || [];
        this.boards = result[StorageKeys.BOARDS] || DEFAULT_BOARDS;
        this.tags = result[StorageKeys.TAGS] || DEFAULT_TAGS;
        this.settings = result[StorageKeys.SETTINGS] || {
            currentBoardId: 'all',
            defaultExportFormat: 'obsidian'
        };

        this.currentBoardId = this.settings.currentBoardId || 'all';
    }

    // 保存数据
    async saveData(key, data) {
        await chrome.storage.local.set({ [key]: data });
        if (key === StorageKeys.ITEMS) this.items = data;
        if (key === StorageKeys.BOARDS) this.boards = data;
        if (key === StorageKeys.TAGS) this.tags = data;
        if (key === StorageKeys.SETTINGS) this.settings = data;
    }

    // ==================== 看板操作 ====================

    async createBoard(name, description = '') {
        const board = {
            id: `board_${Date.now()}`,
            name: name.trim(),
            description: description.trim(),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        const boards = [...this.boards, board];
        await this.saveData(StorageKeys.BOARDS, boards);
        return board;
    }

    async updateBoard(boardId, updates) {
        const boards = this.boards.map(b => 
            b.id === boardId 
                ? { ...b, ...updates, updatedAt: new Date().toISOString() }
                : b
        );
        await this.saveData(StorageKeys.BOARDS, boards);
    }

    async deleteBoard(boardId) {
        // 不能删除默认看板
        const board = this.boards.find(b => b.id === boardId);
        if (board?.isDefault || board?.isSystem) {
            throw new Error('不能删除默认看板');
        }

        // 将该看板中的项目移出
        const items = this.items.map(item => ({
            ...item,
            boardIds: (item.boardIds || []).filter(id => id !== boardId)
        }));

        const boards = this.boards.filter(b => b.id !== boardId);
        
        await this.saveData(StorageKeys.ITEMS, items);
        await this.saveData(StorageKeys.BOARDS, boards);

        // 如果当前看板被删除，切换到全部
        if (this.currentBoardId === boardId) {
            this.switchBoard('all');
        }
    }

    switchBoard(boardId) {
        this.currentBoardId = boardId;
        this.settings.currentBoardId = boardId;
        this.saveData(StorageKeys.SETTINGS, this.settings);
        this.render();
    }

    // ==================== 标签操作 ====================

    async createTag(name, type = 'custom', color = null) {
        const tag = {
            id: `tag_${Date.now()}`,
            name: name.trim(),
            type, // 'auto' | 'custom'
            color: color || this.getRandomColor(),
            createdAt: new Date().toISOString()
        };

        const tags = [...this.tags, tag];
        await this.saveData(StorageKeys.TAGS, tags);
        return tag;
    }

    getRandomColor() {
        const colors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E2'];
        return colors[Math.floor(Math.random() * colors.length)];
    }

    async deleteTag(tagId) {
        const tags = this.tags.filter(t => t.id !== tagId);
        await this.saveData(StorageKeys.TAGS, tags);
    }

    // 自动生成标签
    generateAutoTagsForItem(item) {
        const tags = [];

        // 来源标签
        if (item.source) {
            tags.push({
                id: `auto-source-${item.source}`,
                name: item.source,
                type: 'auto',
                category: 'source'
            });
        }

        return tags;
    }

    // 分析图片尺寸并添加标签
    async analyzeImageSize(item) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const ratio = img.width / img.height;
                let sizeTag;
                
                if (ratio > 1.2) {
                    sizeTag = { id: 'auto-size-landscape', name: '横图', type: 'auto', category: 'size' };
                } else if (ratio < 0.8) {
                    sizeTag = { id: 'auto-size-portrait', name: '竖图', type: 'auto', category: 'size' };
                } else {
                    sizeTag = { id: 'auto-size-square', name: '方图', type: 'auto', category: 'size' };
                }
                
                resolve(sizeTag);
            };
            img.onerror = () => resolve(null);
            img.src = item.dataUrl;
        });
    }

    // ==================== 灵感项目操作 ====================

    async addItem(itemData) {
        const item = {
            id: `item_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            ...itemData,
            boardIds: itemData.boardIds || [],
            tags: this.generateAutoTagsForItem(itemData),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        // 分析图片尺寸
        const sizeTag = await this.analyzeImageSize(item);
        if (sizeTag) {
            item.tags.push(sizeTag);
        }

        const items = [item, ...this.items];
        await this.saveData(StorageKeys.ITEMS, items);
        
        this.showToast('灵感已保存');
        this.render();
        return item;
    }

    async updateItem(itemId, updates) {
        const items = this.items.map(item =>
            item.id === itemId
                ? { ...item, ...updates, updatedAt: new Date().toISOString() }
                : item
        );
        await this.saveData(StorageKeys.ITEMS, items);
        this.render();
    }

    async deleteItem(itemId) {
        const items = this.items.filter(item => item.id !== itemId);
        await this.saveData(StorageKeys.ITEMS, items);
        this.selection.delete(itemId);
        this.render();
    }

    /**
     * 切换收藏状态
     */
    async toggleFavorite(itemId) {
        const items = this.items.map(item => {
            if (item.id === itemId) {
                return {
                    ...item,
                    isFavorite: !item.isFavorite,
                    updatedAt: new Date().toISOString()
                };
            }
            return item;
        });

        await this.saveData(StorageKeys.ITEMS, items);
        this.showToast(items.find(i => i.id === itemId)?.isFavorite ? '❤️ 已收藏' : '💔 已取消收藏');
        this.render();
    }

    async deleteItems(itemIds) {
        const ids = new Set(itemIds);
        const items = this.items.filter(item => !ids.has(item.id));
        await this.saveData(StorageKeys.ITEMS, items);
        
        ids.forEach(id => this.selection.delete(id));
        this.render();
    }

    // ==================== 批量操作 ====================

    toggleSelection(itemId) {
        if (this.selection.has(itemId)) {
            this.selection.delete(itemId);
        } else {
            this.selection.add(itemId);
        }
        this.updateBatchToolbar();
        this.renderSelection();
    }

    selectAll() {
        const filteredItems = this.getFilteredItems();
        filteredItems.forEach(item => this.selection.add(item.id));
        this.updateBatchToolbar();
        this.renderSelection();
    }

    clearSelection() {
        this.selection.clear();
        this.updateBatchToolbar();
        this.renderSelection();
    }

    enterBatchMode() {
        this.isBatchMode = true;
        this.selection.clear();
        document.getElementById('batchToolbar').classList.remove('hidden');
        document.getElementById('batchModeBtn').classList.add('active');
        this.render();
    }

    exitBatchMode() {
        this.isBatchMode = false;
        this.selection.clear();
        document.getElementById('batchToolbar').classList.add('hidden');
        document.getElementById('batchModeBtn').classList.remove('active');
        this.render();
    }

    updateBatchToolbar() {
        const count = this.selection.size;
        document.getElementById('selectedCount').textContent = `已选择 ${count} 项`;
    }

    renderSelection() {
        document.querySelectorAll('.inspiration-card').forEach(card => {
            const itemId = card.dataset.id;
            const checkbox = card.querySelector('.selection-checkbox');
            if (checkbox) {
                checkbox.checked = this.selection.has(itemId);
            }
            card.classList.toggle('selected', this.selection.has(itemId));
        });
    }

    // ==================== 批量操作执行 ====================

    async batchMoveToBoard(boardId) {
        const itemIds = Array.from(this.selection);
        const items = this.items.map(item => {
            if (this.selection.has(item.id)) {
                const boardIds = new Set(item.boardIds || []);
                boardIds.add(boardId);
                return { ...item, boardIds: Array.from(boardIds), updatedAt: new Date().toISOString() };
            }
            return item;
        });

        await this.saveData(StorageKeys.ITEMS, items);
        this.showToast(`已移动 ${itemIds.length} 项到看板`);
        this.exitBatchMode();
    }

    async batchAddTag(tagName) {
        const tag = this.tags.find(t => t.name === tagName) || await this.createTag(tagName);
        
        const items = this.items.map(item => {
            if (this.selection.has(item.id)) {
                const existingTags = item.tags || [];
                if (!existingTags.some(t => t.id === tag.id)) {
                    return {
                        ...item,
                        tags: [...existingTags, { id: tag.id, name: tag.name, type: tag.type }],
                        updatedAt: new Date().toISOString()
                    };
                }
            }
            return item;
        });

        await this.saveData(StorageKeys.ITEMS, items);
        this.showToast(`已为 ${this.selection.size} 项添加标签`);
    }

    async batchRemoveTag(tagName) {
        const items = this.items.map(item => {
            if (this.selection.has(item.id)) {
                return {
                    ...item,
                    tags: (item.tags || []).filter(t => t.name !== tagName),
                    updatedAt: new Date().toISOString()
                };
            }
            return item;
        });

        await this.saveData(StorageKeys.ITEMS, items);
        this.showToast(`已为 ${this.selection.size} 项移除标签`);
    }

    async batchDelete() {
        const count = this.selection.size;
        if (!confirm(`确定要删除选中的 ${count} 项灵感吗？此操作不可恢复。`)) {
            return;
        }

        await this.deleteItems(Array.from(this.selection));
        this.showToast(`已删除 ${count} 项`);
        this.exitBatchMode();
    }

    // ==================== 筛选逻辑 ====================

    getFilteredItems() {
        let items = this.items;

        // 按看板筛选
        if (this.currentBoardId !== 'all') {
            if (this.currentBoardId === 'favorites') {
                // 收藏夹看板 - 筛选isFavorite为true的
                items = items.filter(item => item.isFavorite === true);
            } else {
                items = items.filter(item => (item.boardIds || []).includes(this.currentBoardId));
            }
        }

        // 按标签筛选
        if (this.filters.tags.length > 0) {
            items = items.filter(item => {
                const itemTagNames = (item.tags || []).map(t => t.name);
                return this.filters.tags.some(tag => itemTagNames.includes(tag));
            });
        }

        // 按来源筛选
        if (this.filters.sources.length > 0) {
            items = items.filter(item => this.filters.sources.includes(item.source));
        }

        // 按时间范围筛选
        if (this.filters.dateRange) {
            const { start, end } = this.filters.dateRange;
            if (start && end) {
                items = items.filter(item => {
                    const itemDate = new Date(item.createdAt);
                    return itemDate >= new Date(start) && itemDate <= new Date(end);
                });
            }
        }

        return items;
    }

    applyFilters() {
        // 从UI读取筛选条件
        const selectedTags = Array.from(document.querySelectorAll('#tagFilter input:checked')).map(cb => cb.value);
        const selectedSources = Array.from(document.querySelectorAll('#sourceFilter input:checked')).map(cb => cb.value);
        const startDate = document.getElementById('startDate').value;
        const endDate = document.getElementById('endDate').value;

        this.filters = {
            tags: selectedTags,
            sources: selectedSources,
            dateRange: (startDate && endDate) ? { start: startDate, end: endDate } : null
        };

        this.render();
        this.showToast('筛选已应用');
    }

    resetFilters() {
        document.querySelectorAll('#filterPanel input[type="checkbox"]').forEach(cb => cb.checked = false);
        document.getElementById('startDate').value = '';
        document.getElementById('endDate').value = '';
        
        this.filters = { tags: [], sources: [], dateRange: null };
        this.render();
    }

    // ==================== Obsidian导出 ====================

    async exportToObsidian(items = null, options = {}) {
        const exportItems = items || this.getFilteredItems();

        if (exportItems.length === 0) {
            this.showToast('没有可导出的灵感');
            return;
        }

        this.showToast(`正在处理 ${exportItems.length} 张图片...`, 0);

        const currentBoard = this.boards.find(b => b.id === this.currentBoardId) || { name: '全部灵感' };
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

        try {
            // 尝试将图片转为base64
            const processedItems = [];
            let successCount = 0;

            for (let i = 0; i < exportItems.length; i++) {
                const item = exportItems[i];
                try {
                    const dataUrl = await this.imageToBase64(item.dataUrl);
                    processedItems.push({ ...item, dataUrl });
                    successCount++;
                } catch (e) {
                    console.warn(`图片 ${i} 转换失败，使用原链接:`, e);
                    processedItems.push(item); // 转换失败就用原链接
                }

                // 更新提示
                if (i % 5 === 0 || i === exportItems.length - 1) {
                    this.showToast(`正在处理... ${i + 1}/${exportItems.length}`, 0);
                }
            }

            // 生成Markdown内容
            let markdown = this.generateObsidianMarkdown(processedItems, currentBoard, timestamp);

            // 创建下载
            await this.downloadObsidianExport(markdown, processedItems, `灵感收集站_${timestamp}`);

            this.showToast(`已导出 ${exportItems.length} 条灵感 (${successCount}张已嵌入)`);
        } catch (error) {
            console.error('导出失败:', error);
            this.showToast('导出失败，请重试');
        }
    }

    /**
     * 将图片URL转为base64
     */
    async imageToBase64(url) {
        // 如果已经是dataUrl，直接返回
        if (url.startsWith('data:')) {
            return url;
        }

        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous'; // 尝试跨域

            img.onload = () => {
                try {
                    const canvas = document.createElement('canvas');
                    canvas.width = img.naturalWidth || img.width;
                    canvas.height = img.naturalHeight || img.height;

                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0);

                    const dataUrl = canvas.toDataURL('image/png');
                    resolve(dataUrl);
                } catch (e) {
                    reject(e);
                }
            };

            img.onerror = () => {
                reject(new Error('图片加载失败'));
            };

            img.src = url;

            // 超时处理
            setTimeout(() => {
                reject(new Error('超时'));
            }, 10000);
        });
    }

    generateObsidianMarkdown(items, board, timestamp) {
        const now = new Date();
        const dateStr = now.toLocaleDateString('zh-CN');
        const timeStr = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });

        let md = `---\n`;
        md += `title: 灵感收集 - ${board.name}\n`;
        md += `date: ${now.toISOString()}\n`;
        md += `tags: [灵感收集, ${board.name}]\n`;
        md += `count: ${items.length}\n`;
        md += `---\n\n`;

        md += `# 💡 灵感收集站 - ${board.name}\n\n`;
        md += `| 项目 | 内容 |\n`;
        md += `|---|---|\n`;
        md += `| 📅 导出时间 | ${dateStr} ${timeStr} |\n`;
        md += `| 🖼️ 灵感数量 | ${items.length} 张 |\n`;
        md += `| 📂 来源看板 | ${board.name} |\n\n`;
        md += `---\n\n`;

        // 不分组，直接导出所有
        items.forEach((item, index) => {
            md += this.generateItemMarkdown(item, index + 1);
        });

        return md;
    }

    groupItemsBySource(items) {
        const grouped = {};
        items.forEach(item => {
            const source = item.source || '网页';
            if (!grouped[source]) {
                grouped[source] = [];
            }
            grouped[source].push(item);
        });
        return grouped;
    }

    generateItemMarkdown(item, index) {
        let md = `### 灵感 ${index}\n\n`;

        // 图片：如果是dataUrl就直接嵌入，否则用链接
        if (item.dataUrl.startsWith('data:')) {
            md += `![灵感${index}](${item.dataUrl})\n\n`;
        } else {
            md += `![灵感${index}](${item.dataUrl})\n\n`;
        }

        // 属性表格
        md += `| 属性 | 内容 |\n`;
        md += `|:---|:---|\n`;
        md += `| **来源** | ${item.source || '网页'} - [原网页](${item.sourceUrl || '#'}) |\n`;

        // 标签
        const tagNames = (item.tags || []).map(t => `#${t.name}`).join(' ');
        md += `| **标签** | ${tagNames || '无'} |\n`;

        // 备注
        md += `| **备注** | ${this.escapeHtml(item.note || '无')} |\n`;

        // 收集时间
        const dateStr = new Date(item.createdAt).toLocaleString('zh-CN');
        md += `| **收集时间** | ${dateStr} |\n`;

        // 所属看板
        const boardNames = (item.boardIds || []).map(boardId => {
            const board = this.boards.find(b => b.id === boardId);
            return board ? board.name : '';
        }).filter(Boolean).join(', ');
        md += `| **所属看板** | ${boardNames || '未分类'} |\n`;

        md += `\n---\n\n`;
        return md;
    }

    async downloadObsidianExport(markdown, items, folderName) {
        // 创建 ZIP 文件（简化版本，实际可以使用 JSZip 库）
        // 这里我们先导出单个 Markdown 文件
        
        const blob = new Blob([markdown], { type: 'text/markdown' });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = `${folderName}.md`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        
        URL.revokeObjectURL(url);
    }

    // ==================== UI 渲染 ====================

    render() {
        this.renderBoardSelector();
        this.renderFilterPanel();
        this.renderInspirationGrid();
        this.renderStats();
    }

    renderBoardSelector() {
        const select = document.getElementById('boardSelect');
        const currentValue = select.value || this.currentBoardId;
        
        select.innerHTML = '<option value="all">全部灵感</option>';
        
        this.boards.forEach(board => {
            if (board.id !== 'all') {
                const option = document.createElement('option');
                option.value = board.id;
                option.textContent = board.name;
                select.appendChild(option);
            }
        });

        select.value = currentValue;
    }

    renderFilterPanel() {
        // 渲染标签筛选
        const tagFilter = document.getElementById('tagFilter');
        tagFilter.innerHTML = '';

        const allTags = [...new Set(this.items.flatMap(item => item.tags || []).map(t => t.name))];
        allTags.forEach(tagName => {
            const label = document.createElement('label');
            label.className = 'tag-checkbox';
            label.innerHTML = `
                <input type="checkbox" value="${this.escapeHtml(tagName)}" ${this.filters.tags.includes(tagName) ? 'checked' : ''}>
                <span class="tag-pill">${this.escapeHtml(tagName)}</span>
            `;
            tagFilter.appendChild(label);
        });

        // 渲染来源筛选
        const sourceFilter = document.getElementById('sourceFilter');
        sourceFilter.innerHTML = '';

        const allSources = [...new Set(this.items.map(item => item.source || '网页'))];
        const commonSources = ['Pinterest', 'Behance', 'Dribbble', 'Unsplash', 'ArtStation', '网页'];

        // 先显示常用来源，再显示其他
        const sourcesToShow = [
            ...commonSources.filter(s => allSources.includes(s)),
            ...allSources.filter(s => !commonSources.includes(s))
        ];

        sourcesToShow.forEach(sourceName => {
            const label = document.createElement('label');
            label.innerHTML = `
                <input type="checkbox" value="${this.escapeHtml(sourceName)}" ${this.filters.sources.includes(sourceName) ? 'checked' : ''}>
                ${this.escapeHtml(sourceName)}
            `;
            sourceFilter.appendChild(label);
        });
    }

    renderInspirationGrid() {
        const grid = document.getElementById('masonryGrid');
        const emptyState = document.getElementById('emptyState');
        
        const items = this.getFilteredItems();

        if (items.length === 0) {
            grid.innerHTML = '';
            emptyState.classList.remove('hidden');
            return;
        }

        emptyState.classList.add('hidden');

        grid.innerHTML = items.map(item => this.createItemCard(item)).join('');

        // 绑定事件
        items.forEach(item => {
            const card = grid.querySelector(`[data-id="${item.id}"]`);
            if (card) {
                this.bindCardEvents(card, item);
            }
        });

        // 渲染选择状态
        if (this.isBatchMode) {
            this.renderSelection();
        }
    }

    createItemCard(item) {
        const isSelected = this.selection.has(item.id);
        const isFavorite = item.isFavorite === true;
        const boardNames = (item.boardIds || []).map(boardId => {
            const board = this.boards.find(b => b.id === boardId);
            return board ? board.name : '';
        }).filter(Boolean);

        return `
            <div class="inspiration-card ${isSelected ? 'selected' : ''}" data-id="${item.id}">
                ${this.isBatchMode ? `
                    <div class="selection-overlay">
                        <input type="checkbox" class="selection-checkbox" ${isSelected ? 'checked' : ''}>
                    </div>
                ` : ''}
                <div class="card-image">
                    <img src="${item.dataUrl}" alt="灵感图片" loading="lazy">
                    <div class="card-overlay">
                        <button class="overlay-btn favorite-btn" title="${isFavorite ? '取消收藏' : '收藏'}">${isFavorite ? '❤️' : '🤍'}</button>
                        <button class="overlay-btn view-btn" title="查看">👁</button>
                        <button class="overlay-btn edit-btn" title="编辑">✎</button>
                        <button class="overlay-btn delete-btn" title="删除">🗑</button>
                    </div>
                    ${isFavorite ? '<div class="favorite-badge">❤️</div>' : ''}
                </div>
                <div class="card-content">
                    ${item.note ? `<p class="card-note">${this.escapeHtml(item.note)}</p>` : ''}
                    <div class="card-meta">
                        <span class="card-source">${item.source || '网页'}</span>
                        <span class="card-date">${this.formatDate(item.createdAt)}</span>
                    </div>
                    ${item.tags?.length ? `
                        <div class="card-tags">
                            ${item.tags.slice(0, 3).map(tag => `
                                <span class="tag-pill small">${this.escapeHtml(tag.name)}</span>
                            `).join('')}
                            ${item.tags.length > 3 ? `<span class="tag-pill small">+${item.tags.length - 3}</span>` : ''}
                        </div>
                    ` : ''}
                    ${boardNames.length ? `
                        <div class="card-boards">
                            ${boardNames.map(name => `<span class="board-badge">${this.escapeHtml(name)}</span>`).join('')}
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }

    bindCardEvents(card, item) {
        // 批量模式下的选择
        if (this.isBatchMode) {
            card.addEventListener('click', (e) => {
                if (e.target.type !== 'checkbox') {
                    this.toggleSelection(item.id);
                }
            });

            const checkbox = card.querySelector('.selection-checkbox');
            if (checkbox) {
                checkbox.addEventListener('change', () => {
                    this.toggleSelection(item.id);
                });
            }
            return;
        }

        // 收藏按钮
        const favoriteBtn = card.querySelector('.favorite-btn');
        if (favoriteBtn) {
            favoriteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleFavorite(item.id);
            });
        }

        // 查看按钮
        const viewBtn = card.querySelector('.view-btn');
        if (viewBtn) {
            viewBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openItemDetail(item);
            });
        }

        // 编辑按钮
        const editBtn = card.querySelector('.edit-btn');
        if (editBtn) {
            editBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openItemEditor(item);
            });
        }

        // 删除按钮
        const deleteBtn = card.querySelector('.delete-btn');
        if (deleteBtn) {
            deleteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (confirm('确定要删除这条灵感吗？')) {
                    this.deleteItem(item.id);
                }
            });
        }

        // 点击卡片查看详情
        card.addEventListener('click', () => {
            this.openItemDetail(item);
        });
    }

    // ==================== 详情和编辑 ====================

    openItemDetail(item) {
        const isFavorite = item.isFavorite === true;

        // 创建临时模态框显示详情
        const modal = document.createElement('div');
        modal.className = 'modal detail-modal';
        modal.innerHTML = `
            <div class="modal-content detail-content">
                <button class="close-btn">&times;</button>
                <div class="detail-image">
                    <img src="${item.dataUrl}" alt="灵感图片">
                </div>
                <div class="detail-info">
                    <p class="detail-note">${this.escapeHtml(item.note || '暂无备注')}</p>
                    <div class="detail-meta">
                        <p><strong>收藏：</strong>${isFavorite ? '❤️ 已收藏' : '🤍 未收藏'}</p>
                        <p><strong>来源：</strong><a href="${item.sourceUrl}" target="_blank">${this.escapeHtml(item.source || '网页')}</a></p>
                        <p><strong>收集时间：</strong>${new Date(item.createdAt).toLocaleString('zh-CN')}</p>
                    </div>
                    ${item.tags?.length ? `
                        <div class="detail-tags">
                            <strong>标签：</strong>
                            ${item.tags.map(tag => `<span class="tag-pill">${this.escapeHtml(tag.name)}</span>`).join('')}
                        </div>
                    ` : ''}
                    <div class="detail-actions" style="margin-top: 16px;">
                        <button class="action-btn" id="detailFavoriteBtn">${isFavorite ? '💔 取消收藏' : '❤️ 收藏'}</button>
                        <button class="action-btn" id="detailEditBtn">✎ 编辑</button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        modal.querySelector('.close-btn').addEventListener('click', () => {
            modal.remove();
        });

        modal.addEventListener('click', (e) => {
            if (e.target === modal) modal.remove();
        });

        // 收藏按钮
        modal.querySelector('#detailFavoriteBtn').addEventListener('click', async () => {
            await this.toggleFavorite(item.id);
            modal.remove();
        });

        // 编辑按钮
        modal.querySelector('#detailEditBtn').addEventListener('click', () => {
            modal.remove();
            this.openItemEditor(item);
        });
    }

    openItemEditor(item) {
        const modal = document.createElement('div');
        modal.className = 'modal edit-modal';
        
        const allTags = [...new Set(this.items.flatMap(i => i.tags || []).map(t => t.name))];
        
        modal.innerHTML = `
            <div class="modal-content edit-content">
                <h3>编辑灵感</h3>
                <div class="edit-preview">
                    <img src="${item.dataUrl}" alt="预览">
                </div>
                <div class="edit-form">
                    <div class="form-group">
                        <label>备注</label>
                        <textarea id="editNote" rows="3">${this.escapeHtml(item.note || '')}</textarea>
                    </div>
                    <div class="form-group">
                        <label>标签</label>
                        <div class="tag-selector">
                            ${allTags.map(tag => `
                                <label class="tag-checkbox">
                                    <input type="checkbox" value="${tag}" ${(item.tags || []).some(t => t.name === tag) ? 'checked' : ''}>
                                    <span class="tag-pill">${tag}</span>
                                </label>
                            `).join('')}
                        </div>
                        <input type="text" id="newTagInput" placeholder="添加新标签（回车确认）">
                    </div>
                    <div class="form-group">
                        <label>所属看板</label>
                        <div class="board-selector-edit">
                            ${this.boards.filter(b => !b.isDefault).map(board => `
                                <label class="board-checkbox">
                                    <input type="checkbox" value="${board.id}" ${(item.boardIds || []).includes(board.id) ? 'checked' : ''}>
                                    <span class="board-pill">${board.name}</span>
                                </label>
                            `).join('')}
                        </div>
                    </div>
                </div>
                <div class="modal-actions">
                    <button id="cancelEditBtn" class="secondary-btn">取消</button>
                    <button id="saveEditBtn" class="primary-btn">保存</button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        // 事件绑定
        modal.querySelector('#cancelEditBtn').addEventListener('click', () => {
            modal.remove();
        });

        modal.querySelector('#saveEditBtn').addEventListener('click', async () => {
            const note = modal.querySelector('#editNote').value;
            const selectedTags = Array.from(modal.querySelectorAll('.tag-selector input:checked')).map(cb => cb.value);
            const selectedBoards = Array.from(modal.querySelectorAll('.board-selector-edit input:checked')).map(cb => cb.value);
            
            // 构建标签对象
            const tags = selectedTags.map(tagName => {
                const existingTag = this.tags.find(t => t.name === tagName);
                return {
                    id: existingTag?.id || `tag_${Date.now()}_${Math.random()}`,
                    name: tagName,
                    type: existingTag?.type || 'custom'
                };
            });

            await this.updateItem(item.id, {
                note,
                tags,
                boardIds: selectedBoards
            });

            modal.remove();
            this.showToast('保存成功');
        });

        // 新标签输入
        const newTagInput = modal.querySelector('#newTagInput');
        newTagInput.addEventListener('keypress', async (e) => {
            if (e.key === 'Enter' && newTagInput.value.trim()) {
                const tagName = newTagInput.value.trim();
                await this.createTag(tagName);
                
                // 添加新标签到选择区
                const tagSelector = modal.querySelector('.tag-selector');
                const label = document.createElement('label');
                label.className = 'tag-checkbox';
                label.innerHTML = `
                    <input type="checkbox" value="${tagName}" checked>
                    <span class="tag-pill">${tagName}</span>
                `;
                tagSelector.appendChild(label);
                
                newTagInput.value = '';
            }
        });
    }

    // ==================== 事件监听 ====================

    setupEventListeners() {
        // 看板选择
        document.getElementById('boardSelect').addEventListener('change', (e) => {
            this.switchBoard(e.target.value);
        });

        // 新建看板
        document.getElementById('newBoardBtn').addEventListener('click', () => {
            this.openBoardModal();
        });

        // 编辑看板
        document.getElementById('editBoardBtn').addEventListener('click', () => {
            const boardId = document.getElementById('boardSelect').value;
            if (boardId === 'all') {
                this.showToast('默认看板不能编辑');
                return;
            }
            const board = this.boards.find(b => b.id === boardId);
            if (board) {
                this.openBoardModal(board);
            }
        });

        // 筛选器
        document.getElementById('filterToggleBtn').addEventListener('click', () => {
            const panel = document.getElementById('filterPanel');
            panel.classList.toggle('collapsed');
            document.getElementById('filterToggleBtn').textContent = 
                panel.classList.contains('collapsed') ? '筛选 ▼' : '筛选 ▲';
        });

        document.getElementById('applyFilterBtn').addEventListener('click', () => {
            this.applyFilters();
        });

        document.getElementById('resetFilterBtn').addEventListener('click', () => {
            this.resetFilters();
        });

        // 批量操作
        document.getElementById('batchModeBtn').addEventListener('click', () => {
            if (this.isBatchMode) {
                this.exitBatchMode();
            } else {
                this.enterBatchMode();
            }
        });

        document.getElementById('exitBatchBtn').addEventListener('click', () => {
            this.exitBatchMode();
        });

        document.getElementById('selectAllBtn').addEventListener('click', () => {
            this.selectAll();
        });

        document.getElementById('clearSelectionBtn').addEventListener('click', () => {
            this.clearSelection();
        });

        document.getElementById('batchMoveBtn').addEventListener('click', () => {
            this.openMoveBoardModal();
        });

        document.getElementById('batchTagBtn').addEventListener('click', () => {
            this.openBatchTagModal('add');
        });

        document.getElementById('batchRemoveTagBtn').addEventListener('click', () => {
            this.openBatchTagModal('remove');
        });

        document.getElementById('batchExportBtn').addEventListener('click', () => {
            const selectedItems = this.items.filter(item => this.selection.has(item.id));
            this.exportToObsidian(selectedItems);
            this.exitBatchMode();
        });

        document.getElementById('batchDeleteBtn').addEventListener('click', () => {
            this.batchDelete();
        });

        // Obsidian 导出
        document.getElementById('obsidianExportBtn').addEventListener('click', () => {
            this.exportToObsidian();
        });

        // 模态框关闭
        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    modal.classList.add('hidden');
                }
            });
        });

        // 监听 storage 变化
        chrome.storage.onChanged.addListener((changes, namespace) => {
            if (namespace === 'local') {
                if (changes[StorageKeys.ITEMS]) {
                    this.items = changes[StorageKeys.ITEMS].newValue || [];
                    this.render();
                }
                if (changes[StorageKeys.BOARDS]) {
                    this.boards = changes[StorageKeys.BOARDS].newValue || DEFAULT_BOARDS;
                    this.renderBoardSelector();
                }
            }
        });
    }

    // ==================== 模态框 ====================

    openBoardModal(board = null) {
        const modal = document.getElementById('boardModal');
        const isEdit = !!board;
        
        document.getElementById('boardModalTitle').textContent = isEdit ? '编辑看板' : '新建看板';
        document.getElementById('boardNameInput').value = board?.name || '';
        document.getElementById('boardDescInput').value = board?.description || '';
        
        modal.classList.remove('hidden');

        // 保存按钮事件
        const saveBtn = document.getElementById('saveBoardBtn');
        const newSaveBtn = saveBtn.cloneNode(true);
        saveBtn.parentNode.replaceChild(newSaveBtn, saveBtn);
        
        newSaveBtn.addEventListener('click', async () => {
            const name = document.getElementById('boardNameInput').value.trim();
            const description = document.getElementById('boardDescInput').value.trim();

            if (!name) {
                this.showToast('请输入看板名称');
                return;
            }

            try {
                if (isEdit) {
                    await this.updateBoard(board.id, { name, description });
                    this.showToast('看板已更新');
                } else {
                    const newBoard = await this.createBoard(name, description);
                    this.showToast('看板已创建');
                    this.switchBoard(newBoard.id);
                }
                modal.classList.add('hidden');
            } catch (error) {
                this.showToast(error.message || '操作失败');
            }
        });

        // 取消按钮
        const cancelBtn = document.getElementById('cancelBoardBtn');
        const newCancelBtn = cancelBtn.cloneNode(true);
        cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);
        
        newCancelBtn.addEventListener('click', () => {
            modal.classList.add('hidden');
        });
    }

    openMoveBoardModal() {
        const modal = document.getElementById('moveBoardModal');
        const list = document.getElementById('moveBoardList');

        list.innerHTML = this.boards
            .filter(b => !b.isDefault && b.id !== 'all')
            .map(board => `
                <label class="board-radio">
                    <input type="radio" name="targetBoard" value="${board.id}">
                    <span class="board-name">${board.name}</span>
                </label>
            `).join('');

        modal.classList.remove('hidden');

        // 确认移动
        const confirmBtn = document.getElementById('confirmMoveBtn');
        const newConfirmBtn = confirmBtn.cloneNode(true);
        confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);
        
        newConfirmBtn.addEventListener('click', async () => {
            const selected = document.querySelector('input[name="targetBoard"]:checked');
            if (!selected) {
                this.showToast('请选择目标看板');
                return;
            }
            
            await this.batchMoveToBoard(selected.value);
            modal.classList.add('hidden');
        });

        // 取消
        const cancelBtn = document.getElementById('cancelMoveBtn');
        const newCancelBtn = cancelBtn.cloneNode(true);
        cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);
        
        newCancelBtn.addEventListener('click', () => {
            modal.classList.add('hidden');
        });
    }

    openBatchTagModal(mode) {
        const modal = document.createElement('div');
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-content">
                <h3>${mode === 'add' ? '添加标签' : '移除标签'}</h3>
                <div class="tag-select-list">
                    ${this.tags.filter(t => t.type === 'custom' || mode === 'remove').map(tag => `
                        <label class="tag-select-item">
                            <input type="${mode === 'add' ? 'checkbox' : 'radio'}" name="tagSelect" value="${tag.name}">
                            <span class="tag-pill">${tag.name}</span>
                        </label>
                    `).join('')}
                </div>
                ${mode === 'add' ? `
                    <div class="new-tag-input">
                        <input type="text" id="batchNewTag" placeholder="输入新标签">
                        <button id="addNewTagBtn" class="icon-btn">+</button>
                    </div>
                ` : ''}
                <div class="modal-actions">
                    <button class="secondary-btn cancel-btn">取消</button>
                    <button class="primary-btn confirm-btn">确认</button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        // 新标签输入
        if (mode === 'add') {
            const newTagInput = modal.querySelector('#batchNewTag');
            const addBtn = modal.querySelector('#addNewTagBtn');
            
            const addNewTag = () => {
                const tagName = newTagInput.value.trim();
                if (!tagName) return;
                
                const tagList = modal.querySelector('.tag-select-list');
                const label = document.createElement('label');
                label.className = 'tag-select-item';
                label.innerHTML = `
                    <input type="checkbox" name="tagSelect" value="${tagName}" checked>
                    <span class="tag-pill">${tagName}</span>
                `;
                tagList.appendChild(label);
                newTagInput.value = '';
            };
            
            addBtn.addEventListener('click', addNewTag);
            newTagInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') addNewTag();
            });
        }

        // 取消
        modal.querySelector('.cancel-btn').addEventListener('click', () => {
            modal.remove();
        });

        // 确认
        modal.querySelector('.confirm-btn').addEventListener('click', async () => {
            const selected = Array.from(modal.querySelectorAll('input[name="tagSelect"]:checked')).map(cb => cb.value);
            
            if (selected.length === 0) {
                this.showToast('请至少选择一个标签');
                return;
            }

            if (mode === 'add') {
                for (const tagName of selected) {
                    await this.batchAddTag(tagName);
                }
            } else {
                for (const tagName of selected) {
                    await this.batchRemoveTag(tagName);
                }
            }

            modal.remove();
        });

        // 点击背景关闭
        modal.addEventListener('click', (e) => {
            if (e.target === modal) modal.remove();
        });
    }

    // ==================== 工具方法 ====================

    renderStats() {
        const total = this.items.length;
        const filtered = this.getFilteredItems().length;
        
        document.getElementById('totalCount').textContent = 
            this.currentBoardId === 'all' && !this.hasActiveFilters()
                ? `共 ${total} 条灵感`
                : `显示 ${filtered} / ${total} 条`;
    }

    hasActiveFilters() {
        return this.filters.tags.length > 0 || 
               this.filters.sources.length > 0 || 
               this.filters.dateRange !== null;
    }

    showToast(message, duration = 2000) {
        const toast = document.getElementById('toast');
        document.getElementById('toastMessage').textContent = message;
        toast.classList.remove('hidden');
        
        setTimeout(() => {
            toast.classList.add('hidden');
        }, duration);
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    formatDate(dateString) {
        const date = new Date(dateString);
        const now = new Date();
        const diff = now - date;
        
        const minutes = Math.floor(diff / 60000);
        const hours = Math.floor(diff / 3600000);
        const days = Math.floor(diff / 86400000);
        
        if (minutes < 1) return '刚刚';
        if (minutes < 60) return `${minutes}分钟前`;
        if (hours < 24) return `${hours}小时前`;
        if (days < 7) return `${days}天前`;
        
        return date.toLocaleDateString('zh-CN');
    }
}

// ==================== 初始化 ====================

let dataManager;

document.addEventListener('DOMContentLoaded', async () => {
    dataManager = new DataManager();
    await dataManager.init();
});

// 暴露给全局，供其他脚本使用
window.InspirationDataManager = DataManager;
