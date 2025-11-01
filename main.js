const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs-extra');
const axios = require('axios');
const { URL } = require('url');

// 保持对窗口对象的全局引用，如果不这样做，当JavaScript对象被垃圾回收时，窗口将自动关闭
let mainWindow;
let exportWindow;
let loginWindow;

function createWindow() {
  // 创建浏览器窗口
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false
    },
    icon: path.join(__dirname, 'assets/icon.png')
  });
  
  // 添加F12快捷键支持开发者工具
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12' && !input.control && !input.shift && !input.alt && !input.meta) {
      event.preventDefault();
      mainWindow.webContents.toggleDevTools();
    }
  });

  // 加载应用的index.html
  mainWindow.loadFile('index.html');

  // 打开开发者工具
  // mainWindow.webContents.openDevTools();

  // 当窗口关闭时发出
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // 创建菜单
  createMenu();
}

function createMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        {
          label: '导出收藏夹',
          click: () => {
            createExportWindow();
          }
        },
        {
          label: '查看收藏夹',
          click: () => {
            createDisplayWindow();
          }
        },
        {
          label: 'B站收藏夹页面',
          click: () => {
            createBilibiliFavoritesWindow();
          }
        },
        { type: 'separator' },
        {
          label: '退出',
          click: () => {
            app.quit();
          }
        }
      ]
    },
    {
      label: '工具',
      submenu: [
        {
          label: '刷新登录状态',
          click: () => {
            refreshLoginStatus();
          }
        },
        {
          label: '读取收藏夹信息',
          click: () => {
            readFavoritesInfo();
          }
        },
        {
          label: '分割导出文件',
          click: () => {
            createSplitWindow();
          }
        },
        {
          label: '合并导出文件',
          click: () => {
            createMergeWindow();
          }
        }
      ]
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '关于',
              message: 'B站收藏夹导出工具 - 桌面版',
              detail: '版本: 1.0.0\n\n一个简单易用的桌面应用，用于导出并查看B站收藏夹内容。'
            });
          }
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createLoginWindow() {
  if (loginWindow) {
    loginWindow.focus();
    return;
  }

  loginWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      webviewTag: true
    }
  });
  
  // 添加F12快捷键支持开发者工具
  loginWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12' && !input.control && !input.shift && !input.alt && !input.meta) {
      event.preventDefault();
      loginWindow.webContents.toggleDevTools();
    }
  });

  // 直接打开B站登录页面，而不是自定义的登录工具界面
  loginWindow.loadURL('https://passport.bilibili.com/login');

  // 监听页面加载完成事件，注入导出按钮
  loginWindow.webContents.on('did-finish-load', () => {
    injectExportButton(loginWindow);
  });

  loginWindow.on('closed', () => {
    // 通知导出窗口登录窗口已关闭
    if (exportWindow && !exportWindow.isDestroyed()) {
      exportWindow.webContents.send('login-window-closed');
    }
    loginWindow = null;
  });
}

// 创建B站收藏夹页面窗口
function createBilibiliFavoritesWindow() {
  let bilibiliWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
      allowRunningInsecureContent: true
    },
    title: 'B站收藏夹 - 导出工具'
  });
  
  // 添加F12快捷键支持开发者工具
  bilibiliWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12' && !input.control && !input.shift && !input.alt && !input.meta) {
      event.preventDefault();
      bilibiliWindow.webContents.toggleDevTools();
    }
  });

  // 加载B站收藏夹页面 - 使用更智能的URL策略
  // 参考搜索结果：正确的URL格式是 https://space.bilibili.com/UID/favlist
  // 先加载B站个人空间页面，用户登录后会重定向到正确的收藏夹页面
  bilibiliWindow.loadURL('https://space.bilibili.com');

  // 监听页面加载完成事件，注入导出功能和URL检测
  bilibiliWindow.webContents.on('did-finish-load', () => {
    injectFavoritesExportFunction(bilibiliWindow);
    checkAndRedirectToFavorites(bilibiliWindow);
  });

  // 监听页面导航事件，确保每次页面加载都注入功能
  bilibiliWindow.webContents.on('did-navigate', () => {
    setTimeout(() => {
      injectFavoritesExportFunction(bilibiliWindow);
      checkAndRedirectToFavorites(bilibiliWindow);
    }, 1000);
  });

  bilibiliWindow.on('closed', () => {
    bilibiliWindow = null;
  });
}

// 检查并重定向到收藏夹页面
function checkAndRedirectToFavorites(bilibiliWindow) {
  const redirectScript = `
    // 检查当前URL，如果不是收藏夹页面且已登录，则重定向
    const currentUrl = window.location.href;
    
    // 如果当前是个人空间首页且已登录，重定向到收藏夹
    if (currentUrl.includes('space.bilibili.com') && 
        !currentUrl.includes('/favlist') &&
        document.querySelector('.header-avatar')) {
      
      // 获取用户UID
      const uidMatch = currentUrl.match(/space\.bilibili\.com\/(\d+)/);
      const uid = uidMatch ? uidMatch[1] : null;
      
      if (uid) {
        // 重定向到收藏夹页面
        window.location.href = \`https://space.bilibili.com/\${uid}/favlist\`;
      }
    }
    
    // 如果当前是404页面，提供手动输入UID的功能
    if (document.title.includes('404') || document.body.textContent.includes('Not Found')) {
      const uid = prompt('检测到页面不存在，请输入您的B站UID（数字ID）:', '');
      if (uid && /^\d+$/.test(uid)) {
        window.location.href = \`https://space.bilibili.com/\${uid}/favlist\`;
      }
    }
  `;
  
  bilibiliWindow.webContents.executeJavaScript(redirectScript).catch(console.error);
}

