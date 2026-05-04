
# 快速设置指南

## 1. 下载 JSZip 库

请访问以下链接下载 JSZip：
https://unpkg.com/jszip@3.10.1/dist/jszip.min.js

下载完成后，在项目目录下创建 `lib` 文件夹，然后把下载的 `jszip.min.js` 放进去：

```
灵感收集站/
└── lib/
    └── jszip.min.js   &lt;-- 放在这里
```

## 2. 创建图标

你可以使用以下任一方法：

### 方法 A：使用在线工具
1. 访问 [https://www.favicon-generator.org/](https://www.favicon-generator.org/) 或类似网站
2. 上传一张你喜欢的图片（星星、灵感、收集箱等主题都可以）
3. 生成 16x16、48x48、128x128 三种尺寸的 png 图片
4. 重命名并放入 `icons` 文件夹

### 方法 B：使用简单的占位图标
创建三个纯色的 png 图片即可，或者使用任何图片编辑工具。

### 方法 C：暂时跳过（用于测试）
你也可以先使用任意图片重命名放进去，后续再替换。

最终的 `icons` 文件夹应该是：
```
灵感收集站/
└── icons/
    ├── 16.png
    ├── 48.png
    └── 128.png
```

## 3. 加载到浏览器

1. 打开 Chrome/Edge 浏览器
2. 地址栏输入 `chrome://extensions/`（Edge 是 `edge://extensions/`）
3. 打开右上角的「开发者模式」开关
4. 点击「加载已解压的扩展程序」按钮
5. 选择本项目文件夹
6. 完成！✅

## 4. 开始使用

1. 访问 Pinterest/Behance/Dribbble 等网站
2. 点击浏览器工具栏的插件按钮打开侧边栏
3. 拖拽图片到侧边栏即可收藏！

---

提示：如果不想手动下载 JSZip，也可以修改 `sidebar.html`，使用 CDN 链接：
```html
&lt;script src="https://unpkg.com/jszip@3.10.1/dist/jszip.min.js"&gt;&lt;/script&gt;
```
