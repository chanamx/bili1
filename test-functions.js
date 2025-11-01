// 测试收藏夹页面检测和按钮注入功能
const { app, BrowserWindow, ipcMain } = require('electron');

// 测试收藏夹页面URL检测
function testFavlistURLDetection() {
  const testURLs = [
    'https://space.bilibili.com/474518777/favlist?fid=731866377&ftype=create',
    'https://space.bilibili.com/12345/favlist',
    'https://space.bilibili.com/67890/favlist?fid=123456',
    'https://www.bilibili.com/',
    'https://space.bilibili.com/474518777/video'
  ];

  console.log('=== 测试收藏夹页面URL检测 ===');
  testURLs.forEach(url => {
    const isFavlistPage = url.match(/^https:\/\/space\.bilibili\.com\/\d+\/favlist/);
    console.log(`${url} -> ${isFavlistPage ? '收藏夹页面' : '非收藏夹页面'}`);
  });
}

// 测试收藏夹ID提取
function testFidExtraction() {
  const testURLs = [
    'https://space.bilibili.com/474518777/favlist?fid=731866377&ftype=create',
    'https://space.bilibili.com/12345/favlist?fid=67890',
    'https://space.bilibili.com/67890/favlist'
  ];

  console.log('\n=== 测试收藏夹ID提取 ===');
  testURLs.forEach(url => {
    const urlObj = new URL(url);
    const fid = urlObj.searchParams.get('fid');
    console.log(`${url} -> 收藏夹ID: ${fid || '未找到'}`);
  });
}

// 测试UID提取
function testUidExtraction() {
  const testURLs = [
    'https://space.bilibili.com/474518777/favlist?fid=731866377&ftype=create',
    'https://space.bilibili.com/12345/favlist',
    'https://space.bilibili.com/67890/favlist?fid=123456'
  ];

  console.log('\n=== 测试UID提取 ===');
  testURLs.forEach(url => {
    const match = url.match(/^https:\/\/space\.bilibili\.com\/(\d+)\/favlist/);
    const uid = match ? match[1] : null;
    console.log(`${url} -> UID: ${uid || '未找到'}`);
  });
}

// 运行测试
console.log('开始测试收藏夹页面检测功能...\n');
testFavlistURLDetection();
testFidExtraction();
testUidExtraction();

console.log('\n=== 测试完成 ===');