// 注入收藏夹导出功能到B站页面
function injectFavoritesExportFunction(bilibiliWindow) {
  const exportScript = `
    // 创建导出按钮样式
    const style = document.createElement('style');
    style.textContent = \`
      .bilibili-favorites-exporter {
        position: fixed;
        top: 100px;
        right: 20px;
        z-index: 10000;
        background: #fb7299;
        color: white;
        padding: 10px 16px;
        border-radius: 20px;
        font-size: 14px;
        cursor: pointer;
        box-shadow: 0 4px 12px rgba(251, 114, 153, 0.4);
        border: none;
        font-family: inherit;
        transition: all 0.3s ease;
      }
      
      .bilibili-favorites-exporter:hover {
        background: #fc8bab;
        transform: translateY(-2px);
        box-shadow: 0 6px 16px rgba(251, 114, 153, 0.5);
      }
      
      .bilibili-favorites-exporter:disabled {
        background: #ccc;
        cursor: not-allowed;
        transform: none;
        box-shadow: none;
      }
      
      .bilibili-favorites-exporter.loading {
        background: #ff9500;
      }
    \`;
    document.head.appendChild(style);
    
    // 创建导出按钮
    let exportBtn = document.createElement('button');
    exportBtn.className = 'bilibili-favorites-exporter';
    exportBtn.textContent = '导出收藏夹';
    exportBtn.onclick = exportFavoritesData;
    
    // 如果按钮不存在，则添加到页面
    if (!document.querySelector('.bilibili-favorites-exporter')) {
      document.body.appendChild(exportBtn);
    }
    
    // 导出收藏夹数据函数
    function exportFavoritesData() {
      const btn = document.querySelector('.bilibili-favorites-exporter');
      btn.textContent = '正在导出...';
      btn.disabled = true;
      btn.classList.add('loading');
      
      try {
        // 获取收藏夹数据
        const favoritesData = getFavoritesData();
        
        // 发送数据到Electron主进程
        if (window.require && window.require('electron')) {
          const { ipcRenderer } = window.require('electron');
          ipcRenderer.send('favorites-data-exported', favoritesData);
        } else {
          // 如果无法使用IPC，则直接下载JSON文件
          downloadFavoritesData(favoritesData);
        }
        
        btn.textContent = '导出成功!';
        setTimeout(() => {
          btn.textContent = '导出收藏夹';
          btn.disabled = false;
          btn.classList.remove('loading');
        }, 2000);
        
      } catch (error) {
        console.error('导出失败:', error);
        btn.textContent = '导出失败';
        setTimeout(() => {
          btn.textContent = '导出收藏夹';
          btn.disabled = false;
          btn.classList.remove('loading');
        }, 2000);
      }
    }
    
    // 获取收藏夹数据
    function getFavoritesData() {
      const favorites = [];
      
      // 获取收藏夹列表
      const favoriteLists = document.querySelectorAll('.fav-list, .fav-folders, .favorite-list');
      
      favoriteLists.forEach((list, index) => {
        const items = list.querySelectorAll('.fav-item, .video-item, .bili-video-card');
        const listData = {
          id: index,
          title: list.querySelector('.title, .name')?.textContent || \`收藏夹\${index + 1}\`,
          items: []
        };
        
        items.forEach((item, itemIndex) => {
          const titleElem = item.querySelector('.title, .video-title, .bili-video-card__info--tit');
          const linkElem = item.querySelector('a[href*=\"video\"]');
          const authorElem = item.querySelector('.up-name, .author, .bili-video-card__info--author');
          
          if (titleElem && linkElem) {
            listData.items.push({
              id: itemIndex,
              title: titleElem.textContent.trim(),
              url: linkElem.href,
              author: authorElem?.textContent?.trim() || '未知作者',
              timestamp: new Date().toISOString()
            });
          }
        });
        
        if (listData.items.length > 0) {
          favorites.push(listData);
        }
      });
      
      // 如果没有找到标准结构，尝试使用控制台脚本方法
      if (favorites.length === 0) {
        try {
          // 使用控制台脚本方法获取数据
          const result = getFavoritesByConsoleScript();
          if (result && result.length > 0) {
            favorites.push({
              id: 0,
              title: '我的收藏夹',
              items: result
            });
          }
        } catch (e) {
          console.warn('控制台脚本方法失败:', e);
        }
      }
      
      return {
        exportTime: new Date().toISOString(),
        source: 'B站收藏夹页面',
        favorites: favorites
      };
    }
    
    // 使用控制台脚本方法获取收藏夹数据
    function getFavoritesByConsoleScript() {
      const items = [];
      
      // 基于原项目参考的可靠选择器 - 双重验证
      // 参考：https://blog.csdn.net/weixin_30426879/article/details/101262778
      const selectors = [
        '.fav-video-list > li > a.title',        // 原项目使用的选择器
        '.fav-video-list a.title',               // 简化版本
        '.video-list .video-item a[href*="video"]',
        '.bili-video-card a[href*="video"]',
        '#app .fav-list-main .items a',          // 新版B站选择器
        'a[href*="/video/"]',                   // 通用视频链接选择器
        '.fav-item a.title',                      // 收藏项标题链接
        '.video-title a'                          // 视频标题链接
      ];
      
      for (const selector of selectors) {
        const elements = document.querySelectorAll(selector);
        if (elements.length > 0) {
          console.log('找到 ' + elements.length + ' 个视频元素，使用选择器: ' + selector);
          
          elements.forEach((elem, index) => {
            try {
              const title = elem.textContent.trim();
              let url = elem.href;
              
              // 确保URL格式正确
              if (url && !url.startsWith('http')) {
                url = 'https:' + url;
              }
              
              // 获取作者信息
              let author = '未知作者';
              const authorElem = elem.closest('li, .video-item, .bili-video-card')?.querySelector('.up-name, .author, .bili-video-card__info--author');
              if (authorElem) {
                author = authorElem.textContent.trim();
              }
              
              if (title && url && url.includes('/video/')) {
                items.push({
                  id: index,
                  title: title,
                  url: url,
                  author: author,
                  timestamp: new Date().toISOString()
                });
              }
            } catch (e) {
              console.warn('处理视频元素时出错:', e);
            }
          });
          break;
        }
      }
      
      // 如果标准方法失败，使用原项目的控制台脚本方法
      if (items.length === 0) {
        try {
          const result = getFavoritesByOriginalScript();
          if (result && result.length > 0) {
            return result;
          }
        } catch (e) {
          console.warn('原项目脚本方法失败:', e);
        }
      }
      
      return items;
    }
    
    // 基于原项目参考的控制台脚本方法
    // 参考：https://blog.csdn.net/weixin_30426879/article/details/101262778
    function getFavoritesByOriginalScript() {
      const items = [];
      
      try {
        // 原项目的核心逻辑：获取.fav-video-list下的所有视频
        const videoElements = document.querySelectorAll('.fav-video-list > li > a.title');
        
        if (videoElements.length > 0) {
          console.log('使用原项目方法找到 ' + videoElements.length + ' 个视频');
          
          videoElements.forEach((elem, index) => {
            const title = elem.textContent.trim();
            let url = elem.href;
            
            // 确保URL格式正确
            if (url && !url.startsWith('http')) {
              url = 'https:' + url;
            }
            
            // 获取作者信息
            let author = '未知作者';
            const listItem = elem.closest('li');
            if (listItem) {
              const authorElem = listItem.querySelector('.up-name, .author');
              if (authorElem) {
                author = authorElem.textContent.trim();
              }
            }
            
            if (title && url && url.includes('/video/')) {
              items.push({
                id: index,
                title: title,
                url: url,
                author: author,
                timestamp: new Date().toISOString()
              });
            }
          });
        }
        
        // 如果原项目方法没找到，尝试新版B站的选择器
        if (items.length === 0) {
          const newVersionElements = document.querySelectorAll('#app .fav-list-main .items a');
          if (newVersionElements.length > 0) {
            console.log('使用新版B站选择器找到 ' + newVersionElements.length + ' 个元素');
            
            newVersionElements.forEach((elem, index) => {
              const title = elem.textContent.trim();
              let url = elem.href;
              
              if (url && !url.startsWith('http')) {
                url = 'https:' + url;
              }
              
              if (title && url && url.includes('/video/')) {
                items.push({
                  id: index,
                  title: title,
                  url: url,
                  author: '未知作者',
                  timestamp: new Date().toISOString()
                });
              }
            });
          }
        }
        
      } catch (error) {
        console.error('原项目脚本执行失败:', error);
      }
      
      return items;
    }
    
    // 下载收藏夹数据
    function downloadFavoritesData(data) {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = \`bilibili-favorites-\${new Date().toISOString().split('T')[0]}.json\`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  `;
  
  // 执行注入脚本
  bilibiliWindow.webContents.executeJavaScript(exportScript).catch(err => {
    console.error('注入脚本失败:', err);
  });
}

