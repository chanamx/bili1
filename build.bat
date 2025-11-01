@echo off
echo 正在打包B站收藏夹导出工具...
cd /d "%~dp0"

echo 安装依赖...
npm install

echo 开始打包...
npm run build

echo 打包完成！可执行文件位于 dist 目录中。
pause