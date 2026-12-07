# NeedWise V0.1.1 使用和发布说明

这是修复后的完整项目包。项目代码对应本地提交 71f85c2，另外附上这份中文说明。此次修复尚未 push 到 GitHub。

## 包里有什么

- docs/：已编译的网站，可以发布到 GitHub Pages。
- src/：TypeScript 源码。
- tests/：自动化测试及可选的真实浏览器测试脚本。
- package.json、package-lock.json、tsconfig.json：开发配置。
- README.md：完整项目说明和使用步骤。
- CHANGELOG.md：V0.1.1 更新记录。
- TEST-REPORT.md：测试结果及尚未验证的内容。

## 更新你原来的 GitHub 仓库

目标仓库：
https://github.com/cm1207557518-droid/COMM2754-NeedWise

1. 先解压这个 ZIP。
2. 打开解压后的 NeedWise-v0.1.1 文件夹。
3. 将里面的 docs、src、tests 文件夹和根目录配置、说明文件上传到原仓库的根目录，覆盖同名文件。
4. 提交更新，提交信息可以写：Update NeedWise to v0.1.1。
5. 如果原来的 Pages 已经设置为 main 分支的 /docs 目录，提交后等待部署完成即可。需要检查时，进入 Settings → Pages，确认 Source 为 Deploy from a branch、Branch 为 main、目录为 /docs。
6. 部署完成后打开网站并刷新，在 About & methodology 中确认显示 Version 0.1.1。

网站：
https://cm1207557518-droid.github.io/COMM2754-NeedWise/

注意：ZIP 是下载用的打包文件。发布时请上传解压后的内容，保持 docs/ 在仓库根目录。不要只把 ZIP 上传到 GitHub，也不要额外套一层 NeedWise-v0.1.1 文件夹。

## 如何使用网站

1. My inventory → Update：填写实际库存和每日消耗量，点击 Save changes。
2. Preferences：设置预算、规划天数、提前提醒天数和商品偏好，再保存。
3. Shopping plan：查看推荐采购数量、价格和日期。Confirm purchased 只用于记录你已经买到的商品，会增加库存并扣减规划预算。
4. Product lookup：输入 DEMO-05 等示例编号，或点击 Inspect，查看模拟商品信息。
5. Export calendar (.ics)：下载后导入你自己的日历 App；网站本身不会在后台发送通知。
6. Preferences → Export JSON：导出本地数据副本。当前版本尚无 JSON 导入界面。

库存需要手动更新；系统不会每天自动扣减库存。商品和价格均为演示数据，不是实时商店报价。

## 本地开发（只需要上传网站时可跳过）

安装 Node.js 20 或更高版本后，在项目文件夹执行：

    npm ci
    npm test

npm test 会重新编译并运行测试。也可以只运行：

    npm run build

本地查看已编译网站：

    python -m http.server 8000 --directory docs

然后在浏览器打开 http://localhost:8000。
不要直接双击 docs/index.html 打开，浏览器的模块加载需要 HTTP。

## 本次验证

TypeScript 编译通过，34 项自动化测试全部通过。
真实手机显示、原生浏览器回归脚本及实际日历 App 导入仍需在支持的环境中验证，详情见 TEST-REPORT.md。