// 注入导出按钮到B站页面
function injectExportButton(bilibiliWindow) {
  const css = `
    .bilibili-exporter-btn {
      position: fixed;
      right: 20px;
      bottom: 20px;
      cursor: pointer;
      background: #fb7299;
      color: white !important;
      padding: 12px 24px;
      border-radius: 24px;
      box-shadow: 0 4px 12px rgba(251, 114, 153, 0.4);
      z-index: 999;
      font-size: 14px;
      transition: all 0.3s ease;
      border: none;
      font-family: inherit;
    }
    
    .bilibili-exporter-btn:hover {
      background: #fc8bab;
      transform: translateY(-2px);
      box-shadow: 0 6px 16px rgba(251, 114, 153, 0.5);
    }
    
    .bilibili-exporter-btn:disabled {
      background: #ccc;
      cursor: not-allowed;
      transform: none;
      box-shadow: none;
    }
  `;
  
  const js = `
    // 检查是否在收藏夹页面
    function isFavlistPage() {
      return window.location.pathname.match(/^\/\d+\/favlist/);
    }
    
    // 获取当前UID
    function getCurrentUID() {
      const match = window.location.pathname.match(/^\/(\d+)\/favlist/);
      return match ? match[1] : null;
    }
    
    // 获取当前收藏夹ID
    function getCurrentFid() {
      const urlParams = new URLSearchParams(window.location.search);
      return urlParams.get('fid');
    }
    
    // 检查登录状态
    function isLoggedIn() {
      // 检查多种可能的登录状态元素
      const loginSelectors = [
        '.header-avatar-wrap',
        '.nav-user-info',
        '.user-con',
        '.user-info-face',
        '.avatar-wrapper',
        '.user-info',
        '.user-face',
        '.header-avatar-wrap--link',
        '.header-avatar',
        '.user-avatar'
      ];
      
      for (const selector of loginSelectors) {
        if (document.querySelector(selector)) {
          return true;
        }
      }
      
      // 检查是否存在登录按钮
      const loginButton = document.querySelector('.unlogin, .login-btn, .header-login-btn');
      
      // 检查URL是否包含登录页面
      const isLoginPage = window.location.href.includes('passport.bilibili.com/login');
      
      return !loginButton && !isLoginPage;
    }
    
    // 创建导出按钮
    function createExportButton() {
      // 移除已存在的按钮
      const existingBtn = document.querySelector('.bilibili-exporter-btn');
      if (existingBtn) {
        existingBtn.remove();
      }
      
      const btn = document.createElement('button');
      btn.className = 'bilibili-exporter-btn';
      btn.textContent = '导出收藏夹';
      
      // 检查是否在收藏夹页面且已登录
      if (isFavlistPage() && isLoggedIn()) {
        btn.disabled = false;
        btn.addEventListener('click', async () => {
          const uid = getCurrentUID();
          const fid = getCurrentFid();
          if (uid) {
            // 先提取当前页面的收藏夹数据
            try {
              const favoritesData = await extractCurrentPageFavorites();
              
              // 发送消息给主进程，打开导出窗口并传递数据
              if (window.require && window.require('electron')) {
                const { ipcRenderer } = window.require('electron');
                ipcRenderer.send('open-export-from-bilibili', { 
                  uid: uid, 
                  fid: fid, 
                  url: window.location.href,
                  currentPageData: favoritesData
                });
              }
            } catch (error) {
              console.error('提取收藏夹数据失败:', error);
              alert('提取收藏夹数据失败，请刷新页面重试');
            }
          }
        });
      } else {
        btn.disabled = true;
        if (!isFavlistPage()) {
          btn.textContent = '请在收藏夹页面使用';
        } else if (!isLoggedIn()) {
          btn.textContent = '请先登录';
        }
      }
      
      document.body.appendChild(btn);
    }
    
    // 提取当前页面收藏夹数据 - 基于原项目参考实现
    // 参考：https://blog.csdn.net/weixin_30426879/article/details/101262778
    async function extractCurrentPageFavorites() {
      return new Promise((resolve, reject) => {
        try {
          const items = [];
          let videoCount = 0;
          
          // 原项目使用的选择器：.fav-video-list > li > a.title
          const videoElements = document.querySelectorAll('.fav-video-list > li > a.title');
          
          if (videoElements.length === 0) {
            // 尝试新版B站选择器
            const newVersionElements = document.querySelectorAll('#app .fav-list-main .items a');
            if (newVersionElements.length > 0) {
              newVersionElements.forEach((elem, index) => {
                const title = elem.textContent.trim();
                let url = elem.href;
                
                if (url && !url.startsWith('http')) {
                  url = 'https:' + url;
                }
                
                if (title && url && url.includes('/video/')) {
                  items.push({
                    id: index,
                    title: title,
                    url: url,
                    author: '未知作者',
                    timestamp: new Date().toISOString()
                  });
                }
              });
            }
          } else {
            // 使用原项目方法提取数据
            videoElements.forEach((elem, index) => {
              const title = elem.textContent.trim();
              let url = elem.href;
              
              // 确保URL格式正确
              if (url && !url.startsWith('http')) {
                url = 'https:' + url;
              }
              
              // 获取作者信息
              let author = '未知作者';
              const listItem = elem.closest('li');
              if (listItem) {
                const authorElem = listItem.querySelector('.up-name, .author');
                if (authorElem) {
                  author = authorElem.textContent.trim();
                }
              }
              
              if (title && url && url.includes('/video/')) {
                items.push({
                  id: index,
                  title: title,
                  url: url,
                  author: author,
                  timestamp: new Date().toISOString()
                });
              }
            });
          }
          
          videoCount = items.length;
          
          // 获取收藏夹信息
          const favlistInfo = {
            title: document.querySelector('.fav-title, .favlist-title, .title')?.textContent?.trim() || '默认收藏夹',
            description: document.querySelector('.fav-desc, .description')?.textContent?.trim() || '',
            videoCount: videoCount,
            pageUrl: window.location.href,
            extractTime: new Date().toISOString()
          };
          
          resolve({
            favlistInfo: favlistInfo,
            videos: items,
            totalCount: videoCount
          });
          
        } catch (error) {
          reject(error);
        }
      });
    }
    
    // 初始创建按钮
    createExportButton();
    
    // 监听URL变化
    let lastUrl = window.location.href;
    const observer = new MutationObserver(() => {
      if (window.location.href !== lastUrl) {
        lastUrl = window.location.href;
        // 延迟执行，等待页面加载完成
        setTimeout(createExportButton, 500);
      }
    });
    
    observer.observe(document, { subtree: true, childList: true });
    
    // 定期检查页面状态变化
    setInterval(createExportButton, 2000);
  `;
  
  // 注入CSS
  bilibiliWindow.webContents.insertCSS(css);
  
  // 注入JavaScript
  bilibiliWindow.webContents.executeJavaScript(js);
}

