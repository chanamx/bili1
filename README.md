# B站收藏夹导出工具 - 桌面版

这是一个基于Electron的B站收藏夹导出工具桌面版，支持导出、查看、分割和合并B站收藏夹数据。

## 功能特点

- **数据导出**：从B站API获取收藏夹和合集数据，支持处理失效视频
- **数据分割**：将大型收藏夹数据平均分为任意份，防止单个文件过大
- **数据合并**：将分割后的多个文件合并为一个完整文件
- **数据查看**：本地查看导出的收藏夹数据，支持搜索、排序和分页
- **主题切换**：支持亮色/暗色主题
- **本地运行**：无需浏览器插件，独立运行

## 系统要求

- Windows 10 或更高版本
- Node.js 16.0 或更高版本

## 安装与运行

1. 克隆或下载项目代码
2. 在项目根目录运行以下命令安装依赖：

```bash
npm install
```

3. 启动应用：

```bash
npm start
```

## 打包为可执行文件

1. 安装打包依赖：

```bash
npm install --save-dev electron-builder
```

2. 在package.json中添加打包配置：

```json
"build": {
  "appId": "com.bilibili.favorites-exporter",
  "productName": "B站收藏夹导出工具",
  "directories": {
    "output": "dist"
  },
  "win": {
    "target": "nsis",
    "icon": "assets/icon.ico"
  },
  "nsis": {
    "oneClick": false,
    "allowToChangeInstallationDirectory": true
  }
}
```

3. 执行打包命令：

```bash
npm run build
```

打包完成后，可执行文件将位于`dist`目录中。

## 使用指南

### 导出数据

1. 点击主界面的"导出收藏夹"按钮
2. 输入B站UID
3. 选择要导出的收藏夹和合集
4. 配置导出设置：
   - 请求间隔时间：控制API请求频率
   - 处理失效视频：尝试从Biliplus获取失效视频信息
   - 分割大型收藏夹：将数据平均分为指定份数
5. 点击"开始导出"

### 查看数据

1. 点击主界面的"查看数据"按钮
2. 拖放或选择JSON文件
3. 如果是分割后的多个文件，会自动合并
4. 在左侧选择收藏夹或合集
5. 在右侧查看视频列表，支持搜索和排序

### 分割数据

1. 点击主界面的"分割数据"按钮
2. 选择要分割的JSON文件
3. 配置分割设置：
   - 分割方式：按数量或按文件大小
   - 分割目标：收藏夹、合集或两者
   - 输出设置：文件名前缀
4. 点击"开始分割"

### 合并数据

1. 点击主界面的"合并数据"按钮
2. 选择要合并的多个JSON文件
3. 配置合并设置：
   - 合并选项：收藏夹、合集
   - 去除重复项：避免数据重复
   - 输出设置：文件名前缀
4. 点击"开始合并"

## 技术架构

- **前端框架**：HTML5 + CSS3 + JavaScript
- **桌面框架**：Electron
- **API接口**：B站API + Biliplus API
- **数据格式**：JSON

## 注意事项

1. 请遵守B站API使用规则，不要过于频繁地请求
2. 处理失效视频功能依赖于Biliplus，可能不稳定
3. 分割和合并功能会保留原始数据结构，但会更新元数据

## 开发说明

### 项目结构

```
bilibili-favorites-exporter-desktop/
├── main.js                 # 主进程文件
├── index.html              # 主界面
├── export.html             # 导出界面
├── display.html            # 查看界面
├── split.html              # 分割界面
├── merge.html              # 合并界面
├── css/                    # 样式文件
│   ├── style.css
│   ├── export.css
│   ├── display.css
│   ├── split.css
│   └── merge.css
├── js/                     # JavaScript文件
│   ├── export.js
│   ├── display.js
│   ├── split.js
│   └── merge.js
├── package.json            # 项目配置
└── README.md               # 说明文档
```

### 主要模块

- **main.js**：Electron主进程，管理窗口和系统交互
- **export.js**：导出功能模块，处理API请求和数据导出
- **display.js**：查看功能模块，处理数据展示和交互
- **split.js**：分割功能模块，处理数据分割
- **merge.js**：合并功能模块，处理数据合并

## 许可证

MIT License

## 更新日志

### v1.0.0
- 初始版本
- 支持收藏夹导出、查看、分割和合并
- 支持亮色/暗色主题
- 支持本地运行