// 创建独立的浏览器窗口用于访问B站收藏夹页面
function createBilibiliWindow(uid) {
  let bilibiliWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      webviewTag: true
    }
  });
  
  // 总是打开B站主页，让用户自行登录
  let url = 'https://www.bilibili.com';
  
  // 加载页面
  bilibiliWindow.loadURL(url);
  
  // 监听页面加载完成事件
  bilibiliWindow.webContents.on('did-finish-load', () => {
    // 注入CSS和JavaScript来添加导出按钮
    injectExportButton(bilibiliWindow);
  });
  
  // 当窗口关闭时，释放引用
  bilibiliWindow.on('closed', () => {
    bilibiliWindow = null;
  });
}

function createExportWindow() {
  if (exportWindow) {
    exportWindow.focus();
    return;
  }

  exportWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webviewTag: true
    }
  });
  
  // 添加F12快捷键支持开发者工具
  exportWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12' && !input.control && !input.shift && !input.alt && !input.meta) {
      event.preventDefault();
      exportWindow.webContents.toggleDevTools();
    }
  });

  exportWindow.loadFile('export.html');
  
  // 当导出窗口加载完成后，检查是否有登录状态可以传递
  exportWindow.webContents.once('did-finish-load', () => {
    // 如果有登录窗口且用户已登录，传递登录状态
    if (loginWindow && !loginWindow.isDestroyed()) {
      loginWindow.webContents.send('request-login-status');
    }
  });
  
  exportWindow.on('closed', () => {
    exportWindow = null;
  });
}

function createDisplayWindow() {
  const displayWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false
    }
  });

  displayWindow.loadFile('display.html');
}

function createSplitWindow() {
  const splitWindow = new BrowserWindow({
    width: 600,
    height: 400,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false
    },
    parent: mainWindow,
    modal: true
  });

  splitWindow.loadFile('split.html');
}

function createMergeWindow() {
  const mergeWindow = new BrowserWindow({
    width: 600,
    height: 400,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false
    },
    parent: mainWindow,
    modal: true
  });

  mergeWindow.loadFile('merge.html');
}

// 刷新登录状态
function refreshLoginStatus() {
  if (loginWindow && !loginWindow.isDestroyed()) {
    // 使用更安全的JavaScript执行方式，避免反爬虫检测
    const detectionScript = `
      (function() {
        try {
          // 绕过反爬虫检测 - 隐藏自动化特征
          if (window.navigator.webdriver) {
            Object.defineProperty(navigator, 'webdriver', { get: () => false });
          }
          
          // 更全面的登录状态检测 - 使用多种方法
          const currentUrl = window.location.href;
          
          // 方法1: 检查URL是否包含登录页面
          const isLoginPage = currentUrl.includes('passport.bilibili.com/login');
          
          // 方法2: 检查是否存在登录按钮
          const loginButtonSelectors = [
            '.unlogin',
            '.login-btn', 
            '.header-login-btn',
            '.login-button',
            '.header-login',
            '.nav-login',
            '.bili-login'
          ];
          
          let hasLoginButton = false;
          for (const selector of loginButtonSelectors) {
            if (document.querySelector(selector)) {
              hasLoginButton = true;
              break;
            }
          }
          
          // 方法3: 检查是否存在用户头像/登录指示器
          const userIndicatorSelectors = [
            '.header-avatar-wrap',
            '.nav-user-info',
            '.user-con',
            '.user-info-face',
            '.avatar-wrapper',
            '.user-info',
            '.user-face',
            '.header-avatar-wrap--link',
            '.header-avatar',
            '.user-avatar',
            '.header-avatar-link',
            '.header-avatar-image',
            '.bili-avatar',
            '.face',
            '.user-avatar-face',
            '.user-avatar-image'
          ];
          
          let hasUserIndicator = false;
          for (const selector of userIndicatorSelectors) {
            const element = document.querySelector(selector);
            if (element && element.offsetWidth > 0 && element.offsetHeight > 0) {
              hasUserIndicator = true;
              break;
            }
          }
          
          // 方法4: 检查页面标题和内容
          const pageTitle = document.title;
          const isLoginPageByTitle = pageTitle.includes('登录') || pageTitle.includes('Login');
          
          // 综合判断登录状态
          const isLoggedIn = !isLoginPage && !hasLoginButton && hasUserIndicator && !isLoginPageByTitle;
          
          return { 
            status: isLoggedIn ? 'logged_in' : 'not_logged_in', 
            message: isLoggedIn ? '已登录' : '未登录',
            isLoggedIn: isLoggedIn,
            currentUrl: currentUrl
          };
        } catch (error) {
          // 如果JavaScript执行失败，返回默认状态
          return { status: 'error', message: '检测登录状态时发生错误：' + error.message };
        }
      })();
    `;
    
    // 使用更安全的执行方式
    loginWindow.webContents.executeJavaScript(detectionScript, true)
      .then((result) => {
        if (result && result.status) {
          if (result.status === 'logged_in') {
            // 已登录状态
            
            // 检测导出收藏夹界面是否已打开，如果有先关闭（避免未知bug）
            if (exportWindow && !exportWindow.isDestroyed()) {
              exportWindow.close();
              exportWindow = null;
            }
            
            // 延迟一段时间后重新打开导出收藏夹界面
            setTimeout(() => {
              createExportWindow();
              
              // 等待导出窗口完全加载后再发送登录状态信息
            if (exportWindow && !exportWindow.isDestroyed()) {
              exportWindow.webContents.once('did-finish-load', () => {
                setTimeout(() => {
                  if (exportWindow && !exportWindow.isDestroyed()) {
                    // 获取当前UID
                    loginWindow.webContents.executeJavaScript(`
                      (function() {
                        // 尝试从多个可能的位置获取UID
                        const uidSelectors = [
                          '.header-avatar-wrap .header-avatar-wrap--link',
                          '.nav-user-info .name',
                          '.user-info .uname',
                          '.user-face a'
                        ];
                        
                        for (const selector of uidSelectors) {
                          const element = document.querySelector(selector);
                          if (element) {
                            const href = element.getAttribute('href') || '';
                            const uidMatch = href.match(/space\\.bilibili\\.com\/(\\d+)/);
                            if (uidMatch) {
                              return uidMatch[1];
                            }
                          }
                        }
                        
                        // 尝试从页面URL获取
                        const urlMatch = window.location.href.match(/space\\.bilibili\\.com\/(\\d+)/);
                        if (urlMatch) {
                          return urlMatch[1];
                        }
                        
                        return null;
                      })();
                    `, true).then((uid) => {
                      // 发送登录状态信息到导出窗口
                      exportWindow.webContents.send('update-login-status', {
                        isLoggedIn: true,
                        uid: uid,
                        timestamp: Date.now()
                      });
                    }).catch((error) => {
                      console.error('获取UID失败:', error);
                      // 即使获取UID失败，也发送登录状态
                      exportWindow.webContents.send('update-login-status', {
                        isLoggedIn: true,
                        uid: null,
                        timestamp: Date.now()
                      });
                    });
                  }
                }, 500);
              });
            }
            }, 500);
            
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '登录状态已刷新',
              message: '检测到您已登录B站，已重新打开导出收藏夹界面并更新为已登录状态。'
            });
          } else {
            // 未登录状态，跳转到登录页面
            loginWindow.webContents.loadURL('https://passport.bilibili.com/login');
            
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '跳转到登录页面',
              message: '检测到您未登录，已跳转到B站登录页面。'
            });
          }
        } else {
          // 如果返回结果无效，默认跳转到登录页面
          loginWindow.webContents.loadURL('https://passport.bilibili.com/login');
          dialog.showMessageBox(mainWindow, {
            type: 'info',
            title: '登录状态刷新',
            message: '正在跳转到登录页面'
          });
        }
      })
      .catch((error) => {
        console.error('刷新登录状态失败:', error);
        // 如果执行失败，直接跳转到登录页面
        loginWindow.webContents.loadURL('https://passport.bilibili.com/login');
        dialog.showMessageBox(mainWindow, {
          type: 'error',
          title: '错误',
          message: '刷新登录状态时发生错误，已跳转到登录页面：' + error.message
        });
      });
  } else {
    // 如果没有登录窗口，创建新的登录窗口
    createLoginWindow();
  }
}

// 读取收藏夹信息
function readFavoritesInfo() {
  // 检查是否有活跃的B站窗口
  if (loginWindow && !loginWindow.isDestroyed()) {
    // 使用更安全的JavaScript执行方式
    const favoritesScript = `
      (function() {
        try {
          // 绕过反爬虫检测
          if (window.navigator.webdriver) {
            Object.defineProperty(navigator, 'webdriver', { get: () => false });
          }
          
          // 更健壮的收藏夹页面检测
          const currentUrl = window.location.href;
          const isFavlistPage = /^https?:\\/\\/space\\.bilibili\\.com\\/\\d+\\/favlist/.test(currentUrl) || 
                               /^https?:\\/\\/www\\.bilibili\\.com\\/favlist/.test(currentUrl) ||
                               /^https?:\\/\\/space\\.bilibili\\.com\\/\\d+\\/channel/.test(currentUrl) ||
                               window.location.pathname.match(/^\\/\\d+\\/(favlist|channel)/);
          
          if (!isFavlistPage) {
            return { canRead: false, reason: '请在收藏夹页面使用此功能' };
          }
          
          // 更全面的登录状态检测
          const loginButtonSelectors = [
            '.unlogin',
            '.login-btn', 
            '.header-login-btn',
            '.login-button',
            '.header-login',
            '.nav-login',
            '.bili-login'
          ];
          
          const userIndicatorSelectors = [
            '.header-avatar-wrap',
            '.nav-user-info',
            '.user-con',
            '.user-info-face',
            '.avatar-wrapper',
            '.user-info',
            '.user-face',
            '.header-avatar-wrap--link',
            '.header-avatar',
            '.user-avatar',
            '.header-avatar-link',
            '.header-avatar-image',
            '.bili-avatar',
            '.face',
            '.user-avatar-face',
            '.user-avatar-image'
          ];
          
          const isLoginPage = currentUrl.includes('passport.bilibili.com/login');
          
          // 检查登录按钮
          let hasLoginButton = false;
          for (const selector of loginButtonSelectors) {
            const element = document.querySelector(selector);
            if (element && element.offsetWidth > 0 && element.offsetHeight > 0) {
              hasLoginButton = true;
              break;
            }
          }
          
          // 检查用户指示器
          let hasUserIndicator = false;
          for (const selector of userIndicatorSelectors) {
            const element = document.querySelector(selector);
            if (element && element.offsetWidth > 0 && element.offsetHeight > 0) {
              hasUserIndicator = true;
              break;
            }
          }
          
          const isLoggedIn = !isLoginPage && !hasLoginButton && hasUserIndicator;
          
          if (!isLoggedIn) {
            return { canRead: false, reason: '请先登录B站账号' };
          }
          
          // 获取当前UID和收藏夹ID
          const uidMatch = window.location.pathname.match(/^\/(\\d+)\/(favlist|channel)/);
          const uid = uidMatch ? uidMatch[1] : null;
          const urlParams = new URLSearchParams(window.location.search);
          const fid = urlParams.get('fid') || urlParams.get('media_id') || urlParams.get('series_id');
          
          // 验证获取到的数据
          if (!uid || !fid) {
            return { canRead: false, reason: '无法获取收藏夹信息，请确认页面URL格式正确' };
          }
          
          return { 
            canRead: true, 
            uid: uid, 
            fid: fid, 
            url: currentUrl,
            timestamp: Date.now()
          };
          
        } catch (error) {
          // 返回详细的错误信息
          return { 
            canRead: false, 
            reason: '脚本执行错误: ' + error.message + ' (行号: ' + (error.lineNumber || '未知') + ')' 
          };
        }
      })();
    `;
    
    // 使用更安全的执行方式
    loginWindow.webContents.executeJavaScript(favoritesScript, true)
      .then((result) => {
        if (result && result.canRead) {
          // 可以读取收藏夹信息，打开导出窗口
          createExportWindow();
          // 延迟发送收藏夹信息，确保窗口已加载
          setTimeout(() => {
            if (exportWindow && !exportWindow.isDestroyed()) {
              exportWindow.webContents.send('receive-favorites-info', {
                uid: result.uid,
                fid: result.fid,
                url: result.url,
                timestamp: result.timestamp
              });
              
              dialog.showMessageBox(mainWindow, {
                type: 'info',
                title: '收藏夹信息读取成功',
                message: '已成功读取收藏夹信息，可以开始导出操作。'
              });
            }
          }, 1500);
        } else {
          // 显示具体的错误原因
          const errorMessage = result ? result.reason : '无法获取页面状态信息';
          dialog.showMessageBox(mainWindow, {
            type: 'warning',
            title: '无法读取收藏夹信息',
            message: errorMessage
          });
        }
      })
      .catch((error) => {
        console.error('读取收藏夹信息失败:', error);
        // 提供更详细的错误信息
        let errorMessage = '检查收藏夹页面状态时发生错误：' + error.message;
        
        if (error.message.includes('Script failed to execute')) {
          errorMessage = 'JavaScript执行失败，可能是页面反爬虫机制阻止了脚本执行。请尝试：\n1. 刷新页面后重试\n2. 确保页面完全加载完成\n3. 检查网络连接';
        }
        
        dialog.showMessageBox(mainWindow, {
          type: 'error',
          title: '错误',
          message: errorMessage
        });
      });
  } else {
    dialog.showMessageBox(mainWindow, {
      type: 'warning',
      title: '无法读取收藏夹信息',
      message: '请先打开B站收藏夹页面'
    });
  }
}

// IPC通信处理
// 处理IPC通信
ipcMain.on('create-login-window', () => {
  createLoginWindow();
});

ipcMain.on('create-export-window', () => {
  createExportWindow();
});

// 处理从B站页面打开导出窗口
ipcMain.on('open-export-from-bilibili', (event, favoritesInfo) => {
  createExportWindow();
  
  // 当导出窗口加载完成后，传递收藏夹信息
  if (exportWindow && !exportWindow.isDestroyed()) {
    exportWindow.webContents.once('did-finish-load', () => {
      // 检查是否有当前页面数据
      if (favoritesInfo.currentPageData) {
        exportWindow.webContents.send('receive-current-page-data', favoritesInfo.currentPageData);
      }
      
      // 传递基本信息
      exportWindow.webContents.send('receive-favorites-info', {
        uid: favoritesInfo.uid,
        fid: favoritesInfo.fid,
        url: favoritesInfo.url,
        timestamp: Date.now()
      });
    });
  }
});

// 处理登录状态传递
ipcMain.on('send-login-status', (event, loginStatus) => {
  if (exportWindow && !exportWindow.isDestroyed()) {
    exportWindow.webContents.send('receive-login-status', loginStatus);
  }
});

// 处理登录窗口关闭事件
ipcMain.on('login-window-closed', () => {
  if (loginWindow && !loginWindow.isDestroyed()) {
    loginWindow.close();
  }
});

// 处理打开B站收藏夹页面的请求
ipcMain.on('open-bilibili-favlist', (event, uid) => {
  createBilibiliWindow(uid);
});

ipcMain.on('create-display-window', () => {
  createDisplayWindow();
});

ipcMain.on('create-split-window', () => {
  createSplitWindow();
});

ipcMain.on('create-merge-window', () => {
  createMergeWindow();
});

// 数据获取和处理
ipcMain.handle('get-favorites', async (event, uid) => {
  try {
    // 获取自建收藏夹
    const favResponse = await axios.get(`https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=${uid}`);
    
    if (favResponse.data.code === 0 && favResponse.data.data) {
      return favResponse.data.data.list.map(folder => ({
        ...folder,
        type: 'fav',
        checked: true
      }));
    }
    return [];
  } catch (error) {
    console.error('获取收藏夹失败:', error);
    return [];
  }
});

ipcMain.handle('get-collections', async (event, uid) => {
  try {
    const collections = [];
    let pageNo = 1;
    const pageSize = 20;

    while (true) {
      const response = await axios.get(
        `https://api.bilibili.com/x/v3/fav/folder/collected/list?pn=${pageNo}&ps=${pageSize}&up_mid=${uid}&platform=web`
      );
      
      const data = response.data;
      if (data.code !== 0) {
        throw new Error(data.message);
      }

      const { list, count, has_more } = data.data;
      collections.push(...list);

      if (!has_more || collections.length >= count) {
        break;
      }

      pageNo++;
    }

    return collections.map(collection => ({
      ...collection,
      type: 'col',
      checked: false
    }));
  } catch (error) {
    console.error('获取合集失败:', error);
    return [];
  }
});

ipcMain.handle('get-fav-videos', async (event, fid, mediaId) => {
  try {
    const videos = [];
    let pageNo = 1;
    const pageSize = 20;

    while (true) {
      const response = await axios.get(
        `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${mediaId}&pn=${pageNo}&ps=${pageSize}&keyword=&order=mtime&type=0&tid=0&platform=web`
      );
      
      const data = response.data;
      if (data.code !== 0) {
        throw new Error(data.message);
      }

      const { medias, has_more } = data.data;
      videos.push(...medias);

      if (!has_more) {
        break;
      }

      pageNo++;
    }

    return videos;
  } catch (error) {
    console.error('获取收藏夹视频失败:', error);
    return [];
  }
});

ipcMain.handle('get-collection-videos', async (event, fid) => {
  try {
    const videos = [];
    let pageNo = 1;
    const pageSize = 20;

    while (true) {
      const response = await axios.get(
        `https://api.bilibili.com/x/polymer/space/seasons_archives_list?mid=${fid}&season_id=${fid}&sort_reverse=false&page_num=${pageNo}&page_size=${pageSize}`
      );
      
      const data = response.data;
      if (data.code !== 0) {
        throw new Error(data.message);
      }

      const { archives } = data.data;
      videos.push(...archives.map(archive => ({
        bvid: archive.bvid,
        aid: archive.aid,
        title: archive.title,
        description: archive.desc,
        duration: archive.duration,
        pic: archive.pic,
        pubdate: archive.pubdate,
        cnt_info: {
          play: archive.stat.view,
          danmaku: archive.stat.danmaku,
          reply: archive.stat.reply,
          favorite: archive.stat.favorite,
          coin: archive.stat.coin,
          share: archive.stat.share,
          like: archive.stat.like
        },
        upper: {
          mid: archive.owner.mid,
          name: archive.owner.name,
          face: archive.owner.face
        }
      })));

      if (archives.length < pageSize) {
        break;
      }

      pageNo++;
    }

    return videos;
  } catch (error) {
    console.error('获取合集视频失败:', error);
    return [];
  }
});

ipcMain.handle('get-biliplus-info', async (event, aid) => {
  try {
    const response = await axios.get(`https://api.biliplus.com/view?aid=${aid}`);
    return response.data;
  } catch (error) {
    console.error('获取Biliplus信息失败:', error);
    return null;
  }
});

ipcMain.handle('save-file', async (event, data, filename) => {
  try {
    const { filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: filename,
      filters: [
        { name: 'JSON Files', extensions: ['json'] }
      ]
    });

    if (filePath) {
      await fs.writeJson(filePath, data, { spaces: 2 });
      return { success: true, path: filePath };
    }
    return { success: false };
  } catch (error) {
    console.error('保存文件失败:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('load-file', async (event) => {
  try {
    const { filePaths } = await dialog.showOpenDialog(mainWindow, {
      filters: [
        { name: 'JSON Files', extensions: ['json'] }
      ],
      properties: ['openFile']
    });

    if (filePaths && filePaths.length > 0) {
      const data = await fs.readJson(filePaths[0]);
      return { success: true, data, path: filePaths[0] };
    }
    return { success: false };
  } catch (error) {
    console.error('加载文件失败:', error);
    return { success: false, error: error.message };
  }
});

// 处理登录状态查询请求
ipcMain.handle('get-login-status', async (event) => {
  try {
    if (loginWindow && !loginWindow.isDestroyed()) {
      // 检查当前登录窗口的登录状态
      const detectionScript = `
        (function() {
          try {
            // 绕过反爬虫检测
            if (window.navigator.webdriver) {
              Object.defineProperty(navigator, 'webdriver', { get: () => false });
            }
            
            // 登录状态检测
            const currentUrl = window.location.href;
            const isLoginPage = currentUrl.includes('passport.bilibili.com/login');
            
            // 检查登录按钮
            const loginButtonSelectors = [
              '.unlogin',
              '.login-btn', 
              '.header-login-btn',
              '.login-button',
              '.header-login',
              '.nav-login',
              '.bili-login'
            ];
            
            let hasLoginButton = false;
            for (const selector of loginButtonSelectors) {
              if (document.querySelector(selector)) {
                hasLoginButton = true;
                break;
              }
            }
            
            // 检查用户指示器
            const userIndicatorSelectors = [
              '.header-avatar-wrap',
              '.nav-user-info',
              '.user-con',
              '.user-info-face',
              '.avatar-wrapper',
              '.user-info',
              '.user-face',
              '.header-avatar-wrap--link',
              '.header-avatar',
              '.user-avatar',
              '.header-avatar-link',
              '.header-avatar-image',
              '.bili-avatar',
              '.face',
              '.user-avatar-face',
              '.user-avatar-image'
            ];
            
            let hasUserIndicator = false;
            for (const selector of userIndicatorSelectors) {
              const element = document.querySelector(selector);
              if (element && element.offsetWidth > 0 && element.offsetHeight > 0) {
                hasUserIndicator = true;
                break;
              }
            }
            
            const isLoggedIn = !isLoginPage && !hasLoginButton && hasUserIndicator;
            
            // 获取UID
            let uid = null;
            if (isLoggedIn) {
              const uidSelectors = [
                '.header-avatar-wrap .header-avatar-wrap--link',
                '.nav-user-info .name',
                '.user-info .uname',
                '.user-face a'
              ];
              
              for (const selector of uidSelectors) {
                const element = document.querySelector(selector);
                if (element) {
                  const href = element.getAttribute('href') || '';
                  const uidMatch = href.match(/space\\.bilibili\\.com\/(\\d+)/);
                  if (uidMatch) {
                    uid = uidMatch[1];
                    break;
                  }
                }
              }
              
              // 尝试从页面URL获取
              if (!uid) {
                const urlMatch = window.location.href.match(/space\\.bilibili\\.com\/(\\d+)/);
                if (urlMatch) {
                  uid = urlMatch[1];
                }
              }
            }
            
            return { isLoggedIn, uid, currentUrl };
          } catch (error) {
            return { isLoggedIn: false, uid: null, error: error.message };
          }
        })();
      `;
      
      const result = await loginWindow.webContents.executeJavaScript(detectionScript, true);
      return result;
    } else {
      return { isLoggedIn: false, uid: null, reason: '登录窗口未打开' };
    }
  } catch (error) {
    console.error('获取登录状态失败:', error);
    return { isLoggedIn: false, uid: null, error: error.message };
  }
});

// 处理打开外部链接的请求
ipcMain.handle('open-external', async (event, url) => {
  try {
    await shell.openExternal(url);
    return { success: true };
  } catch (error) {
    console.error('打开外部链接失败:', error);
    return { success: false, error: error.message };
  }
});

// 获取视频详细信息
ipcMain.handle('get-video-details', async (event, aid) => {
  try {
    const response = await axios.get(`https://api.bilibili.com/x/web-interface/view?aid=${aid}`);
    return response.data;
  } catch (error) {
    console.error('获取视频详情失败:', error);
    return null;
  }
});

// 当Electron完成初始化并准备创建浏览器窗口时调用此方法
app.whenReady().then(() => {
  createWindow();
  
  // 注册收藏夹数据导出事件处理器
  ipcMain.on('favorites-data-exported', (event, data) => {
    // 保存导出的收藏夹数据
    saveExportedFavoritesData(data);
  });
});

// 当所有窗口关闭时退出应用
app.on('window-all-closed', () => {
  // 在macOS上，应用及其菜单栏通常保持活动状态，直到用户使用Cmd + Q明确退出
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  // 在macOS上，当单击dock图标并且没有其他窗口打开时，通常在应用程序中重新创建一个窗口
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// 保存导出的收藏夹数据
function saveExportedFavoritesData(data) {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `bilibili-favorites-export-${timestamp}.json`;
    
    dialog.showSaveDialog(mainWindow, {
      defaultPath: filename,
      filters: [
        { name: 'JSON Files', extensions: ['json'] }
      ]
    }).then(result => {
      if (!result.canceled && result.filePath) {
        fs.writeJson(result.filePath, data, { spaces: 2 })
          .then(() => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '导出成功',
              message: '收藏夹数据已成功导出！',
              detail: `文件已保存到: ${result.filePath}`
            });
          })
          .catch(error => {
            console.error('保存文件失败:', error);
            dialog.showMessageBox(mainWindow, {
              type: 'error',
              title: '保存失败',
              message: '保存收藏夹数据时发生错误',
              detail: error.message
            });
          });
      }
    });
  } catch (error) {
    console.error('处理收藏夹数据导出失败:', error);
  }
}